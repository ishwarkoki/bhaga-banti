import { Hono } from 'hono';
import { groupIdParamSchema } from '@bhaga/shared/validators';
import type { AppEnv } from '../env.js';
import { requireAuth } from '../middleware.js';
import { ExportService } from '../services/export.service.js';
import { validate } from '../validation.js';

/**
 * Mounted at `/api/groups`: `GET /:groupId/export` downloads every expense in the group
 * as a CSV attachment. This is a file download, not the JSON success envelope; errors
 * still use the standard JSON error envelope.
 */
export const groupExportRoutes = new Hono<AppEnv>().get(
  '/:groupId/export',
  requireAuth,
  validate('param', groupIdParamSchema),
  async (c) => {
    const { filename, csv } = await ExportService.exportGroupExpenses(
      c.req.valid('param').groupId,
      c.var.user.id,
    );
    return c.body(csv, 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    });
  },
);
