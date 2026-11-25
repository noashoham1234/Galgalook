/**
 * Prepares the TEST database for the browser tests (npm run test:e2e):
 * empties it, adds the catalogs and the demo data, and creates the test users.
 * Refuses any database whose name does not end with "_test".
 *
 * Env: DATABASE_URL (the test DB), E2E_PASSWORD (password of the test users).
 */
import { hashPassword } from '../src/auth/password.ts';
import { createPrismaClient } from '../src/prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../src/seed/seed.ts';
import { assertTestDatabase, clearTestDatabase } from '../test/db.ts';

const url = process.env.DATABASE_URL;
const password = process.env.E2E_PASSWORD;
if (!url || !password) throw new Error('DATABASE_URL and E2E_PASSWORD are required');
assertTestDatabase(url);

const prisma = createPrismaClient(url);
try {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  // The same fictional chairs and patients as the demo screens (42 chairs).
  await seedDemoData(prisma);
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({
    data: [
      { username: 'e2e.admin', fullName: 'מנהלת בדיקות', role: 'physio_manager', passwordHash },
      { username: 'e2e.physio', fullName: 'פיזיותרפיסט בדיקות', role: 'physiotherapist', passwordHash },
      { username: 'e2e.board', fullName: 'הנהלת בדיקות', role: 'management', passwordHash },
      // One per browser project: logs out of all devices (tests run in parallel).
      { username: 'e2e.all.desktop', fullName: 'יציאה כללית מחשב', role: 'physiotherapist', passwordHash },
      { username: 'e2e.all.phone', fullName: 'יציאה כללית טלפון', role: 'physiotherapist', passwordHash },
      // One user with a temporary password per browser project (tests run in parallel).
      { username: 'e2e.temp.desktop', fullName: 'משתמש זמני מחשב', role: 'physiotherapist', passwordHash, mustChangePassword: true },
      { username: 'e2e.temp.phone', fullName: 'משתמש זמני טלפון', role: 'physiotherapist', passwordHash, mustChangePassword: true },
    ],
  });
  console.log('E2E test database ready');
} finally {
  await prisma.$disconnect();
}
