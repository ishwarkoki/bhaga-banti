import { zValidator } from '@hono/zod-validator';
import type { ValidationTargets } from 'hono';
import type { ZodType } from 'zod';

const JSON_TYPE = /^application\/([\w.-]+\+)?json$/i;

/**
 * `zValidator` that throws the ZodError instead of answering itself, so `onError`
 * renders the standard `{ success: false, error: 'Validation Error', message }`
 * envelope (same text as Express). For `json`, a request without a JSON body is
 * validated as `undefined` (like Express's `req.body`), not Hono's default `{}`.
 * Types flow into `AppType`, so the web app's `hc` client sees the input shape.
 */
export function validate<Target extends keyof ValidationTargets, Schema extends ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result, c) => {
    if (target === 'json') {
      const type = (c.req.header('content-type') ?? '').split(';')[0].trim();
      if (!JSON_TYPE.test(type)) schema.parse(undefined);
    }
    if (!result.success) throw result.error;
  });
}
