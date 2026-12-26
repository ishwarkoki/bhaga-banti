# Bhaga-Banti

Bhaga-Banti (Odia: "sharing-dividing") is a Splitwise-style app for splitting shared expenses in rupees and settling up over UPI. It supports groups, equal/exact/percentage/share splits, simplified debts, settlements, email invites, CSV exports, group archiving, an activity feed, and an English + Odia interface.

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

The Activity feed (`/activity`) shows a shared timeline of expenses and settlements across your groups, grouped by day and paginated.

## Deploy

Deploys are Cloudflare Workers via GitHub Actions (`.github/workflows/cd.yml`) on push to `main`, in this order:

1. D1 migrations: `wrangler d1 migrations apply DB --remote`
2. API Worker: `wrangler deploy` (`apps/api`)
3. Web Worker: build, then `wrangler deploy` (`apps/web`)

Pull requests get a preview upload of both Workers (`wrangler versions upload`) with the preview URLs in a comment. Previews share the production D1 database, so they are skipped for forks and do not run migrations.

Required GitHub repository secrets:

- `CLOUDFLARE_API_TOKEN`: token with Workers Scripts:Edit and D1:Edit
- `CLOUDFLARE_ACCOUNT_ID`

### Deployment configuration

- D1 database: `bhaga-banti` (id `f2ffdd33-c316-4be1-aea2-95fd45eb9439`, configured in `apps/api/wrangler.jsonc`).
- API Worker custom domain: `bhagabanti-api.ishwarkokkili.com`.
- Web Worker custom domain: `bhagabanti.ishwarkokkili.com`. The web Worker proxies `/api/*` to the API over the `API` service binding, so `BETTER_AUTH_URL` and `FRONTEND_URL` both point at the web origin.
- Set `BETTER_AUTH_SECRET` (required) and the optional `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `EMAIL_FROM`, and `RESEND_API_KEY` secrets on the API Worker (`wrangler secret put` from `apps/api`).
  - Email goes out through **Cloudflare Email Service** (the `send_email` binding `EMAIL` in `apps/api/wrangler.jsonc`; no API key). Onboard your sending domain in the dashboard (Email Service → Email Sending; it adds SPF/DKIM/DMARC records) and use an address on it as `EMAIL_FROM`. Sending to arbitrary recipients (invites, notifications) needs the **Workers Paid** plan; on Free, only verified addresses in your account receive mail. If a Cloudflare send fails and `RESEND_API_KEY` is set, Resend is used instead; with neither, emails are only logged.
- Keep the rate-limit `namespace_id`s in `apps/api/wrangler.jsonc` unique within your Cloudflare account.
- Deploy the API Worker before the web Worker: the web Worker's `API` service binding targets `bhaga-banti-api`, which must exist.
- Google sign-in: add `https://bhagabanti.ishwarkokkili.com/api/auth/callback/google` as an authorized redirect URI and set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` on the API Worker. The web build sets `VITE_GOOGLE_AUTH=true` to show the button; set the same variable (`VITE_GOOGLE_AUTH=true`) locally to show it under `pnpm dev:web`. The privacy policy and terms of service are served as static pages at `/privacy.html` and `/terms.html` (used in the Google OAuth consent screen).

## License

ISC
