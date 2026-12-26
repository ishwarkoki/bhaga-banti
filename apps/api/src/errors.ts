import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import type { AppEnv } from './env.js';

/** Application error carrying an HTTP status and a client-facing message. */
export class AppError extends Error {
  statusCode: number;
  isOperational: boolean;

  constructor(message: string, statusCode: number, isOperational = true) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.isOperational = isOperational;
  }
}

/** Produces the existing envelope: `{ success: false, error, message }`. */
export function onError(err: Error, c: Context<AppEnv>) {
  let statusCode = 500;
  let error = 'Internal Server Error';
  let message = 'Something went wrong / କିଛି ଭୁଲ ହୋଇଗଲା';

  if (err instanceof ZodError) {
    statusCode = 400;
    error = 'Validation Error';
    message = err.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join(', ');
  } else if (err instanceof AppError) {
    statusCode = err.statusCode;
    error = err.message;
    message = err.message;
  } else if (err instanceof HTTPException) {
    statusCode = err.status;
    error = err.message || 'Error';
    message = err.message || 'Error';
  } else if (err.message) {
    error = err.message;
    message = err.message;
  }

  console.error(
    JSON.stringify({
      level: 'error',
      msg: 'Request failed',
      method: c.req.method,
      path: c.req.path,
      statusCode,
      error,
      stack: statusCode >= 500 ? err.stack : undefined,
    }),
  );

  return c.json(
    {
      success: false as const,
      error,
      message,
      ...(c.env.ENVIRONMENT === 'development' && { stack: err.stack }),
    },
    statusCode as ContentfulStatusCode,
  );
}

export function notFound(c: Context<AppEnv>) {
  return c.json(
    {
      success: false as const,
      error: 'Not Found',
      message: `Route ${c.req.method} ${c.req.path} not found / ରୁଟ୍ ମିଳୁନାହିଁ`,
    },
    404,
  );
}
