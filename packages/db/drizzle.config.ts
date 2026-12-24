import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

// DATABASE_URL lives in the API's .env; fall back to a local .env if present.
config({ path: '../../apps/api/.env' });
config();

export default defineConfig({
  out: './drizzle',
  schema: './src/schema/index.ts',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
