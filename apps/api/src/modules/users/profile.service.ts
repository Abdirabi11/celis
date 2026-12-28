import { Injectable } from '@nestjs/common';

import { ERROR_CODES, isCurrentConsent } from '@celis/contracts';
import type { Badge, Me, UpdateMeBody, ValidationIssue } from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { IdentityService } from '../auth/index.js';
import { BannedTermsService } from '../moderation/index.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { UserRole, VerificationType } from '../../generated/prisma/client.js';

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
  ) {}

  async get(current: AuthenticatedUser): Promise<Me> {
    const [user, identities] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: current.id },
        include: {
          defaultCity: true,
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
    await this.assertReferencesExist(current.id, body);
    if (body.displayName !== undefined) await this.assertNameAllowed(body.displayName);
    // `not deleted`: an update racing an account deletion must not write personal data back.
    const updated = await this.prisma.user.updateMany({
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
    return this.get(current);
  }

  /** Only "block" terms: "review" terms include innocent words, and names have no review queue. */
  private async assertNameAllowed(displayName: string): Promise<void> {
    const matches = await this.bannedTerms.find(displayName);
    if (matches.some((term) => term.action === 'block')) {
      throw new AppError(ERROR_CODES.DISPLAY_NAME_NOT_ALLOWED, 'Choose a different display name');
    }
  }

  private async assertReferencesExist(userId: string, body: UpdateMeBody): Promise<void> {
    const issues: ValidationIssue[] = [];
    if (body.defaultCityId) {
      const cities = await this.prisma.city.count({ where: { id: body.defaultCityId } });
      if (cities === 0) {
        issues.push({ path: 'defaultCityId', message: 'Unknown city', code: 'custom' });
      }
    }
    if (body.avatarMediaId) {
      // No upload can be "ready" until the media pipeline exists (Prompt 7).
      const avatars = await this.prisma.media.count({
        where: {
          id: body.avatarMediaId,
          ownerId: userId,
          kind: 'avatar',
          status: 'ready',
          deletedAt: null,
        },
      });
      if (avatars === 0) {
        issues.push({
          path: 'avatarMediaId',
          message: 'Not a processed avatar upload of yours',
          code: 'custom',
        });
      }
    }
    if (issues.length > 0) {
      throw new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', {
        details: issues,
      });
    }
  }
}
