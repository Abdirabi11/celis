import { Injectable } from '@nestjs/common';

import { ERROR_CODES, isCurrentConsent } from '@celis/contracts';
import type { Badge, Me, UpdateMeBody, ValidationIssue } from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { IdentityService } from '../auth/index.js';
import { MediaService } from '../media/index.js';
import { BannedTermsService } from '../moderation/index.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { Prisma, UserRole, VerificationType } from '../../generated/prisma/client.js';

/** Public badges (blueprint §4.5). */
export function badgesFor(input: {
  role: UserRole;
  hasVerifiedPhone: boolean;
  approved: readonly VerificationType[];
}): Badge[] {
  const badges: Badge[] = [];
  if (input.hasVerifiedPhone) badges.push('phone_verified');
  if (input.approved.includes('id_document')) badges.push('id_verified');
  if (input.role === 'pro' || input.approved.includes('pro_business')) badges.push('pro_seller');
  return badges;
}

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly identities: IdentityService,
    private readonly bannedTerms: BannedTermsService,
    private readonly media: MediaService,
  ) {}

  async get(current: AuthenticatedUser): Promise<Me> {
    const [user, identities] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: current.id },
        include: {
          defaultCity: true,
          avatarMedia: { select: { variants: true } },
          verifications: { where: { status: 'approved' }, select: { type: true } },
        },
      }),
      this.identities.list(current.id),
    ]);
    const { defaultCity: city } = user;
    return {
      id: user.id,
      displayName: user.displayName,
      locale: user.locale,
      role: user.role,
      status: user.status,
      trustTier: current.trustTier,
      badges: badgesFor({
        role: user.role,
        hasVerifiedPhone: identities.some((i) => i.type === 'phone' && i.verifiedAt !== null),
        approved: user.verifications.map((v) => v.type),
      }),
      identities,
      defaultCity: city && {
        id: city.id,
        slug: city.slug,
        name: { so: city.nameSo, en: city.nameEn, ar: city.nameAr },
      },
      avatarMediaId: user.avatarMediaId,
      avatarUrl: (user.avatarMedia && this.media.variantsOf(user.avatarMedia)?.card.url) ?? null,
      consent: {
        termsVersion: user.termsVersion,
        privacyVersion: user.privacyVersion,
        acceptedAt: user.consentAcceptedAt?.toISOString() ?? null,
        isCurrent: isCurrentConsent(user),
      },
      createdAt: user.createdAt.toISOString(),
    };
  }

  async update(current: AuthenticatedUser, body: UpdateMeBody): Promise<Me> {
    await this.assertReferencesExist(body);
    if (body.displayName !== undefined) await this.assertNameAllowed(body.displayName);
    await this.prisma.$transaction(async (tx) => {
      // User first, then media: account deletion locks them in this order too.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${current.id}::uuid FOR NO KEY UPDATE`;
      if (body.avatarMediaId) await this.assertAvatarUsable(tx, current.id, body.avatarMediaId);
      // `not deleted`: an update racing an account deletion must not write personal data back.
      const updated = await tx.user.updateMany({
        where: { id: current.id, status: { not: 'deleted' } },
        data: {
          ...(body.displayName === undefined ? {} : { displayName: body.displayName }),
          ...(body.locale === undefined ? {} : { locale: body.locale }),
          ...(body.defaultCityId === undefined ? {} : { defaultCityId: body.defaultCityId }),
          ...(body.avatarMediaId === undefined ? {} : { avatarMediaId: body.avatarMediaId }),
        },
      });
      if (updated.count === 0) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'This account no longer exists');
      }
    });
    return this.get(current);
  }

  /** Only "block" terms: "review" terms include innocent words, and names have no review queue. */
  private async assertNameAllowed(displayName: string): Promise<void> {
    const matches = await this.bannedTerms.find(displayName);
    if (matches.some((term) => term.action === 'block')) {
      throw new AppError(ERROR_CODES.DISPLAY_NAME_NOT_ALLOWED, 'Choose a different display name');
    }
  }

  private async assertReferencesExist(body: UpdateMeBody): Promise<void> {
    if (!body.defaultCityId) return;
    const cities = await this.prisma.city.count({ where: { id: body.defaultCityId } });
    if (cities === 0) throw invalidField('defaultCityId', 'Unknown city');
  }

  private async assertAvatarUsable(
    tx: Prisma.TransactionClient,
    userId: string,
    mediaId: string,
  ): Promise<void> {
    const usable = await this.media.lockAttachable(tx, userId, 'avatar', [mediaId]);
    if (!usable.has(mediaId)) {
      throw invalidField('avatarMediaId', 'Not a processed avatar upload of yours');
    }
  }
}

function invalidField(path: string, message: string): AppError {
  const issue: ValidationIssue = { path, message, code: 'custom' };
  return new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', {
    details: [issue],
  });
}
