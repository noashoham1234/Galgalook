import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'prisma/config';

// Settings live in the repo-root .env (created by "npm run setup:env").
const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Not every command needs a database (e.g. "prisma generate" during npm install),
  // so a missing URL is allowed here; commands that connect will report it.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
