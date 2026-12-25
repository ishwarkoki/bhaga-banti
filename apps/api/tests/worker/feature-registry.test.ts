import { FEATURES } from '@bhaga/shared/features';
import { describe, expect, it } from 'vitest';
import app from '../../src/worker/index.js';

/**
 * Drift check: the feature registry (packages/shared/src/features.ts) and the Hono app must
 * agree. Every `live`/`beta` feature's apiRoutes exist in the app, and every concrete Hono
 * route belongs to some feature.
 */

/**
 * Features whose domain is still served only by Express and not yet ported to Hono. Their
 * routes are skipped in the registry -> app direction. Delete an entry when its domain lands;
 * once empty, delete the set.
 */
const pendingPort = new Set<string>(['balances', 'simplified-debts']);

/** Hono routes that are intentionally outside the registry. */
const unregistered = new Set<string>([
  'GET /health',
  // Express-parity duplicate of POST/GET /api/groups/:groupId/invites (see routes/invites.ts).
  'POST /api/invites/groups/:p/invites',
  'GET /api/invites/groups/:p/invites',
]);

const norm = (key: string) => key.replace(/:[A-Za-z0-9_]+/g, ':p');

const honoRoutes = [...new Set(app.routes.map((r) => `${r.method} ${r.path}`))];
const concrete = honoRoutes.filter((r) => !r.startsWith('ALL ') && !r.endsWith('/*')).map(norm);
// Mounted handlers such as `/api/auth/*` (Better Auth) cover registry routes under that prefix.
const wildcards = honoRoutes
  .filter((r) => !r.startsWith('ALL ') && r.endsWith('/*'))
  .map((r) => ({ method: r.split(' ')[0], prefix: r.split(' ')[1]!.slice(0, -1) }));

const covered = (key: string) => {
  const [method, path] = key.split(' ') as [string, string];
  return (
    concrete.includes(key) ||
    wildcards.some((w) => w.method === method && path.startsWith(w.prefix))
  );
};

describe('feature registry vs Hono routes', () => {
  it('every live or beta feature route exists in the app', () => {
    const missing = FEATURES.filter((f) => f.status !== 'planned' && !pendingPort.has(f.id))
      .flatMap((f) => f.apiRoutes.map((r) => ({ id: f.id, route: norm(r) })))
      .filter(({ route }) => !covered(route))
      .map(({ id, route }) => `${id}: ${route}`);
    expect(missing).toEqual([]);
  });

  it('planned features declare no routes', () => {
    const offenders = FEATURES.filter((f) => f.status === 'planned' && f.apiRoutes.length > 0);
    expect(offenders.map((f) => f.id)).toEqual([]);
  });

  it('every Hono route is registered by a feature', () => {
    const registered = new Set(FEATURES.flatMap((f) => f.apiRoutes.map(norm)));
    const unknown = concrete.filter((r) => !registered.has(r) && !unregistered.has(r));
    expect(unknown).toEqual([]);
  });
});
