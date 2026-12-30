import { STAFF_ROLES } from '@celis/contracts';
import type { StaffRole } from '@celis/contracts';
import type { AdminMessages } from '@celis/i18n/admin';

export interface Section {
  path: string;
  label: keyof AdminMessages['nav'];
  /** The lowest role that may open it. The API checks again for each request. */
  role: StaffRole;
}
export interface SectionGroup {
  label: keyof AdminMessages['nav'];
  sections: readonly Section[];
}

/** The menu, and at the same time who may open which page. */
export const SECTION_GROUPS = [
  {
    label: 'overview',
    sections: [{ path: '/', label: 'dashboard', role: 'moderator' }],
  },
  {
    label: 'moderation',
    sections: [
      { path: '/queue', label: 'queue', role: 'moderator' },
      { path: '/listings', label: 'listings', role: 'moderator' },
      { path: '/users', label: 'users', role: 'moderator' },
      { path: '/reports', label: 'reports', role: 'moderator' },
      { path: '/appeals', label: 'appeals', role: 'moderator' },
    ],
  },
  {
    label: 'settings',
    sections: [
      { path: '/catalog', label: 'catalog', role: 'admin' },
      { path: '/locations', label: 'locations', role: 'admin' },
      // Moderators may read them (ADR-0011); changing them needs a senior moderator.
      { path: '/banned-terms', label: 'bannedTerms', role: 'moderator' },
      { path: '/audit-log', label: 'auditLog', role: 'admin' },
    ],
  },
] as const satisfies readonly SectionGroup[];

export type SectionPath = (typeof SECTION_GROUPS)[number]['sections'][number]['path'];

export const hasRole = (role: StaffRole, needed: StaffRole): boolean =>
  STAFF_ROLES.indexOf(role) >= STAFF_ROLES.indexOf(needed);

/** What this role sees in the menu. Groups without a page are left out. */
export function sectionsFor(role: StaffRole): SectionGroup[] {
  return SECTION_GROUPS.map((group) => ({
    label: group.label,
    sections: group.sections.filter((section) => hasRole(role, section.role)),
  })).filter((group) => group.sections.length > 0);
}

export const isInSection = (pathname: string, path: string): boolean =>
  pathname === path || (path !== '/' && pathname.startsWith(`${path}/`));

/** The lowest role for an address. Pages outside the menu are open to all staff. */
export function roleForPath(pathname: string): StaffRole {
  const sections: readonly Section[] = SECTION_GROUPS.flatMap((group) => [...group.sections]);
  return sections.find(({ path }) => isInSection(pathname, path))?.role ?? 'moderator';
}
