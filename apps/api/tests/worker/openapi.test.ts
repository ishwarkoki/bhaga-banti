import { describe, expect, it } from 'vitest';
import { app } from '../../src/index.js';

const res = await app.request('/api-docs/openapi.json', {}, {
  FRONTEND_URL: 'http://localhost',
} as never);
const spec = (await res.json()) as {
  openapi: string;
  info: { title: string };
  paths: Record<string, Record<string, { responses: object }>>;
  components: { schemas: Record<string, unknown> };
};

describe('openapi.json', () => {
  it('is a valid-looking OpenAPI 3.1 document', () => {
    expect(res.status).toBe(200);
    expect(spec.openapi).toMatch(/^3\.1/);
    expect(spec.info.title).toBeTruthy();
    expect(spec.components.schemas.SuccessEnvelope).toBeDefined();
    expect(spec.components.schemas.ErrorEnvelope).toBeDefined();
    for (const item of Object.values(spec.paths)) {
      for (const op of Object.values(item)) expect(op.responses).toBeDefined();
    }
  });

  it('lists every registered Hono route', () => {
    const registered = [...new Set(app.routes.map((r) => `${r.method} ${r.path}`))].filter(
      (r) => !r.startsWith('ALL ') && !r.endsWith('*') && !r.includes(' /api-docs'),
    );
    const documented = (key: string) => {
      const [method, path] = key.split(' ') as [string, string];
      return spec.paths[path.replace(/:([A-Za-z0-9_]+)/g, '{$1}')]?.[method.toLowerCase()];
    };
    expect(registered.filter((r) => !documented(r))).toEqual([]);
    expect(registered.length).toBeGreaterThan(20);
  });

  it('documents request bodies from the Zod schemas', () => {
    const body = spec.paths['/api/expenses']!.post as unknown as {
      requestBody: { content: { 'application/json': { schema: { properties: object } } } };
    };
    expect(body.requestBody.content['application/json'].schema.properties).toHaveProperty('amount');
  });

  it('documents the CSV export response as text/csv', () => {
    const op = spec.paths['/api/groups/{groupId}/export']!.get as unknown as {
      responses: { 200: { content: Record<string, unknown> } };
    };
    expect(op.responses['200'].content).toHaveProperty('text/csv');
    expect(op.responses['200'].content).not.toHaveProperty('application/json');
  });

  it('serves the Scalar UI', async () => {
    const ui = await app.request('/api-docs', {}, { FRONTEND_URL: 'http://localhost' } as never);
    expect(ui.status).toBe(200);
    expect(await ui.text()).toContain('openapi.json');
  });
});
