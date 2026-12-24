import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { hc, type InferRequestType } from 'hono/client';
import { describe, expect, expectTypeOf, it } from 'vitest';
import app, { type AppType } from '../../src/worker/index.js';

// The web app consumes `AppType` through `hc`; this guards that domain routes stay inferable.
const client = hc<AppType>(env.BETTER_AUTH_URL, {
  fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
    const ctx = createExecutionContext();
    const response = await app.fetch(new Request(input, init), env, ctx);
    await waitOnExecutionContext(ctx);
    return response;
  },
});

describe('worker: hc client typing', () => {
  it('exposes /api/groups with zod-derived input types', async () => {
    expectTypeOf<InferRequestType<typeof client.api.groups.$post>['json']>().toEqualTypeOf<{
      name: string;
      description?: string | undefined;
    }>();
    expectTypeOf<
      InferRequestType<(typeof client.api.groups)[':id']['members']['$post']>['json']
    >().toEqualTypeOf<{ userId: string }>();

    const res = await client.api.groups.$get({ query: {} });
    expect(res.status).toBe(401);
  });
});
