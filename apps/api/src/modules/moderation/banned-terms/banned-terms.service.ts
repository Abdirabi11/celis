import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../infra/prisma/prisma.service.js';

import { createTermMatcher } from './term-matcher.js';

import type { Term, TermMatcher } from './term-matcher.js';

const CACHE_MS = 60_000;

/**
 * Checks text against `banned_terms` (blueprint §4.1), in every language at
 * once. The list is cached for a minute, so admin edits apply within a minute.
 */
@Injectable()
export class BannedTermsService {
  private cache: { matcher: TermMatcher; expiresAt: number } | undefined;

  constructor(private readonly prisma: PrismaService) {}

  async find(text: string): Promise<Term[]> {
    const now = Date.now();
    if (!this.cache || this.cache.expiresAt <= now) {
      const terms = await this.prisma.bannedTerm.findMany({
        select: { pattern: true, action: true },
      });
      this.cache = { matcher: createTermMatcher(terms), expiresAt: now + CACHE_MS };
    }
    return this.cache.matcher(text);
  }
}
