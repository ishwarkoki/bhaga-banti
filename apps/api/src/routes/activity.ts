import { Hono } from 'hono';
import { paginationSchema } from '@bhaga/shared/validators';
import type { AppEnv } from '../env.js';
import { requireAuth } from '../middleware.js';
import { ActivityService } from '../services/activity.service.js';
import { validate } from '../validation.js';

/** /api/activity: expenses and settlements across the signed-in user's groups. */
export const activityRoutes = new Hono<AppEnv>()
  .use('*', requireAuth)
  .get('/', validate('query', paginationSchema), async (c) => {
    const { page, limit } = c.req.valid('query');
    return c.json(await ActivityService.getUserActivity(c.var.user.id, page, limit));
  });
