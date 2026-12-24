import { beforeAll, describe, expect, it } from 'vitest';
import { createClient, snap, verbs, type Client } from './harness.js';

let api: Client;
let http: ReturnType<typeof verbs>;

beforeAll(async () => {
  api = await createClient();
  http = verbs(api);
});

describe('service endpoints', () => {
  it('GET / returns service info built from BETTER_AUTH_URL', async () => {
    const res = await http.get('/');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      service: 'bhaga-banti',
      docsUrl: 'http://api.test/api-docs',
      healthUrl: 'http://api.test/health',
      authUrl: 'http://api.test/api/auth',
    });
  });

  it('GET /health returns ok with an ISO timestamp', async () => {
    const res = await http.get('/health');
    expect(res.status).toBe(200);
    expect(snap(res)).toMatchSnapshot();
    expect(new Date(res.body.timestamp).toISOString()).toBe(res.body.timestamp);
  });
});

describe('fallbacks', () => {
  it('unknown route -> 404 envelope, bilingual message', async () => {
    const res = await http.get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(snap(res)).toMatchSnapshot();
  });

  it('unknown route is 404 even without auth (no auth wall in front of the fallback)', async () => {
    const res = await http.post('/nothing/here');
    expect(res.status).toBe(404);
    expect(snap(res)).toMatchSnapshot();
  });

  it('wrong method on a known path -> 404, not 405', async () => {
    const res = await http.del('/health');
    expect(res.status).toBe(404);
  });

  // Route-order check: `/api/groups` router has `router.use(requireAuth)`, which runs for any
  // path under /api/groups before later routers (group invites) get a chance, so an anonymous
  // request to an unknown /api/groups/... path is 401, not 404.
  it('unknown path under /api/groups is 401 when anonymous (router-level auth)', async () => {
    const res = await http.get('/api/groups/a/b/c/d');
    expect(res.status).toBe(401);
  });

  it('error envelope for auth failures', async () => {
    const res = await http.get('/api/balances');
    expect(res.status).toBe(401);
    expect(snap(res)).toMatchSnapshot();
  });
});
