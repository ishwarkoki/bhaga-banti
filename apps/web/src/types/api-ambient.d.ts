/**
 * Ambient names used by the API Worker source. The web app imports `AppType` from
 * `@bhaga/api` (type-only), which pulls those files into this browser program; workerd
 * types cannot be loaded here (they clash with the DOM lib), so the few globals the API
 * mentions are declared opaquely. Nothing here is used at runtime.
 */
declare module 'node:async_hooks' {
  export class AsyncLocalStorage<T> {
    run<R>(store: T, fn: () => R): R;
    getStore(): T | undefined;
  }
}

interface D1Database {
  prepare(query: string): unknown;
  batch(statements: unknown[]): Promise<unknown[]>;
  exec(query: string): Promise<unknown>;
  dump?(): Promise<ArrayBuffer>;
}

interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface SendEmail {
  send(message: unknown): Promise<{ messageId: string }>;
}
