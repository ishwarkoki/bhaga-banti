# Bhaga-Banti

Bhaga-Banti (Odia: "sharing-dividing") is a Splitwise-style app for splitting shared expenses in rupees and settling up over UPI. It supports groups, equal/exact/percentage/share splits, simplified debts, settlements, email invites, and an English + Odia interface.

It runs entirely on Cloudflare: a Hono API Worker with D1 and Better Auth, and a Vite + React PWA served by a second Worker that forwards `/api/*` to the API over a service binding.

## Repository layout

- `apps/api`: Hono API Worker (D1, Drizzle, Better Auth)
- `apps/web`: React SPA + web Worker
- `packages/db`: Drizzle D1 schema
- `packages/shared`: Zod validators, money helpers, calculations, feature registry
- `packages/config`: shared tsconfig and ESLint config

See [AGENTS.md](./AGENTS.md) for conventions and how to add a feature end to end.

## Quick start

Requires Node >= 22 and pnpm 12.28.0.

```bash
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # then edit BETTER_AUTH_SECRET
pnpm --filter @bhaga/api db:migrate:local
pnpm dev        # API Worker on http://localhost:8787
pnpm dev:web    # web app on http://localhost:5173 (second terminal)
```

Open http://localhost:5173. Vite proxies `/api` to the API Worker so cookies are first-party.

Useful commands:

- `pnpm check`: typecheck, lint, format check, tests, build
- `pnpm test`, `pnpm lint`, `pnpm typecheck`
- `pnpm e2e`: Playwright (build the web app first: `pnpm --filter @bhaga/web build`)

## API docs

Interactive OpenAPI docs (Scalar) are served by the API Worker at `/api-docs` (http://localhost:8787/api-docs locally), with the raw spec at `/api-docs/openapi.json`. Health check: `/health`.

## Features

What is live and what is planned is tracked in the in-app Roadmap (`/roadmap`), rendered from `packages/shared/src/features.ts`.

## Deploy

Deploys are Cloudflare Workers via GitHub Actions (`.github/workflows/cd.yml`) on push to `main`, in this order:

1. D1 migrations: `wrangler d1 migrations apply DB --remote`
2. API Worker: `wrangler deploy` (`apps/api`)
3. Web Worker: build, then `wrangler deploy` (`apps/web`)

Pull requests get a preview upload of both Workers (`wrangler versions upload`) with the preview URLs in a comment. Previews share the production D1 database, so they are skipped for forks and do not run migrations.

Required GitHub repository secrets:

- `CLOUDFLARE_API_TOKEN`: token with Workers Scripts:Edit and D1:Edit
- `CLOUDFLARE_ACCOUNT_ID`

### Before first deploy

1. Create the database and put its id in `apps/api/wrangler.jsonc` (the committed `database_id` is a placeholder of zeros):
   ```bash
   pnpm --filter @bhaga/api exec wrangler d1 create bhaga-banti
   ```
2. Set the secrets on the API Worker (run from `apps/api`, or use `pnpm --filter @bhaga/api exec`):
   ```bash
   wrangler secret put BETTER_AUTH_SECRET     # random, 32+ characters
   wrangler secret put GOOGLE_CLIENT_ID       # optional, with the secret below
   wrangler secret put GOOGLE_CLIENT_SECRET
   wrangler secret put EMAIL_FROM             # e.g. "Bhaga-Banti <noreply@yourdomain>"; needed to send email
   wrangler secret put RESEND_API_KEY         # optional fallback sender
   ```
   Email goes out through **Cloudflare Email Service** (the `send_email` binding `EMAIL` in
   `apps/api/wrangler.jsonc`; no API key). Onboard your sending domain in the dashboard
   (Email Service -> Email Sending; it adds SPF/DKIM/DMARC records) and use an address on it as
   `EMAIL_FROM`. Sending to arbitrary recipients (invites, notifications) needs the **Workers Paid**
   plan; on Free, only verified addresses in your account receive mail. If a Cloudflare send fails
   and `RESEND_API_KEY` is set, Resend is used instead; with neither, emails are only logged.
3. Make the rate-limit `namespace_id`s in `apps/api/wrangler.jsonc` unique within your Cloudflare account.
4. Set `BETTER_AUTH_URL` and `FRONTEND_URL` in `apps/api/wrangler.jsonc` `vars` to your deployed web origin (the committed values are localhost). Use `env` blocks if you keep separate staging and production.
5. Deploy the API Worker before the web Worker: the web Worker's `API` service binding targets `bhaga-banti-api`, which must exist.
6. Google sign-in: add `<web origin>/api/auth/callback/google` as an authorized redirect URI.

## License

ISC
