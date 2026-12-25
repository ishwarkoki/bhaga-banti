/**
 * THE switch for the Express -> Hono port. A domain listed in PORTED_DOMAINS has
 * its http test files run against the Hono worker on D1 (vitest project
 * `http-hono`) in addition to Express (`http-express`).
 *
 * No imports here: vitest.config.ts reads this file.
 */
export const DOMAIN_FILES = {
  app: ['app'],
  groups: ['groups', 'expenses'],
  expenses: ['expenses', 'expenses-create'],
  balances: ['balances'],
  settlements: ['settlements'],
  invites: ['invites'],
} as const;

export type Domain = keyof typeof DOMAIN_FILES;

export const PORTED_DOMAINS: readonly Domain[] = [
  'groups',
  'expenses',
  'settlements',
  'invites',
  'balances',
];

/** Test files (globs relative to apps/api) the hono target runs. */
export const honoTestFiles = (): string[] =>
  PORTED_DOMAINS.flatMap((d) => DOMAIN_FILES[d].map((f) => `tests/http/${f}.test.ts`));
