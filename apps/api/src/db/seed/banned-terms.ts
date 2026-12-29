import { normalizeTerm, type BannedTermsFile } from './data.js';

import type { Db } from './types.js';

/** Adds missing banned terms. Existing ones stay as they are: admins edit them in the panel. */
export async function seedBannedTerms(db: Db, file: BannedTermsFile): Promise<void> {
  for (const term of file.terms) {
    const pattern = normalizeTerm(term.pattern);
    await db.bannedTerm.upsert({
      where: { locale_pattern: { locale: term.locale, pattern } },
      create: { locale: term.locale, pattern, action: term.action },
      update: {},
    });
  }
}
