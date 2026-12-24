/**
 * Web Worker entry. Static assets (dist/) are served by the platform; this code runs
 * only for /api/* (see run_worker_first in wrangler.jsonc) and forwards those requests,
 * unchanged, to the API Worker over the `API` service binding.
 */
interface Env {
  API: Fetcher;
  ASSETS: Fetcher;
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return env.API.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
