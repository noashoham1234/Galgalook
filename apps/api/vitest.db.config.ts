import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Tests against the real PostgreSQL test database (galgalook_test).
// Requires Docker Desktop + "npm run db:up". Files run one at a time
// because they share one database.
export default defineConfig({
  plugins: [
    swc.vite({
      jsc: {
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
        target: 'es2023',
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.db.test.ts', 'test/**/*.db.test.ts'],
    globalSetup: ['./test/db-global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
