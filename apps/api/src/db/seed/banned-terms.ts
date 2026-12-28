import { normalizeTerm, type BannedTermsFile } from './data.js';

import type { Db } from './types.js';

/** Upserts banned terms by (locale, normalised pattern). */
export async function seedBannedTerms(db: Db, file: BannedTermsFile): Promise<void> {
  for (const term of file.terms) {
    const pattern = normalizeTerm(term.pattern);
    await db.bannedTerm.upsert({
      where: { locale_pattern: { locale: term.locale, pattern } },
      create: { locale: term.locale, pattern, action: term.action },
      update: { action: term.action },
    });
  }
}
