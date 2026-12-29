import { Injectable } from '@nestjs/common';

import { ERROR_CODES, isCurrentConsent, LEGAL_VERSIONS } from '@celis/contracts';
import type {
  AuthUser,
  Consent,
  EmailVerifyBody,
  OtpVerifyBody,
  OtpVerifyResponse,
} from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../common/audit/audit.service.js';
import { effectiveStatus } from '../../common/auth/user-status.js';
import { AppError } from '../../common/errors/app-error.js';
import { queueNotifications } from '../../common/events/notification-events.js';
import { DeviceRegistry, getTier, TrustService } from '../trust/index.js';

import { DenyListService } from './deny-list/deny-list.service.js';
import { IdentityService } from './identities/identity.service.js';
import { MagicLinkService } from './magic-link/magic-link.service.js';
import { OtpService } from './otp/otp.service.js';
import { SessionService } from './sessions/session.service.js';
import { TokenService } from './tokens/token.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { User } from '../../generated/prisma/client.js';
import type { IssuedSession } from './sessions/session.service.js';
import type { RequestContext, Tx, VerifiedValue } from './verification/verification.js';

export type RefreshResponse = Omit<OtpVerifyResponse, 'isNewUser'>;

type SignInDetails = Pick<OtpVerifyBody, 'deviceId' | 'platform' | 'appVersion' | 'consent'>;

interface SignInResult {
  user: User;
  isNewUser: boolean;
  session: IssuedSession;
}

const BLOCKED_STATUS_ERRORS = {
  banned: { code: ERROR_CODES.ACCOUNT_BANNED, message: 'This account is banned' },
  suspended: { code: ERROR_CODES.ACCOUNT_SUSPENDED, message: 'This account is suspended' },
  deleted: { code: ERROR_CODES.UNAUTHENTICATED, message: 'This account no longer exists' },
} as const;

/** Throws the specific error for users who may not sign in or use tokens. */
export function assertUserCanSignIn(
  user: Pick<User, 'status' | 'statusUntil'>,
  now = new Date(),
): void {
  const status = effectiveStatus(user, now);
  if (status === 'banned' || status === 'suspended' || status === 'deleted') {
    const { code, message } = BLOCKED_STATUS_ERRORS[status];
    throw new AppError(code, message, {
      ...(status === 'suspended' && user.statusUntil
        ? { details: { until: user.statusUntil.toISOString() } }
        : {}),
    });
  }
}

export function toAuthenticatedUser(
  user: User,
  sessionFamilyId: string,
  now = new Date(),
  twoFactorAt?: Date,
): AuthenticatedUser {
  return {
    id: user.id,
    role: user.role,
    status: effectiveStatus(user, now),
    trustTier: getTier(user, now),
    sessionFamilyId,
    ...(twoFactorAt ? { twoFactorAt } : {}),
  };
}

/** Signing in and out. Proving a phone or email is OtpService's and MagicLinkService's job. */
@Injectable()
export class AuthService {
  constructor(
    private readonly otp: OtpService,
    private readonly magicLinks: MagicLinkService,
    private readonly identities: IdentityService,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly trust: TrustService,
    private readonly devices: DeviceRegistry,
    private readonly denyList: DenyListService,
  ) {}

  /** Signs in with a phone code, creating the account on first login. */
  async verifyOtp(body: OtpVerifyBody, context: RequestContext): Promise<OtpVerifyResponse> {
    const now = new Date();
    const result = await this.otp.verify(
      body.phone,
      body.code,
      { purpose: 'login' },
      now,
      (tx, verified) => this.signIn(tx, verified, body, context, now),
    );
    return {
      ...(await this.tokenPair(result.user, result.session, now)),
      isNewUser: result.isNewUser,
    };
  }

  /** Signs in with an email link, creating the account on first login. */
  async verifyMagicLink(
    body: EmailVerifyBody,
    context: RequestContext,
  ): Promise<OtpVerifyResponse> {
    const now = new Date();
    const result = await this.magicLinks.verify(
      body.token,
      { purpose: 'login' },
      now,
      (tx, verified) => this.signIn(tx, verified, body, context, now),
    );
    return {
      ...(await this.tokenPair(result.user, result.session, now)),
      isNewUser: result.isNewUser,
    };
  }

  /** Rotates the refresh token and issues a new access token. */
  async refresh(
    refreshToken: string,
    deviceId: string,
    context: RequestContext,
  ): Promise<RefreshResponse> {
    const now = new Date();
    const rotated = await this.sessions.rotate(refreshToken, { deviceId, ip: context.ip }, now);
    try {
      assertUserCanSignIn(rotated.user);
    } catch (error) {
      await this.sessions.revokeFamily(rotated.familyId, 'account_blocked', now);
      throw error;
    }
    return this.tokenPair(rotated.user, rotated, now, rotated.twoFactorAt ?? undefined);
  }

  async logout(user: AuthenticatedUser, context: RequestContext): Promise<void> {
    await this.sessions.revokeFamily(user.sessionFamilyId, 'logout');
    await this.audit.record({
      action: AUDIT_ACTIONS.logout,
      actorId: user.id,
      entity: 'session_family',
      entityId: user.sessionFamilyId,
      diff: context.deviceId ? { deviceId: context.deviceId } : {},
      ip: context.ip ?? null,
    });
  }

  async logoutAll(user: AuthenticatedUser, context: RequestContext): Promise<void> {
    const revoked = await this.sessions.revokeAllForUser(user.id, 'logout_all');
    await this.audit.record({
      action: AUDIT_ACTIONS.logoutAll,
      actorId: user.id,
      entity: 'user',
      entityId: user.id,
      diff: { familiesRevoked: revoked },
      ip: context.ip ?? null,
    });
  }

  /**
   * Finds or creates the account that owns a proven phone or email and starts a
   * session. The caller (OtpService, MagicLinkService) already holds the identity lock.
   */
  private async signIn(
    tx: Tx,
    { type, value, locale }: VerifiedValue,
    details: SignInDetails,
    context: RequestContext,
    now: Date,
  ): Promise<SignInResult> {
    await this.denyList.assertAllowed(
      {
        ...(type === 'phone' ? { phone: value } : {}),
        deviceIds: [details.deviceId, context.deviceId],
      },
      tx,
    );
    const consent = consentColumns(details.consent, now);
    const identity = await tx.userIdentity.findUnique({
      where: { valueNormalized: value },
      include: { user: true },
    });
    let user: User;
    if (identity) {
      user = identity.user;
      assertUserCanSignIn(user);
      if (!identity.verifiedAt) {
        await tx.userIdentity.update({ where: { id: identity.id }, data: { verifiedAt: now } });
      }
      // Existing users accept new document versions here; keep the date of the first acceptance.
      if (consent && !isCurrentConsent(user)) {
        user = await tx.user.update({ where: { id: user.id }, data: consent });
      }
    } else {
      if (!consent) {
        throw new AppError(
          ERROR_CODES.CONSENT_REQUIRED,
          'Accept the current terms and privacy policy to create an account',
          { details: LEGAL_VERSIONS },
        );
      }
      user = await tx.user.create({
        data: {
          status: 'active',
          role: 'user',
          trustScore: 50,
          locale,
          lastActiveAt: now,
          ...consent,
          identities: {
            create: { type, valueNormalized: value, verifiedAt: now, isPrimary: true },
          },
        },
      });
    }
    if (!identity) await queueNotifications(tx, 'account.welcome', [{ userId: user.id }]);
    const session = await this.sessions.create(
      tx,
      user.id,
      {
        deviceId: details.deviceId,
        platform: details.platform,
        appVersion: details.appVersion,
        ip: context.ip,
      },
      now,
    );
    const isNewUser = !identity;
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.login,
        actorId: user.id,
        entity: 'session_family',
        entityId: session.familyId,
        diff: {
          method: type === 'phone' ? 'phone_otp' : 'email_link',
          isNewUser,
          deviceId: details.deviceId,
          platform: details.platform,
          ...(details.appVersion ? { appVersion: details.appVersion } : {}),
        },
        ip: context.ip ?? null,
      },
      tx,
    );
    if (type === 'phone' && !identity?.verifiedAt) {
      await this.trust.recalculate(tx, user.id, 'phone_verified', now);
    }
    await this.devices.record(tx, details.deviceId, user.id, now);
    return { user, isNewUser, session };
  }

  private async tokenPair(
    user: User,
    session: IssuedSession,
    now: Date,
    twoFactorAt?: Date,
  ): Promise<RefreshResponse> {
    const [access, contacts] = await Promise.all([
      this.tokens.issueAccessToken(
        { sub: user.id, sid: session.familyId, role: user.role, twoFactorAt },
        now,
      ),
      this.identities.contacts(user.id),
    ]);
    return {
      accessToken: access.token,
      accessTokenExpiresIn: access.expiresIn,
      refreshToken: session.refreshToken,
      refreshTokenExpiresAt: session.refreshTokenExpiresAt.toISOString(),
      user: toAuthUser(user, contacts, now),
    };
  }
}

/** Columns to store, or null when the client did not accept the current documents. */
function consentColumns(consent: Consent | undefined, now: Date) {
  if (!consent || !isCurrentConsent(consent)) return null;
  return { ...LEGAL_VERSIONS, consentAcceptedAt: now };
}

export function toAuthUser(
  user: User,
  contacts: { phone: string | null; email: string | null },
  now = new Date(),
): AuthUser {
  return {
    id: user.id,
    displayName: user.displayName,
    locale: user.locale,
    role: user.role,
    status: effectiveStatus(user, now),
    trustTier: toAuthenticatedUser(user, '', now).trustTier,
    ...contacts,
    createdAt: user.createdAt.toISOString(),
  };
}
