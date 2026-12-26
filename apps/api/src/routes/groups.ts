import { Hono } from 'hono';
import {
  addMemberByIdSchema,
  createGroupSchema,
  groupListQuerySchema,
  groupMemberParamSchema,
  idParamSchema,
  updateGroupSchema,
} from '@bhaga/shared/validators';
import { sendEmail } from '../email.js';
import { emailTemplates } from '../email-templates.js';
import type { AppEnv } from '../env.js';
import { requireAuth } from '../middleware.js';
import { GroupService } from '../services/group.service.js';
import { validate } from '../validation.js';

/**
 * /api/groups. Auth runs for every path under the prefix, then params, then body/query
 * are validated, in that order.
 */
export const groupRoutes = new Hono<AppEnv>()
  .use('*', requireAuth)
  .post('/', validate('json', createGroupSchema), async (c) => {
    const result = await GroupService.createGroup(c.var.user.id, c.req.valid('json'));
    return c.json(result, 201);
  })
  .get('/', validate('query', groupListQuerySchema), async (c) => {
    const { page, limit, archived } = c.req.valid('query');
    return c.json(
      await GroupService.getUserGroups(c.var.user.id, page, limit, archived === 'true'),
    );
  })
  .get('/:id', validate('param', idParamSchema), async (c) => {
    return c.json(await GroupService.getGroupById(c.req.valid('param').id, c.var.user.id));
  })
  .put('/:id', validate('param', idParamSchema), validate('json', updateGroupSchema), async (c) => {
    const result = await GroupService.updateGroup(
      c.req.valid('param').id,
      c.var.user.id,
      c.req.valid('json'),
    );
    return c.json(result);
  })
  .delete('/:id', validate('param', idParamSchema), async (c) => {
    return c.json(await GroupService.deleteGroup(c.req.valid('param').id, c.var.user.id));
  })
  .post('/:id/archive', validate('param', idParamSchema), async (c) => {
    return c.json(
      await GroupService.setGroupArchived(c.req.valid('param').id, c.var.user.id, true),
    );
  })
  .delete('/:id/archive', validate('param', idParamSchema), async (c) => {
    return c.json(
      await GroupService.setGroupArchived(c.req.valid('param').id, c.var.user.id, false),
    );
  })
  .get('/:id/members', validate('param', idParamSchema), async (c) => {
    const { id } = c.req.valid('param');
    // This endpoint answers its 403 with a plain 'Access denied' message.
    await GroupService.assertAccess(id, c.var.user.id, { message: 'Access denied' });
    return c.json({ success: true as const, data: await GroupService.getGroupMembers(id) });
  })
  .post(
    '/:id/members',
    validate('param', idParamSchema),
    validate('json', addMemberByIdSchema),
    async (c) => {
      const { result, group, user } = await GroupService.addMember(
        c.req.valid('param').id,
        c.var.user.id,
        c.req.valid('json').userId,
      );
      // Best-effort and non-blocking: the response does not wait for the email.
      c.executionCtx.waitUntil(
        sendEmail(c.env, emailTemplates.addedToGroup(user.email, group.name, c.var.user.name)),
      );
      return c.json(result, 201);
    },
  )
  .delete('/:id/members/:userId', validate('param', groupMemberParamSchema), async (c) => {
    const { id, userId } = c.req.valid('param');
    return c.json(await GroupService.removeMember(id, c.var.user.id, userId));
  });
