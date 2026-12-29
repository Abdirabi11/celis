import { Injectable } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type { AccountExport } from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../common/audit/audit.service.js';
import { AppError } from '../../common/errors/app-error.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

/** Dates become ISO strings and BIGINT money becomes decimal strings. */
/** Not what staff members did to others. */
const OWN_ACTIONS = Object.values(AUDIT_ACTIONS).filter(
  (action) => !action.startsWith('moderation.'),
);

export function toJson(rows: object[]): Record<string, unknown>[] {
  return rows.map(
    (row) =>
      JSON.parse(
        JSON.stringify(row, (_key, value: unknown) =>
          typeof value === 'bigint' ? value.toString() : value,
        ),
      ) as Record<string, unknown>,
  );
}

/**
 * Everything the user gave us or did, as JSON (Data Protection Act access
 * right). Columns are listed one by one, so a new column is never exported by
 * accident. Left out on purpose: token hashes, push tokens, device risk flags,
 * the internal trust score, moderation results and other people's data.
 *
 * TODO: a stub. It is built in memory and per request; move it to a queued job
 * with a download link before accounts get large.
 */
@Injectable()
export class AccountExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async export(userId: string, ip: string | undefined): Promise<AccountExport> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        displayName: true,
        locale: true,
        role: true,
        status: true,
        avatarMediaId: true,
        lastActiveAt: true,
        termsVersion: true,
        privacyVersion: true,
        consentAcceptedAt: true,
        createdAt: true,
        updatedAt: true,
        defaultCity: { select: { slug: true, nameEn: true } },
        identities: {
          select: { type: true, valueNormalized: true, verifiedAt: true, isPrimary: true },
          orderBy: { createdAt: 'asc' },
        },
        verifications: {
          select: { type: true, status: true, reviewedAt: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        sessions: {
          select: {
            deviceId: true,
            platform: true,
            appVersion: true,
            ip: true,
            createdAt: true,
            expiresAt: true,
            revokedAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        listings: {
          select: {
            id: true,
            title: true,
            description: true,
            priceMinor: true,
            currency: true,
            isNegotiable: true,
            isFree: true,
            condition: true,
            landmarkText: true,
            attributes: true,
            contactPrefs: true,
            status: true,
            viewCount: true,
            favoriteCount: true,
            publishedAt: true,
            expiresAt: true,
            soldAt: true,
            bumpedAt: true,
            renewalCount: true,
            createdAt: true,
            deletedAt: true,
            category: { select: { slug: true } },
            city: { select: { slug: true } },
            district: { select: { slug: true } },
            media: { select: { mediaId: true, position: true }, orderBy: { position: 'asc' } },
          },
          orderBy: { createdAt: 'asc' },
        },
        media: {
          select: {
            id: true,
            kind: true,
            status: true,
            mime: true,
            bytes: true,
            width: true,
            height: true,
            createdAt: true,
            deletedAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        favorites: {
          select: { listingId: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        savedSearches: {
          select: { query: true, notify: true, createdAt: true, deletedAt: true },
          orderBy: { createdAt: 'asc' },
        },
        contactEvents: {
          select: { listingId: true, channel: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        reportsFiled: {
          select: {
            targetType: true,
            targetId: true,
            reason: true,
            details: true,
            status: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        appeals: {
          select: { targetType: true, targetId: true, message: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        strikes: {
          select: { reasonCode: true, createdAt: true, revokedAt: true },
          orderBy: { createdAt: 'asc' },
        },
        blocksMade: {
          select: { blockedId: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        notifications: {
          select: { type: true, channel: true, payload: true, readAt: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        notificationPrefs: {
          select: { type: true, channel: true, enabled: true },
          orderBy: { createdAt: 'asc' },
        },
        pushTokens: {
          select: { deviceId: true, platform: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
        // Only events about the user's own account, not staff actions on others.
        auditEntries: {
          where: { action: { in: OWN_ACTIONS } },
          select: { action: true, ip: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!user) throw new AppError(ERROR_CODES.UNAUTHENTICATED, 'This account no longer exists');

    await this.audit.record({
      action: AUDIT_ACTIONS.accountExported,
      actorId: userId,
      entity: 'user',
      entityId: userId,
      ip: ip ?? null,
    });

    const {
      identities,
      verifications,
      sessions,
      listings,
      media,
      favorites,
      savedSearches,
      contactEvents,
      reportsFiled,
      appeals,
      strikes,
      blocksMade,
      notifications,
      notificationPrefs,
      pushTokens,
      auditEntries,
      ...profile
    } = user;
    return {
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      profile: toJson([profile])[0] ?? {},
      identities: toJson(identities),
      verifications: toJson(verifications),
      sessions: toJson(sessions),
      listings: toJson(listings),
      media: toJson(media),
      favorites: toJson(favorites),
      savedSearches: toJson(savedSearches),
      contactEvents: toJson(contactEvents),
      reportsFiled: toJson(reportsFiled),
      appeals: toJson(appeals),
      strikes: toJson(strikes),
      blocks: toJson(blocksMade),
      notifications: toJson(notifications),
      notificationPreferences: toJson(notificationPrefs),
      pushDevices: toJson(pushTokens),
      securityLog: toJson(auditEntries),
    };
  }
}
