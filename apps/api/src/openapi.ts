import { z } from 'zod';
import {
  addMemberByIdSchema,
  createExpenseSchema,
  createGroupSchema,
  createInviteSchema,
  createRecurringExpenseSchema,
  createSettlementSchema,
  groupListQuerySchema,
  paginationSchema,
  updateExpenseSchema,
  updateGroupSchema,
  updateProfileSchema,
  updateRecurringExpenseSchema,
} from '@bhaga/shared/validators';

/**
 * OpenAPI 3.1 document for the Hono Worker, generated from the live route table plus the
 * shared Zod schemas. Routes are enumerated from the app itself (so nothing can be
 * undocumented); `OPS` only adds human metadata and the request schemas. A route missing
 * from `OPS` still appears, with a generic summary.
 */

export interface RouteLike {
  method: string;
  path: string;
}

interface Op {
  summary: string;
  tag: string;
  body?: z.ZodType;
  query?: z.ZodType;
  /** Describes the `data` payload of the success envelope (or the file for a download). */
  returns?: string;
  /** A file download instead of the JSON success envelope. */
  produces?: 'text/csv';
  public?: boolean;
}

const OPS: Record<string, Op> = {
  'GET /health': { summary: 'Liveness probe', tag: 'System', public: true },
  'GET /api/me': { summary: 'Current user profile', tag: 'Auth', returns: '{ user }' },
  'PATCH /api/me': {
    summary:
      'Update my profile (name, phone, language, timezone, UPI id; null clears phone/UPI id)',
    tag: 'Auth',
    body: updateProfileSchema,
    returns: '{ user }',
  },

  'POST /api/groups': { summary: 'Create a group', tag: 'Groups', body: createGroupSchema },
  'GET /api/groups': {
    summary: 'List my groups (active by default; archived=true lists archived groups)',
    tag: 'Groups',
    query: groupListQuerySchema,
  },
  'GET /api/groups/:id': { summary: 'Get a group', tag: 'Groups' },
  'PUT /api/groups/:id': {
    summary: 'Update a group (admin)',
    tag: 'Groups',
    body: updateGroupSchema,
  },
  'DELETE /api/groups/:id': { summary: 'Delete a group (admin)', tag: 'Groups' },
  'POST /api/groups/:id/archive': { summary: 'Archive a group (admin)', tag: 'Groups' },
  'DELETE /api/groups/:id/archive': { summary: 'Restore an archived group (admin)', tag: 'Groups' },
  'GET /api/groups/:id/members': { summary: 'List group members', tag: 'Groups' },
  'POST /api/groups/:id/members': {
    summary: 'Add a member by user id (admin)',
    tag: 'Groups',
    body: addMemberByIdSchema,
  },
  'DELETE /api/groups/:id/members/:userId': { summary: 'Remove a member', tag: 'Groups' },

  'GET /api/groups/:groupId/recurring': {
    summary: "List a group's recurring expenses (members)",
    tag: 'Recurring',
    returns: '{ recurring: RecurringExpense[] }',
  },
  'POST /api/groups/:groupId/recurring': {
    summary:
      "Create a recurring expense (payer is the caller; creates today's expense if it starts today)",
    tag: 'Recurring',
    body: createRecurringExpenseSchema,
    returns: 'RecurringExpense',
  },
  'PUT /api/groups/:groupId/recurring/:id': {
    summary: 'Update a recurring expense (creator or admin; frequency and start date are fixed)',
    tag: 'Recurring',
    body: updateRecurringExpenseSchema,
    returns: 'RecurringExpense',
  },
  'DELETE /api/groups/:groupId/recurring/:id': {
    summary: 'Delete a recurring expense (creator or admin; generated expenses stay)',
    tag: 'Recurring',
  },
  'POST /api/groups/:groupId/recurring/:id/pause': {
    summary: 'Pause a recurring expense (creator or admin)',
    tag: 'Recurring',
    returns: 'RecurringExpense',
  },
  'DELETE /api/groups/:groupId/recurring/:id/pause': {
    summary: 'Resume a recurring expense, skipping the paused period (creator or admin)',
    tag: 'Recurring',
    returns: 'RecurringExpense',
  },

  'POST /api/expenses': {
    summary: 'Create an expense',
    tag: 'Expenses',
    body: createExpenseSchema,
  },
  'GET /api/expenses/group/:groupId': {
    summary: 'List a group’s expenses (paginated)',
    tag: 'Expenses',
    query: paginationSchema,
  },
  'GET /api/expenses/:id': { summary: 'Get an expense', tag: 'Expenses' },
  'PUT /api/expenses/:id': {
    summary: 'Update an expense (payer or admin)',
    tag: 'Expenses',
    body: updateExpenseSchema,
  },
  'DELETE /api/expenses/:id': { summary: 'Delete an expense (payer or admin)', tag: 'Expenses' },
  'GET /api/groups/:groupId/export': {
    summary: 'Download a group’s expenses as a CSV spreadsheet',
    tag: 'Expenses',
    produces: 'text/csv',
    returns: 'CSV attachment with one row per expense (all expenses, newest first)',
  },

  'GET /api/balances': { summary: 'My total balance across groups', tag: 'Balances' },
  'GET /api/activity': {
    summary: 'Recent expenses and settlements across my groups (paginated)',
    tag: 'Activity',
    query: paginationSchema,
    returns: '{ activities, pagination }',
  },
  'GET /api/groups/:groupId/balances': {
    summary: 'Per-member balances in a group',
    tag: 'Balances',
  },
  'GET /api/groups/:groupId/simplify': {
    summary: 'Simplified debts (minimum payments to settle up)',
    tag: 'Balances',
  },

  'POST /api/settlements': {
    summary: 'Record a settlement',
    tag: 'Settlements',
    body: createSettlementSchema,
  },
  'GET /api/settlements/user': {
    summary: 'My settlements (paginated)',
    tag: 'Settlements',
    query: paginationSchema,
  },
  'GET /api/settlements/group/:groupId': {
    summary: 'A group’s settlements (paginated)',
    tag: 'Settlements',
    query: paginationSchema,
  },
  'DELETE /api/settlements/:id': { summary: 'Delete a settlement', tag: 'Settlements' },

  'POST /api/groups/:groupId/invites': {
    summary: 'Create an invite link (admin)',
    tag: 'Invites',
    body: createInviteSchema,
  },
  'GET /api/groups/:groupId/invites': { summary: 'List a group’s invites', tag: 'Invites' },
  'GET /api/invites/:token': {
    summary: 'Look up an invite by token',
    tag: 'Invites',
    public: true,
  },
  'POST /api/invites/:token/accept': { summary: 'Accept an invite', tag: 'Invites' },
  'DELETE /api/invites/:id': { summary: 'Revoke an invite', tag: 'Invites' },
  'POST /api/invites/groups/:groupId/invites': {
    summary: 'Create an invite (legacy alias of POST /api/groups/{groupId}/invites)',
    tag: 'Invites',
    body: createInviteSchema,
  },
  'GET /api/invites/groups/:groupId/invites': {
    summary: 'List invites (legacy alias of GET /api/groups/{groupId}/invites)',
    tag: 'Invites',
  },
};

/** Better Auth endpoints, mounted wholesale at /api/auth/*; listed briefly. */
const AUTH_ENDPOINTS: { method: 'get' | 'post'; path: string; summary: string }[] = [
  { method: 'post', path: '/api/auth/sign-up/email', summary: 'Sign up with email and password' },
  { method: 'post', path: '/api/auth/sign-in/email', summary: 'Sign in; sets the session cookie' },
  { method: 'post', path: '/api/auth/sign-out', summary: 'Sign out; clears the session cookie' },
  { method: 'get', path: '/api/auth/get-session', summary: 'Resolve the current session' },
];

const toJsonSchema = (schema: z.ZodType) => {
  const { $schema: _omit, ...json } = z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'any',
    override: (ctx) => {
      if (ctx.zodSchema._zod.def.type === 'date') {
        ctx.jsonSchema.type = 'string';
        ctx.jsonSchema.format = 'date-time';
      }
    },
  });
  return json;
};

const envelopeError = (description: string) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } },
});

const openApiPath = (path: string) => path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');

export function buildOpenApi(routes: RouteLike[]) {
  const paths: Record<string, Record<string, unknown>> = {};
  const seen = new Set<string>();

  for (const r of routes) {
    const method = r.method.toUpperCase();
    if (method === 'ALL' || r.path.endsWith('*') || r.path.startsWith('/api-docs')) continue;
    const key = `${method} ${r.path}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const op = OPS[key];
    const isApi = r.path.startsWith('/api/');
    const isPublic = op?.public ?? !isApi;
    const params = [...r.path.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => ({
      name: m[1]!,
      in: 'path',
      required: true,
      schema: { type: 'string' },
    }));
    if (op?.query) {
      const q = toJsonSchema(op.query) as { properties?: Record<string, object> };
      for (const [name, schema] of Object.entries(q.properties ?? {})) {
        params.push({ name, in: 'query', required: false, schema } as never);
      }
    }

    const successResponse =
      op?.produces === 'text/csv'
        ? {
            description: op.returns ?? 'File download',
            content: { 'text/csv': { schema: { type: 'string' } } },
          }
        : {
            description: op?.returns ? `Success. data: ${op.returns}` : 'Success',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/SuccessEnvelope' } },
            },
          };

    (paths[openApiPath(r.path)] ??= {})[method.toLowerCase()] = {
      operationId: `${method.toLowerCase()}${r.path.replace(/[^A-Za-z0-9]+(.)?/g, (_, c?: string) => (c ?? '').toUpperCase())}`,
      summary: op?.summary ?? key,
      tags: [op?.tag ?? 'Other'],
      ...(params.length ? { parameters: params } : {}),
      ...(op?.body
        ? {
            requestBody: {
              required: true,
              content: { 'application/json': { schema: toJsonSchema(op.body) } },
            },
          }
        : {}),
      ...(isPublic ? { security: [] } : {}),
      responses: {
        '200': successResponse,
        '400': envelopeError('Validation error'),
        ...(isPublic ? {} : { '401': envelopeError('Not signed in') }),
        '403': envelopeError('Forbidden'),
        '404': envelopeError('Not found'),
        '429': envelopeError('Rate limited'),
      },
    };
  }

  for (const e of AUTH_ENDPOINTS) {
    (paths[e.path] ??= {})[e.method] = {
      summary: e.summary,
      tags: ['Auth'],
      description: 'Handled by Better Auth. See https://better-auth.com/docs for the full surface.',
      security: [],
      responses: { '200': { description: 'Better Auth response (not the standard envelope)' } },
    };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Bhaga-Banti API',
      version: '1.0.0',
      description: [
        'Splitwise-style expense sharing API running on Cloudflare Workers (Hono, D1).',
        '',
        '**Authentication.** Better Auth cookie session: sign in via `/api/auth/sign-in/email`, then send the session cookie on every `/api/*` request.',
        '',
        '**Envelopes.** Success: `{ "success": true, "data": {...}, "message"?: string }`. Error: `{ "success": false, "error": string, "message": string }`. CSV export answers `text/csv` as an attachment instead of the success envelope.',
        '',
        '**Money.** Amounts are JSON numbers in rupees with at most 2 decimals (e.g. `199.99`), in requests and responses. Never strings, never paise. Percentages and shares are numbers too.',
      ].join('\n'),
    },
    servers: [{ url: '/' }],
    tags: ['System', 'Auth', 'Groups', 'Expenses', 'Balances', 'Settlements', 'Invites'].map(
      (name) => ({ name }),
    ),
    security: [{ cookieAuth: [] }],
    paths,
    components: {
      securitySchemes: {
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'better-auth.session_token',
          description: 'Better Auth session cookie (set by sign-in).',
        },
      },
      schemas: {
        SuccessEnvelope: {
          type: 'object',
          required: ['success', 'data'],
          properties: {
            success: { type: 'boolean', const: true },
            data: {},
            message: { type: 'string' },
          },
        },
        ErrorEnvelope: {
          type: 'object',
          required: ['success', 'error', 'message'],
          properties: {
            success: { type: 'boolean', const: false },
            error: { type: 'string' },
            message: { type: 'string' },
          },
        },
      },
    },
  };
}
