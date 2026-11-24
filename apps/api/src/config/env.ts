import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().startsWith('postgresql://', 'must be a postgresql:// connection string'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /**
   * Network interface to listen on. Default 127.0.0.1: only this computer can
   * reach the API directly; browsers and phones go through the web dev server.
   */
  API_HOST: z.string().min(1).default('127.0.0.1'),
});

export type AppConfig = {
  databaseUrl: string;
  port: number;
  host: string;
};

/** DI token for the validated configuration. */
export const APP_CONFIG = Symbol('APP_CONFIG');

/** Validates environment variables; throws a readable error listing what is wrong. */
export function parseConfig(env: Record<string, string | undefined>): AppConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(
      `Invalid API configuration:\n${problems}\nCreate or complete the root .env file with: npm run setup:env`,
    );
  }
  return { databaseUrl: result.data.DATABASE_URL, port: result.data.API_PORT, host: result.data.API_HOST };
}

/** Loads the repo-root .env (if present) into process.env, then validates it. */
export function loadConfig(): AppConfig {
  const rootEnv = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  return parseConfig(process.env);
}
