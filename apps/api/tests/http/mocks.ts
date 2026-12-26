/**
 * Pure (no workerd imports) test doubles shared by setup.ts's `vi.mock` factories and the
 * harness: the header-based session lookup and the captured-email sink.
 */

export const TEST_USER_HEADER = 'x-test-user-id';

type SessionUser = { id: string } & Record<string, unknown>;
let findUser: ((id: string) => Promise<SessionUser | undefined>) | undefined;

/** Registered by the harness once the DB is available. */
export function setSessionUserLookup(fn: (id: string) => Promise<SessionUser | undefined>) {
  findUser = fn;
}

/**
 * Replacement for `auth.api.getSession`: reads `x-test-user-id` from the headers,
 * loads that user from the DB and returns a Better Auth-shaped session, else null.
 */
export async function getSessionMock({ headers }: { headers: Headers }) {
  const userId = headers.get(TEST_USER_HEADER);
  if (!userId || !findUser) return null;
  const user = await findUser(userId);
  if (!user) return null;
  return {
    user,
    session: {
      id: `session-${user.id}`,
      token: `token-${user.id}`,
      userId: user.id,
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    },
  };
}

// ---------------------------------------------------------------------------
// Email capture
// ---------------------------------------------------------------------------

export type SentEmail = { to: string | string[]; subject: string; text?: string; html?: string };

export const emails: SentEmail[] = [];
export const emailFailure = { enabled: false };

/** Mock for `sendEmail` in src/config/email.ts. */
export async function sendEmailMock(options: SentEmail): Promise<void> {
  if (emailFailure.enabled) throw new Error('SMTP down');
  emails.push(options);
}

/** Notification emails are fire-and-forget; poll until `count` have arrived (or time out). */
export async function waitForEmails(count: number, timeoutMs = 2000): Promise<SentEmail[]> {
  const start = Date.now();
  while (emails.length < count && Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 10));
  }
  return [...emails];
}

/** Give un-awaited background work a chance to run so "no email sent" assertions are meaningful. */
export async function settle(ms = 150): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}
