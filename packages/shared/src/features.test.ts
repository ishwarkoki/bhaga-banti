import { describe, expect, it } from 'vitest';
import { FEATURE_IDS, FEATURES, featuresByStatus, isAvailable } from './features';

describe('feature registry', () => {
  it('has exactly one entry per id', () => {
    expect(FEATURES.map((f) => f.id).sort()).toEqual([...FEATURE_IDS].sort());
  });

  it('lists API routes for live and beta features only', () => {
    for (const feature of FEATURES) {
      if (feature.status === 'planned') expect(feature.apiRoutes).toEqual([]);
      else expect(feature.apiRoutes.length).toBeGreaterThan(0);
      for (const route of feature.apiRoutes) {
        expect(route).toMatch(/^(GET|POST|PUT|PATCH|DELETE) \/api\//);
      }
    }
  });

  it('treats planned features as unavailable', () => {
    expect(isAvailable('groups')).toBe(true);
    expect(isAvailable('activity-feed')).toBe(true);
    expect(isAvailable('expense-comments')).toBe(false);
    const groups = featuresByStatus();
    expect(groups.live.length + groups.beta.length + groups.planned.length).toBe(FEATURES.length);
  });
});
