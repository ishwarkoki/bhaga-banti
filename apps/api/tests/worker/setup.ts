import { env } from 'cloudflare:workers';
import { applyD1Migrations } from 'cloudflare:test';

// Idempotent: applyD1Migrations records applied names in d1_migrations.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
