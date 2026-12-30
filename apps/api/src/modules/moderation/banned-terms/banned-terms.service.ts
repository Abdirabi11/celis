import { Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';

import { ERROR_CODES } from '@celis/contracts';
import type {
  BannedTermPage,
  BannedTerm as BannedTermResponse,
  BannedTermsQuery,
  BannedTermsTest,
  CreateBannedTermBody,
  TestBannedTermsBody,
  UpdateBannedTermBody,
  ValidationIssue,
} from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../../common/audit/audit.service.js';
import { AppError } from '../../../common/errors/app-error.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { InjectRedis } from '../../../infra/redis/redis.module.js';

import { compileRestrictedRegex } from './restricted-regex.js';
import { createTermLocator, createTermMatcher, normalizeText } from './term-matcher.js';

import type { StaffActor } from '../../../common/auth/staff.js';
import type { BannedTerm } from '../../../generated/prisma/client.js';
import type { Term, TermMatcher, TermPosition } from './term-matcher.js';

const CACHE_MS = 60_000;
/** Counts changes. Every API process compares it with the version of its own copy. */
const VERSION_KEY = 'moderation:banned-terms:version';

/**
 * Checks text against `banned_terms` (blueprint §4.1), in every language at
 * once, and lets admins edit the list. Each process keeps a compiled copy; an edit
 * applies to the next check in every process. If Redis is down: within a minute.
 */
@Injectable()
export class BannedTermsService {
  private readonly logger = new Logger('BannedTerms');
  private cache: { matcher: TermMatcher; version: string | null; expiresAt: number } | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  async find(text: string): Promise<Term[]> {
    return (await this.matcher())(text);
  }

  /**
   * The check itself, without further database access. Get it before opening a
   * transaction: loading the list inside one would need a second connection.
   */
  async matcher(): Promise<TermMatcher> {
    const now = Date.now();
    // Before the terms: an edit in between makes this copy old, never wrongly new.
    const version = await this.version();
    const { cache } = this;
    if (cache && cache.expiresAt > now && (version === undefined || version === cache.version)) {
      return cache.matcher;
    }
    const terms = await this.prisma.bannedTerm.findMany({
      select: { kind: true, pattern: true, action: true },
    });
    const matcher = createTermMatcher(terms);
    this.cache = { matcher, version: version ?? null, expiresAt: now + CACHE_MS };
    return matcher;
  }

  /** For the review page. Rare enough to read the list each time. */
  async locate<Field extends string>(
    texts: readonly { field: Field; text: string }[],
  ): Promise<(TermPosition & { field: Field })[]> {
    const find = createTermLocator(
      await this.prisma.bannedTerm.findMany({
        select: { kind: true, pattern: true, action: true },
      }),
    );
    return texts.flatMap(({ field, text }) =>
      find(text).map((position) => ({ field, ...position })),
    );
  }

  /** What the check finds in a text, with the saved terms or with a new one. */
  async test({ text: input, term }: TestBannedTermsBody): Promise<BannedTermsTest> {
    // Listings are stored in NFC, and checked like that.
    const text = input.normalize('NFC');
    const find = createTermLocator(
      term
        ? [{ ...term, pattern: checkedPattern(term), action: 'review' }]
        : await this.prisma.bannedTerm.findMany({
            select: { kind: true, pattern: true, action: true },
          }),
    );
    return {
      text,
      matches: find(text).map(({ term: { kind, pattern, action }, start, end }) => ({
        start,
        end,
        kind,
        pattern,
        action: term ? null : action,
      })),
    };
  }

  async list({ locale, q, cursor, limit }: BannedTermsQuery): Promise<BannedTermPage> {
    const rows = await this.prisma.bannedTerm.findMany({
      where: {
        ...(locale === undefined ? {} : { locale }),
        ...(q === undefined ? {} : { pattern: { contains: q, mode: 'insensitive' } }),
        ...(cursor === undefined ? {} : { id: { gt: cursor } }),
      },
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    return {
      terms: page.map(toResponse),
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async create(actor: StaffActor, body: CreateBannedTermBody): Promise<BannedTermResponse> {
    const data = { ...body, pattern: checkedPattern(body) };
    const term = await this.change((tx) => tx.bannedTerm.create({ data }), {
      actor,
      action: AUDIT_ACTIONS.termCreated,
      diff: () => ({ after: contentOf(data) }),
    });
    return toResponse(term);
  }

  async update(
    actor: StaffActor,
    id: string,
    body: UpdateBannedTermBody,
  ): Promise<BannedTermResponse> {
    let before: BannedTerm | undefined;
    const term = await this.change(
      async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM banned_terms WHERE id = ${id}::uuid FOR UPDATE`;
        const found = await tx.bannedTerm.findUnique({ where: { id } });
        if (!found) throw termNotFound();
        before = found;
        const next = {
          locale: body.locale ?? found.locale,
          kind: body.kind ?? found.kind,
          pattern: body.pattern ?? found.pattern,
          action: body.action ?? found.action,
        };
        return tx.bannedTerm.update({
          where: { id },
          data: { ...next, pattern: checkedPattern(next) },
        });
      },
      {
        actor,
        action: AUDIT_ACTIONS.termUpdated,
        diff: (after) => ({ before: before ? contentOf(before) : null, after: contentOf(after) }),
      },
    );
    return toResponse(term);
  }

  async delete(actor: StaffActor, id: string): Promise<void> {
    await this.change(
      async (tx) => {
        const term = await tx.bannedTerm.findUnique({ where: { id } });
        const { count } = await tx.bannedTerm.deleteMany({ where: { id } });
        if (!term || count === 0) throw termNotFound();
        return term;
      },
      { actor, action: AUDIT_ACTIONS.termDeleted, diff: (term) => ({ before: contentOf(term) }) },
    );
  }

  /** One transaction with its audit entry; afterwards every process loads the list again. */
  private async change(
    run: (tx: Prisma.TransactionClient) => Promise<BannedTerm>,
    entry: {
      actor: StaffActor;
      action: (typeof AUDIT_ACTIONS)['termCreated' | 'termUpdated' | 'termDeleted'];
      diff: (term: BannedTerm) => Prisma.InputJsonObject;
    },
  ): Promise<BannedTerm> {
    let term: BannedTerm;
    try {
      term = await this.prisma.$transaction(async (tx) => {
        const result = await run(tx);
        await this.audit.record(
          {
            action: entry.action,
            actorId: entry.actor.id,
            entity: 'banned_term',
            entityId: result.id,
            diff: entry.diff(result),
            ip: entry.actor.ip,
          },
          tx,
        );
        return result;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(ERROR_CODES.CONFLICT, 'This term exists already for this language');
      }
      throw error;
    }
    this.cache = undefined;
    try {
      await this.redis.incr(VERSION_KEY);
    } catch (error) {
      this.logger.warn({ err: error }, 'Other processes use the old terms for up to a minute');
    }
    return term;
  }

  /** undefined: Redis cannot tell. */
  private async version(): Promise<string | null | undefined> {
    try {
      return await this.redis.get(VERSION_KEY);
    } catch {
      return undefined;
    }
  }
}

/** The pattern as it is stored. Throws VALIDATION_FAILED when it is unsafe or useless. */
function checkedPattern({ kind, pattern }: Pick<Term, 'kind' | 'pattern'>): string {
  if (kind === 'literal') {
    if (!/[\p{L}\p{N}]/u.test(pattern)) throw invalidPattern('needs a letter or a digit');
    return normalizeText(pattern);
  }
  const result = compileRestrictedRegex(pattern);
  if (!result.ok) throw invalidPattern(result.error);
  // As it was written: that is what the next editor expects to see.
  return pattern;
}

function invalidPattern(message: string): AppError {
  const issue: ValidationIssue = { path: 'pattern', message, code: 'custom' };
  return new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', {
    details: [issue],
  });
}

const termNotFound = () => new AppError(ERROR_CODES.NOT_FOUND, 'Term not found');

const contentOf = ({
  locale,
  kind,
  pattern,
  action,
}: Omit<BannedTerm, 'id' | 'createdAt' | 'updatedAt'>) => ({
  locale,
  kind,
  pattern,
  action,
});

function toResponse(term: BannedTerm): BannedTermResponse {
  return { id: term.id, ...contentOf(term), updatedAt: term.updatedAt.toISOString() };
}
