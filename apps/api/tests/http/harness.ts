/**
 * HTTP test harness. Test files talk to a `Client` (method/path/userId/body in,
 * status/body out) that calls the Hono worker's `app.fetch` inside workerd, with data in the
 * project's local D1 (checked-in migrations applied in setup.ts). Sessions come from the
 * `x-test-user-id` header (see `getSessionMock`).
 */
import { randomUUID } from 'node:crypto';
import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import * as sqliteSchema from '@bhaga/db';
import { toPaise } from '@bhaga/shared/money';
import type { Bindings } from '../../src/env.js';
import { TEST_USER_HEADER, emailFailure, emails, settle, setSessionUserLookup } from './mocks.js';

export {
  TEST_USER_HEADER,
  emailFailure,
  emails,
  getSessionMock,
  sendEmailMock,
  settle,
  waitForEmails,
  type SentEmail,
} from './mocks.js';

// ---------------------------------------------------------------------------
// Client abstraction
// ---------------------------------------------------------------------------

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type RequestOptions = {
  method: HttpMethod;
  path: string;
  /** Authenticates as this user (sent as the `x-test-user-id` header). Omit for anonymous. */
  userId?: string;
  body?: unknown;
};

export type ClientResponse = { status: number; body: any; headers: Headers };

export type Client = {
  request(opts: RequestOptions): Promise<ClientResponse>;
};

/** Remember that a request kicked off fire-and-forget work (see `resetDb`). */
function noteResponse(method: HttpMethod, path: string, status: number) {
  if (method === 'POST' && path === '/api/expenses' && status === 201) backgroundWork = true;
}

/**
 * Bindings for the app under test: no rate limiters (the suite sends far more than
 * 100 req/min) and a non-development ENVIRONMENT so error bodies carry no `stack`.
 */
const testEnv: Bindings = {
  ...env,
  ENVIRONMENT: 'test',
  BETTER_AUTH_URL: 'http://api.test',
  FRONTEND_URL: 'http://frontend.test',
  RATE_LIMIT_GENERAL: undefined,
  RATE_LIMIT_AUTH: undefined,
  RATE_LIMIT_INVITE: undefined,
};

type Worker = {
  fetch(request: Request, env: Bindings, ctx: ExecutionContext): Response | Promise<Response>;
};
let worker: Worker | undefined;

/**
 * Called once by setup.ts with the worker's default export. The worker is imported there (not
 * here) because setup.ts mocks some of its modules with factories that import this file.
 */
export function registerWorker(w: Worker) {
  worker = w;
}

async function fetchApp(request: Request): Promise<Response> {
  if (!worker) throw new Error('Worker not registered (setup file missing?)');
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, testEnv, ctx);
  // Drain c.executionCtx.waitUntil work (emails) so tests see it deterministically.
  await waitOnExecutionContext(ctx);
  return response;
}

/** The single place tests get their client from. */
export async function createClient(): Promise<Client> {
  return {
    async request({ method, path, userId, body: rawBody }) {
      // fetch forbids GET bodies.
      const body = method === 'GET' ? undefined : rawBody;
      const headers: Record<string, string> = {};
      if (userId) headers[TEST_USER_HEADER] = userId;
      if (body !== undefined) headers['content-type'] = 'application/json';
      const res = await fetchApp(
        new Request(`http://api.test${path}`, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      noteResponse(method, path, res.status);
      const text = await res.text();
      let parsed: unknown;
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        parsed = { text };
      }
      return { status: res.status, body: parsed, headers: res.headers };
    },
  };
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

export type TestDb = DrizzleD1Database<typeof sqliteSchema>;
export const schema = sqliteSchema;

let backgroundWork = false;
let testDb: TestDb | undefined;

export async function initDb(): Promise<TestDb> {
  testDb ??= drizzle(env.DB, { schema: sqliteSchema });
  setSessionUserLookup((id) =>
    getDb().query.users.findFirst({ where: (u, { eq }) => eq(u.id, id) }),
  );
  return testDb;
}

export function getDb(): TestDb {
  if (!testDb) throw new Error('Test DB not initialised; call initDb() first');
  return testDb;
}

/** Child tables first so plain DELETEs satisfy foreign keys (D1 has no TRUNCATE). */
export const TABLES = [
  'expense_split',
  'expense',
  'recurring_expense',
  'settlements',
  'invitations',
  'group_member',
  'group',
  'session',
  'account',
  'verification',
  'users',
];

export async function resetDb(): Promise<void> {
  if (backgroundWork) {
    // Expense notifications are fire-and-forget; let them finish so a late email cannot leak
    // into the next test (their DB reads + sendEmail take a few ms).
    backgroundWork = false;
    await settle(60);
  }
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM "${t}"`)));
  emails.length = 0;
  emailFailure.enabled = false;
  labels.clear();
}

export function closeDb(): void {
  testDb = undefined;
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export type TestUser = typeof schema.users.$inferSelect;

/**
 * Better Auth ids are 32 alphanumeric characters, not UUIDs. Seeding users with UUIDs once hid
 * a production bug where every user-id validator demanded a UUID.
 */
export function betterAuthId() {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => alphabet[b % 62]).join('');
}

export async function createUser(overrides: Partial<typeof schema.users.$inferInsert> = {}) {
  const db = getDb();
  const id = overrides.id ?? betterAuthId();
  const name = overrides.name ?? `User ${id.slice(0, 4)}`;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const [user] = await db
    .insert(schema.users)
    .values({ id, name, email: `${slug}@example.com`, ...overrides })
    .returning();
  label(user.id, `user:${slug}`);
  return user as TestUser;
}

// ---------------------------------------------------------------------------
// Response normalisation (snapshots)
// ---------------------------------------------------------------------------

/** Timestamps tests send in requests; they are echoed verbatim so serialisation stays visible. */
export const FIXED_DATE = '2025-01-15T10:00:00.000Z';
export const FIXED_DATE_2 = '2025-01-16T10:00:00.000Z';

const labels = new Map<string, string>();

/** Name an ID so snapshots show `<group:trip>` instead of an order-dependent number. */
export function label(id: string, name: string): string {
  labels.set(id, name);
  return id;
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const TOKEN_RE = /\b[0-9a-f]{64}\b/gi;
/** Better Auth user ids (see `betterAuthId`). */
const AUTH_ID_RE = /\b[A-Za-z0-9]{32}\b/g;
const ISO_RE = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})/g;

/**
 * Deterministically rewrites volatile values:
 *  - labelled IDs -> `<label>`; other UUIDs and Better Auth ids -> `<uuid:N>` (N by first occurrence)
 *  - 64-hex invite tokens -> `<token>`
 *  - ISO timestamps -> `<timestamp>` except FIXED_DATE / FIXED_DATE_2
 * Applies to string values and object keys (keys can contain IDs).
 */
export function normalize<T>(value: T): unknown {
  const seen = new Map<string, string>();
  const uuid = (id: string) => {
    const known = labels.get(id) ?? labels.get(id.toLowerCase());
    if (known) return `<${known}>`;
    if (!seen.has(id)) seen.set(id, `<uuid:${seen.size + 1}>`);
    return seen.get(id)!;
  };
  const str = (s: string) =>
    s
      .replace(TOKEN_RE, '<token>')
      .replace(UUID_RE, uuid)
      .replace(AUTH_ID_RE, uuid)
      .replace(ISO_RE, (m) => (m === FIXED_DATE || m === FIXED_DATE_2 ? m : '<timestamp>'));
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return str(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, val]) => [str(k), walk(val)]));
    }
    return v;
  };
  return walk(value);
}

/** What tests pass to `toMatchSnapshot()`. */
export function snap(res: ClientResponse) {
  return { status: res.status, body: normalize(res.body) };
}

// ---------------------------------------------------------------------------
// Scenario helpers (all go through the public HTTP API)
// ---------------------------------------------------------------------------

export async function createGroup(
  api: Client,
  adminId: string,
  name = 'Trip',
  memberIds: string[] = [],
  tag = name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
): Promise<string> {
  const res = await api.request({
    method: 'POST',
    path: '/api/groups',
    userId: adminId,
    body: { name },
  });
  if (res.status !== 201) throw new Error(`createGroup failed: ${JSON.stringify(res.body)}`);
  const groupId: string = res.body.data.id;
  label(groupId, `group:${tag}`);
  for (const memberId of memberIds) {
    const added = await api.request({
      method: 'POST',
      path: `/api/groups/${groupId}/members`,
      userId: adminId,
      body: { userId: memberId },
    });
    if (added.status !== 201) throw new Error(`addMember failed: ${JSON.stringify(added.body)}`);
  }
  return groupId;
}

export type SplitInput = { userId: string; amount: number; percentage?: number; shares?: number };

export async function createExpense(
  api: Client,
  userId: string,
  input: {
    groupId: string;
    amount: number;
    splits: SplitInput[];
    description?: string;
    splitType?: string;
    expenseDate?: string;
    [k: string]: unknown;
  },
  tag?: string,
) {
  const res = await api.request({
    method: 'POST',
    path: '/api/expenses',
    userId,
    body: { description: 'Dinner', expenseDate: FIXED_DATE, ...input },
  });
  if (res.status !== 201) throw new Error(`createExpense failed: ${JSON.stringify(res.body)}`);
  if (tag) label(res.body.data.id, `expense:${tag}`);
  return res;
}

/** Short verb helpers: `const http = verbs(api); await http.get('/api/groups', userId)`. */
export function verbs(api: Client) {
  return {
    get: (path: string, userId?: string) => api.request({ method: 'GET', path, userId }),
    post: (path: string, userId?: string, body?: unknown) =>
      api.request({ method: 'POST', path, userId, body }),
    put: (path: string, userId?: string, body?: unknown) =>
      api.request({ method: 'PUT', path, userId, body }),
    del: (path: string, userId?: string) => api.request({ method: 'DELETE', path, userId }),
  };
}

/** Inserts a settlement row directly (fast setup without going through the HTTP endpoint). */
export async function seedSettlement(input: {
  groupId: string;
  fromUserId: string;
  toUserId: string;
  /** Rupees, e.g. 50 or '50.00'. */
  amount: number | string;
  method?: 'cash' | 'upi' | 'bank_transfer' | 'other';
  notes?: string;
  settledAt?: Date;
  createdAt?: Date;
}) {
  const { amount, ...rest } = input;
  const [row] = await getDb()
    .insert(schema.settlements)
    .values({ id: randomUUID(), ...rest, amountPaise: toPaise(amount) })
    .returning();
  return row;
}

export const UNKNOWN_UUID = '99999999-9999-4999-8999-999999999999';

/**
 * Direct-DB group seeding for test setup (fast). Use `createGroup` (HTTP) when the group
 * endpoints themselves are under test.
 */
export async function seedGroup(
  adminId: string,
  memberIds: string[] = [],
  name = 'Trip',
  tag = name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
): Promise<string> {
  const db = getDb();
  const groupId = randomUUID();
  await db.insert(schema.groups).values({ id: groupId, name, createdBy: adminId });
  await db.insert(schema.groupMembers).values([
    { id: randomUUID(), groupId, userId: adminId, role: 'admin' as const },
    ...memberIds.map((userId) => ({
      id: randomUUID(),
      groupId,
      userId,
      role: 'member' as const,
    })),
  ]);
  label(groupId, `group:${tag}`);
  return groupId;
}
