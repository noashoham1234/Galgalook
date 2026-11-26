/**
 * npm run db:seed
 *
 * - Always: adds the real starting catalogs that are missing (departments,
 *   storage rooms, models, seat sizes). Never changes or deletes existing rows.
 * - Development only: adds the fictional demo dataset when there are no chairs yet.
 *   Refused when NODE_ENV=production, or with --catalogs-only.
 */
import { loadConfig } from '../src/config/env.ts';
import { createPrismaClient } from '../src/prisma/create-client.ts';
import { fillDemoEnglishNames, seedCatalogs, seedDemoData } from '../src/seed/seed.ts';

const config = loadConfig();
const isProduction = process.env.NODE_ENV === 'production';
const catalogsOnly = process.argv.includes('--catalogs-only') || isProduction;
const prisma = createPrismaClient(config.databaseUrl);

try {
  const added = await seedCatalogs(prisma);
  console.log('✔ קטלוגים: נוספו', added.departments, 'מחלקות,', added.locations, 'מיקומים,', added.models, 'דגמים,', added.seatSizes, 'מידות (מה שכבר קיים לא שונה).');

  if (catalogsOnly) {
    console.log(isProduction ? 'ℹ סביבת ייצור: נתוני הדגמה לא נוספו.' : 'ℹ --catalogs-only: נתוני הדגמה לא נוספו.');
  } else {
    const demo = await seedDemoData(prisma);
    if (demo.skipped) {
      console.log('ℹ נתוני הדגמה לא נוספו, כי כבר יש כיסאות במסד הנתונים. שום נתון לא נמחק.');
      const filled = await fillDemoEnglishNames(prisma);
      if (filled > 0) console.log(`✔ נוסף שם באנגלית ל-${filled} מטופלי הדגמה.`);
    } else {
      console.log(`✔ נתוני הדגמה (בדויים): ${demo.wheelchairs} כיסאות, ${demo.patients} מטופלים, ${demo.assignments} שיוכים, ${demo.events} תנועות.`);
    }
  }
} finally {
  await prisma.$disconnect();
}
