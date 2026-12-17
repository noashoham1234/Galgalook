/**
 * Prepares the TEST database for the browser tests (npm run test:e2e):
 * empties it, adds the catalogs and the demo data, and creates the test users.
 * Refuses any database whose name does not end with "_test".
 *
 * Env: DATABASE_URL (the test DB), E2E_PASSWORD (password of the test users),
 * E2E_QR_TOKEN (optional fixed QR token for chair WC-3).
 */
import { normalizeLoginName } from '@galgalook/shared';
import { hashPassword } from '../src/auth/password.ts';
import { createPrismaClient } from '../src/prisma/create-client.ts';
import { seedCatalogs, seedDemoData } from '../src/seed/seed.ts';
import { assertTestDatabase, clearTestDatabase } from '../test/db.ts';

const url = process.env.DATABASE_URL;
const password = process.env.E2E_PASSWORD;
/** Fixed QR token for one chair, shown by the fake camera in the scan test. */
const qrToken = process.env.E2E_QR_TOKEN;
if (!url || !password) throw new Error('DATABASE_URL and E2E_PASSWORD are required');
assertTestDatabase(url);

const prisma = createPrismaClient(url);
try {
  await clearTestDatabase(prisma, url);
  await seedCatalogs(prisma);
  // The same fictional chairs and patients as the demo screens (42 chairs).
  await seedDemoData(prisma);
  if (qrToken) await prisma.wheelchair.update({ where: { assetNumber: 3 }, data: { qrToken } });
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({
    data: [
      { loginName: normalizeLoginName('מנהלת בדיקות'), fullName: 'מנהלת בדיקות', role: 'physio_manager', passwordHash },
      { loginName: normalizeLoginName('פיזיותרפיסט בדיקות'), fullName: 'פיזיותרפיסט בדיקות', role: 'physiotherapist', passwordHash },
      { loginName: normalizeLoginName('הנהלת בדיקות'), fullName: 'הנהלת בדיקות', role: 'management', passwordHash },
      { loginName: normalizeLoginName('הנהלה בכירה בדיקות'), fullName: 'הנהלה בכירה בדיקות', role: 'senior_management', passwordHash },
      // One per browser project: logs out of all devices (tests run in parallel).
      { loginName: normalizeLoginName('יציאה כללית מחשב'), fullName: 'יציאה כללית מחשב', role: 'physiotherapist', passwordHash },
      { loginName: normalizeLoginName('יציאה כללית טלפון'), fullName: 'יציאה כללית טלפון', role: 'physiotherapist', passwordHash },
      // "שכחתי סיסמה" – one per browser project (one request per name per 10 minutes).
      { loginName: normalizeLoginName('שכחה מחשב'), fullName: 'שכחה מחשב', role: 'physiotherapist', passwordHash, mobilePhone: '+972501234567' },
      { loginName: normalizeLoginName('שכחה טלפון'), fullName: 'שכחה טלפון', role: 'physiotherapist', passwordHash, mobilePhone: '+972501234567' },
      // Stars ("המחלקות שלי") – one per browser project, so other tests never see a filtered list.
      { loginName: normalizeLoginName('כוכבים מחשב'), fullName: 'כוכבים מחשב', role: 'physiotherapist', passwordHash },
      { loginName: normalizeLoginName('כוכבים טלפון'), fullName: 'כוכבים טלפון', role: 'physiotherapist', passwordHash },
      // One user with a temporary password per browser project (tests run in parallel).
      { loginName: normalizeLoginName('משתמש זמני מחשב'), fullName: 'משתמש זמני מחשב', role: 'physiotherapist', passwordHash, mustChangePassword: true },
      { loginName: normalizeLoginName('משתמש זמני טלפון'), fullName: 'משתמש זמני טלפון', role: 'physiotherapist', passwordHash, mustChangePassword: true },
    ],
  });
  console.log('E2E test database ready');
} finally {
  await prisma.$disconnect();
}
