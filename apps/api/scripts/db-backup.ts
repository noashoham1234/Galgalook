/**
 * Phase 6d – backs up the database to a file in `backups/` (never committed to Git).
 *
 *   npm run db:backup                 the app's database (DATABASE_URL)
 *   npm run db:backup -- --db <name>  another database
 */
import { backupDatabase, dbNameOf, loadRootEnv } from './backup-lib.ts';

loadRootEnv();
const at = process.argv.indexOf('--db');
const database = at > 0 ? process.argv[at + 1]! : dbNameOf(process.env.DATABASE_URL ?? '');
try {
  const { file, bytes } = await backupDatabase(database);
  console.log(`✔ הגיבוי נשמר: ${file} (${(bytes / 1024).toFixed(0)} KB)`);
  console.log('  יש להעתיק אותו גם למקום אחר, מוצפן (לא רק למחשב הזה).');
} catch (error) {
  console.error(`✖ הגיבוי נכשל: ${error instanceof Error ? error.message : String(error)}`);
  console.error('  ודאו ש-Docker Desktop פועל ושמסד הנתונים למעלה (npm run db:up).');
  process.exit(1);
}
