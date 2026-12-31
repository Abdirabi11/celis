import { z } from 'zod';

import { MaskedIdentitySchema } from './account.js';
import { LocaleSchema, PLATFORMS, USER_ROLES, USER_STATUSES } from './auth.js';
import { TRUST_TIERS } from './http.js';
import { LISTING_STATUSES, ListingSchema } from './listings/listings.js';
import { idOrSlug } from './listings/search.js';
import { BADGES } from './listings/seller.js';
import { MODERATION_REASON_CODES } from './moderation.js';
import { REPORT_REASONS, REPORT_STATUSES, REPORT_TARGETS } from './safety.js';

// Requests and responses of /v1/admin/*: staff only, signed in with a second factor.

/** Lowest first: everybody may do what the roles before them may do. */
export const STAFF_ROLES = ['moderator', 'senior_moderator', 'admin'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** How long one TOTP code opens the admin API on one device. */
export const TWO_FACTOR_TTL_SEC = 12 * 60 * 60;
/** How long a claimed case is reserved for one moderator. */
export const CASE_LOCK_SEC = 10 * 60;

const cursor = z.uuid().optional();
const pageLimit = z.coerce.number().int().min(1).max(100).default(25);
const reasonCode = z.enum(MODERATION_REASON_CODES);
/** For colleagues. Never shown to the seller. */
const note = z.string().trim().min(1).max(1000);

// ── /v1/admin/2fa ────────────────────────────────────────────────────────────

export const TwoFactorSetupSchema = z
  .object({
    /** Base32, to type into an authenticator app. Shown only once. */
    secret: z.string(),
    /** The same as a link, for a QR code. */
    otpauthUrl: z.string(),
  })
  .meta({ id: 'TwoFactorSetup' });
export type TwoFactorSetup = z.infer<typeof TwoFactorSetupSchema>;

export const TwoFactorCodeBodySchema = z
  .strictObject({ code: z.string().regex(/^\d{6}$/, 'must be 6 digits') })
  .meta({ id: 'TwoFactorCodeBody' });
export type TwoFactorCodeBody = z.infer<typeof TwoFactorCodeBodySchema>;

export const TwoFactorSessionSchema = z
  .object({
    /** Replaces the access token. Tokens from later refreshes are verified too. */
    accessToken: z.string(),
    accessTokenExpiresIn: z.number().int().positive(),
    /** After this, a new code is needed. */
    verifiedUntil: z.iso.datetime(),
  })
  .meta({ id: 'TwoFactorSession' });
export type TwoFactorSession = z.infer<typeof TwoFactorSessionSchema>;

// ── Queue and cases ──────────────────────────────────────────────────────────

export const CASE_SOURCES = ['auto', 'report', 'new_user', 'keyword', 'appeal', 'staff'] as const;
export const CASE_TARGETS = ['listing', 'user', 'message', 'media'] as const;

export const QueueQuerySchema = z.object({
  /** ID or slug. Together with `category`: only cases about listings. */
  city: idOrSlug.optional(),
  /** ID or slug. Includes everything below it. */
  category: idOrSlug.optional(),
  source: z.enum(CASE_SOURCES).optional(),
  /** Only cases waiting at least this long. */
  minAgeMinutes: z.coerce.number().int().min(0).max(525_600).optional(),
  /** 0–100. */
  minPriority: z.coerce.number().int().min(0).max(100).optional(),
  /** `true` leaves out appeals that somebody else has to decide: against your decisions, and your own. */
  decidableByMe: z.enum(['true', 'false']).optional(),
  cursor,
  limit: pageLimit,
});
export type QueueQuery = z.infer<typeof QueueQuerySchema>;

const AdminUserRefSchema = z.object({
  id: z.uuid(),
  displayName: z.string().nullable(),
  status: z.enum(USER_STATUSES),
  trustScore: z.number().int(),
  /** Strikes that count. */
  strikes: z.number().int(),
});

const ListingSummarySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: z.enum(LISTING_STATUSES),
  priceMinor: z.number().int(),
  currency: z.string(),
  categoryId: z.uuid(),
  cityId: z.uuid(),
  image: z.url().nullable(),
});

export const ModerationCaseSchema = z
  .object({
    id: z.uuid(),
    targetType: z.enum(CASE_TARGETS),
    targetId: z.uuid(),
    source: z.enum(CASE_SOURCES),
    priority: z.number().int(),
    /** What the checks and reports found, e.g. {"reasons":["new_seller"],"reports":{"scam":2}}. */
    details: z.record(z.string(), z.unknown()),
    createdAt: z.iso.datetime(),
    /** null: free to claim. */
    claim: z
      .object({
        moderatorId: z.uuid(),
        moderatorName: z.string().nullable(),
        until: z.iso.datetime(),
      })
      .nullable(),
    /** null when the case is not about a listing. All of it: GET /v1/admin/listings/{id}. */
    listing: ListingSummarySchema.nullable(),
    /** The seller, the reported user or the owner of the photo. */
    owner: AdminUserRefSchema.nullable(),
    /** Set when the source is `appeal`. */
    appeal: z
      .object({
        id: z.uuid(),
        message: z.string(),
        /** You made the decision that is appealed: somebody else has to review it. */
        isOwnDecision: z.boolean(),
        /** What is appealed. null: the automatic checks decided. */
        decision: z
          .object({
            action: z.string(),
            reasonCode: z.string().nullable(),
            decidedAt: z.iso.datetime(),
          })
          .nullable(),
      })
      .nullable(),
  })
  .meta({ id: 'ModerationCase' });
export type ModerationCase = z.infer<typeof ModerationCaseSchema>;

export const ModerationQueueSchema = z
  .object({
    cases: z.array(ModerationCaseSchema),
    nextCursor: z.uuid().nullable(),
    /** All open cases that match the filters, on every page. */
    total: z.number().int(),
  })
  .meta({ id: 'ModerationQueue' });
export type ModerationQueue = z.infer<typeof ModerationQueueSchema>;

export const CaseClaimSchema = z
  .object({ caseId: z.uuid(), until: z.iso.datetime() })
  .meta({ id: 'CaseClaim' });
export type CaseClaim = z.infer<typeof CaseClaimSchema>;

export const CloseCaseBodySchema = z.strictObject({ note }).meta({ id: 'CloseCaseBody' });
export type CloseCaseBody = z.infer<typeof CloseCaseBodySchema>;

// ── POST /v1/admin/listings/:id/decision ─────────────────────────────────────

export const LISTING_DECISIONS = ['approve', 'reject', 'remove'] as const;
export type ListingDecision = (typeof LISTING_DECISIONS)[number];

/** `remove` also gives the seller a strike. */
export const ListingDecisionBodySchema = z
  .strictObject({
    decision: z.enum(LISTING_DECISIONS),
    reasonCode: reasonCode.optional(),
    note: note.optional(),
  })
  .refine((body) => (body.decision === 'approve') === (body.reasonCode === undefined), {
    path: ['reasonCode'],
    error: 'is required to reject or remove, and not allowed to approve',
  })
  .refine((body) => body.reasonCode !== 'other' || body.note !== undefined, {
    path: ['note'],
    error: 'is required for the reason "other"',
  })
  .meta({ id: 'ListingDecisionBody' });
export type ListingDecisionBody = z.infer<typeof ListingDecisionBodySchema>;

export const ListingDecisionResultSchema = z
  .object({
    caseId: z.uuid(),
    listingStatus: z.enum(LISTING_STATUSES),
    /** The seller afterwards. */
    seller: z.object({
      id: z.uuid(),
      status: z.enum(USER_STATUSES),
      strikes: z.number().int(),
    }),
  })
  .meta({ id: 'ListingDecisionResult' });
export type ListingDecisionResult = z.infer<typeof ListingDecisionResultSchema>;

// ── Users ────────────────────────────────────────────────────────────────────

const days = z.number().int().min(1).max(365);

/** Cannot post. Without `days`: until somebody lifts it. */
export const LimitUserBodySchema = z
  .strictObject({ reasonCode, note: note.optional(), days: days.optional() })
  .meta({ id: 'LimitUserBody' });
export type LimitUserBody = z.infer<typeof LimitUserBodySchema>;

/** Cannot sign in, and the listings are hidden. Always for a limited time. */
export const SuspendUserBodySchema = z
  .strictObject({ reasonCode, note: note.optional(), days })
  .meta({ id: 'SuspendUserBody' });
export type SuspendUserBody = z.infer<typeof SuspendUserBodySchema>;

/** For good; also refuses the phone number and the devices. */
export const BanUserBodySchema = z.strictObject({ reasonCode, note }).meta({ id: 'BanUserBody' });
export type BanUserBody = z.infer<typeof BanUserBodySchema>;

/** Lifts a ban, a suspension or a limit. */
export const UnbanUserBodySchema = z.strictObject({ note }).meta({ id: 'UnbanUserBody' });
export type UnbanUserBody = z.infer<typeof UnbanUserBodySchema>;

/** `id_document` follows with the ID review in Phase 2. */
export const UserBadgeBodySchema = z
  .strictObject({ badge: z.enum(['pro_business']), granted: z.boolean(), note: note.optional() })
  .meta({ id: 'UserBadgeBody' });
export type UserBadgeBody = z.infer<typeof UserBadgeBodySchema>;

export const UserRestrictionSchema = z
  .object({
    userId: z.uuid(),
    status: z.enum(USER_STATUSES),
    /** null: no end. */
    until: z.iso.datetime().nullable(),
  })
  .meta({ id: 'UserRestriction' });
export type UserRestriction = z.infer<typeof UserRestrictionSchema>;

const AdminReportFields = {
  id: z.uuid(),
  targetType: z.enum(REPORT_TARGETS),
  targetId: z.uuid(),
  reason: z.enum(REPORT_REASONS),
  details: z.string().nullable(),
  status: z.enum(REPORT_STATUSES),
  reporterId: z.uuid(),
  caseId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  handledAt: z.iso.datetime().nullable(),
};

/** Accounts used on the same device. A hint, not proof: phones are shared. */
const linkedAccounts = z.array(AdminUserRefSchema.extend({ sharedDevices: z.number().int() }));
const listingCounts = z.partialRecord(z.enum(LISTING_STATUSES), z.number().int());

export const AdminUserSchema = AdminUserRefSchema.extend({
  role: z.enum(USER_ROLES),
  /** The language of our messages to them. */
  locale: LocaleSchema,
  trustTier: z.enum(TRUST_TIERS),
  /** End of a limit or suspension. */
  statusUntil: z.iso.datetime().nullable(),
  /** `strikes` or `staff`. */
  statusReason: z.string().nullable(),
  badges: z.array(z.enum(BADGES)),
  /** Masked. */
  identities: z.array(MaskedIdentitySchema),
  createdAt: z.iso.datetime(),
  lastActiveAt: z.iso.datetime().nullable(),
  listingCounts,
  /** The latest 20. */
  listings: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      status: z.enum(LISTING_STATUSES),
      statusReason: z.string().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
  /** About this user or their listings; the latest 20. */
  reportsReceived: z.array(z.object(AdminReportFields)),
  reportsFiledCount: z.number().int(),
  /** The latest 20. */
  reportsFiled: z.array(z.object(AdminReportFields)),
  /** Newest first, also the ones that no longer count. */
  strikeHistory: z.array(
    z.object({
      id: z.uuid(),
      caseId: z.uuid(),
      reasonCode: z.string(),
      createdAt: z.iso.datetime(),
      /** An appeal was accepted. */
      revokedAt: z.iso.datetime().nullable(),
    }),
  ),
  /** Where they are signed in now. Without IP addresses: nobody needs them to moderate. */
  sessions: z.array(
    z.object({
      id: z.uuid(),
      platform: z.enum(PLATFORMS),
      appVersion: z.string().nullable(),
      signedInAt: z.iso.datetime(),
      lastActiveAt: z.iso.datetime(),
    }),
  ),
  /** Everything moderators did about this user and their listings; the latest 50. */
  history: z.array(
    z.object({
      caseId: z.uuid(),
      targetType: z.enum(CASE_TARGETS),
      targetId: z.uuid(),
      action: z.string(),
      reasonCode: z.string().nullable(),
      note: z.string().nullable(),
      actorId: z.uuid().nullable(),
      actorName: z.string().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
  linkedAccounts,
}).meta({ id: 'AdminUser' });
export type AdminUser = z.infer<typeof AdminUserSchema>;

// ── GET /v1/admin/listings/:id ───────────────────────────────────────────────

/** Everything a moderator needs to decide about a listing. */
export const ListingReviewSchema = z
  .object({
    listing: ListingSchema,
    /** The open one. An appeal comes first: the listing cannot be decided before it. */
    case: ModerationCaseSchema.nullable(),
    /** Banned terms in the text, by the current list. Positions are those of JavaScript strings. */
    terms: z.array(
      z.object({
        /** title | description | landmarkText | attributes.<key> */
        field: z.string(),
        start: z.number().int(),
        end: z.number().int(),
        pattern: z.string(),
        action: z.enum(['block', 'review']),
      }),
    ),
    /** Of listings online in the same category: 80 % cost between low and high. null: too few. */
    priceRange: z
      .object({
        count: z.number().int(),
        lowMinor: z.number().int(),
        medianMinor: z.number().int(),
        highMinor: z.number().int(),
      })
      .nullable(),
    seller: AdminUserRefSchema.extend({
      role: z.enum(USER_ROLES),
      locale: LocaleSchema,
      trustTier: z.enum(TRUST_TIERS),
      createdAt: z.iso.datetime(),
      listingCounts,
      /** Without this one; the latest 10. */
      otherListings: z.array(
        ListingSummarySchema.omit({ categoryId: true, cityId: true }).extend({
          createdAt: z.iso.datetime(),
        }),
      ),
      linkedAccounts,
    }),
    /** Other listings with the same photo or the same title, category and price. */
    matches: z.array(
      z.object({
        listing: ListingSummarySchema.omit({ categoryId: true, cityId: true }),
        seller: AdminUserRefSchema,
        isSameText: z.boolean(),
        photos: z.array(
          z.object({
            /** The photo of the listing under review. */
            mediaId: z.uuid(),
            image: z.url(),
            matchImage: z.url(),
            /** Differing bits of 64; 0 = the same picture. */
            distance: z.number().int(),
          }),
        ),
      }),
    ),
    /** Newest first; the latest 100. */
    history: z.array(
      z.object({
        id: z.uuid(),
        kind: z.enum(['status', 'action', 'report']),
        at: z.iso.datetime(),
        /** null: the system, or an account that is gone. Reporters are not named here. */
        actor: z
          .object({ id: z.uuid(), displayName: z.string().nullable(), isSeller: z.boolean() })
          .nullable(),
        /** The new status, what a moderator did, or `reported`. */
        event: z.string(),
        from: z.enum(LISTING_STATUSES).nullable(),
        reason: z.string().nullable(),
        note: z.string().nullable(),
      }),
    ),
  })
  .meta({ id: 'ListingReview' });
export type ListingReview = z.infer<typeof ListingReviewSchema>;

// ── Reports ──────────────────────────────────────────────────────────────────

export const AdminReportsQuerySchema = z.object({
  status: z.enum(REPORT_STATUSES).default('open'),
  targetType: z.enum(REPORT_TARGETS).optional(),
  reason: z.enum(REPORT_REASONS).optional(),
  cursor,
  limit: pageLimit,
});
export type AdminReportsQuery = z.infer<typeof AdminReportsQuerySchema>;

export const AdminReportSchema = z.object(AdminReportFields).meta({ id: 'AdminReport' });
export type AdminReport = z.infer<typeof AdminReportSchema>;

export const AdminReportPageSchema = z
  .object({ reports: z.array(AdminReportSchema), nextCursor: z.uuid().nullable() })
  .meta({ id: 'AdminReportPage' });
export type AdminReportPage = z.infer<typeof AdminReportPageSchema>;

export const ReportGroupsQuerySchema = z.object({
  targetType: z.enum(REPORT_TARGETS).optional(),
  /** Groups with at least one open report for this reason. */
  reason: z.enum(REPORT_REASONS).optional(),
  /** `nextCursor` of the previous page. */
  cursor,
  limit: pageLimit,
});
export type ReportGroupsQuery = z.infer<typeof ReportGroupsQuerySchema>;

/** The open reports about one listing or person. */
export const ReportGroupSchema = z
  .object({
    targetType: z.enum(REPORT_TARGETS),
    targetId: z.uuid(),
    openCount: z.number().int(),
    reasons: z.partialRecord(z.enum(REPORT_REASONS), z.number().int()),
    /** Of the oldest open report. */
    since: z.iso.datetime(),
    listing: ListingSummarySchema.nullable(),
    /** The reported person, or the seller. */
    owner: AdminUserRefSchema.nullable(),
    /** The oldest 20 open ones. */
    reports: z.array(
      AdminReportSchema.extend({
        reporter: AdminUserRefSchema.extend({
          /** What became of their earlier reports. */
          reportsActioned: z.number().int(),
          reportsDismissed: z.number().int(),
        }),
      }),
    ),
  })
  .meta({ id: 'ReportGroup' });
export type ReportGroup = z.infer<typeof ReportGroupSchema>;

export const ReportGroupPageSchema = z
  .object({ groups: z.array(ReportGroupSchema), nextCursor: z.uuid().nullable() })
  .meta({ id: 'ReportGroupPage' });
export type ReportGroupPage = z.infer<typeof ReportGroupPageSchema>;

export const ResolveReportBodySchema = z
  .strictObject({ resolution: z.enum(['actioned', 'dismissed']), note: note.optional() })
  .meta({ id: 'ResolveReportBody' });
export type ResolveReportBody = z.infer<typeof ResolveReportBodySchema>;

// ── Appeals ──────────────────────────────────────────────────────────────────

/** `accept` undoes the decision, including its strike. */
export const AppealDecisionBodySchema = z
  .strictObject({ decision: z.enum(['accept', 'reject']), note })
  .meta({ id: 'AppealDecisionBody' });
export type AppealDecisionBody = z.infer<typeof AppealDecisionBodySchema>;

// ── Banned terms ─────────────────────────────────────────────────────────────

export const BANNED_TERM_KINDS = ['literal', 'regex'] as const;
export const BANNED_TERM_ACTIONS = ['block', 'review'] as const;

/** The API also checks that a `regex` uses only the safe subset. */
export const CreateBannedTermBodySchema = z
  .strictObject({
    locale: LocaleSchema,
    kind: z.enum(BANNED_TERM_KINDS).default('literal'),
    /** Matched as whole words, ignoring case. */
    pattern: z.string().normalize('NFC').trim().min(2).max(200),
    /** `block` rejects the listing, `review` sends it to a moderator. */
    action: z.enum(BANNED_TERM_ACTIONS),
  })
  .meta({ id: 'CreateBannedTermBody' });
export type CreateBannedTermBody = z.infer<typeof CreateBannedTermBodySchema>;

export const UpdateBannedTermBodySchema = z
  .strictObject({
    locale: LocaleSchema,
    kind: z.enum(BANNED_TERM_KINDS),
    pattern: CreateBannedTermBodySchema.shape.pattern,
    action: z.enum(BANNED_TERM_ACTIONS),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { error: 'provide at least one field to change' })
  .meta({ id: 'UpdateBannedTermBody' });
export type UpdateBannedTermBody = z.infer<typeof UpdateBannedTermBodySchema>;

export const BannedTermsQuerySchema = z.object({
  locale: LocaleSchema.optional(),
  /** Part of the pattern. */
  q: z.string().trim().min(1).max(100).optional(),
  cursor,
  limit: pageLimit,
});
export type BannedTermsQuery = z.infer<typeof BannedTermsQuerySchema>;

export const BannedTermSchema = z
  .object({
    id: z.uuid(),
    locale: LocaleSchema,
    kind: z.enum(BANNED_TERM_KINDS),
    pattern: z.string(),
    action: z.enum(BANNED_TERM_ACTIONS),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'BannedTerm' });
export type BannedTerm = z.infer<typeof BannedTermSchema>;

export const BannedTermPageSchema = z
  .object({ terms: z.array(BannedTermSchema), nextCursor: z.uuid().nullable() })
  .meta({ id: 'BannedTermPage' });
export type BannedTermPage = z.infer<typeof BannedTermPageSchema>;

/** Is a text affected by the list, or by a term that is not saved yet? */
export const TestBannedTermsBodySchema = z
  .strictObject({
    text: z.string().min(1).max(5000),
    /** Only this one, instead of the list. */
    term: z
      .strictObject({
        kind: CreateBannedTermBodySchema.shape.kind,
        pattern: CreateBannedTermBodySchema.shape.pattern,
      })
      .optional(),
  })
  .meta({ id: 'TestBannedTermsBody' });
export type TestBannedTermsBody = z.infer<typeof TestBannedTermsBodySchema>;

export const BannedTermsTestSchema = z
  .object({
    /** As it would be stored. Positions refer to this text. */
    text: z.string(),
    /** In order of appearance. */
    matches: z.array(
      z.object({
        start: z.number().int(),
        end: z.number().int(),
        kind: z.enum(BANNED_TERM_KINDS),
        pattern: z.string(),
        /** null: the term that is not saved yet. */
        action: z.enum(BANNED_TERM_ACTIONS).nullable(),
      }),
    ),
  })
  .meta({ id: 'BannedTermsTest' });
export type BannedTermsTest = z.infer<typeof BannedTermsTestSchema>;

// ── GET /v1/admin/metrics/sla ────────────────────────────────────────────────

/** Blueprint §4.6: 30 minutes, counted between 08:00 and 23:00 in Mogadishu (UTC+3). */
export const REVIEW_SLA = { targetSec: 30 * 60, opensAtHour: 8, closesAtHour: 23 } as const;

export const SlaQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(31).default(7),
});
export type SlaQuery = z.infer<typeof SlaQuerySchema>;

const SlaFigures = {
  decided: z.number().int(),
  /** Waiting time within opening hours. null: nothing was decided. */
  medianSec: z.number().int().nullable(),
  p90Sec: z.number().int().nullable(),
  /** 0–1. */
  withinTarget: z.number().nullable(),
};

export const SlaMetricsSchema = z
  .object({
    targetSec: z.number().int(),
    ...SlaFigures,
    /** Right now. */
    waiting: z.object({
      count: z.number().int(),
      overdue: z.number().int(),
      oldestSince: z.iso.datetime().nullable(),
    }),
    /** By day of the decision (Mogadishu time), oldest first. */
    days: z.array(z.object({ date: z.iso.date(), ...SlaFigures })),
  })
  .meta({ id: 'SlaMetrics' });
export type SlaMetrics = z.infer<typeof SlaMetricsSchema>;
