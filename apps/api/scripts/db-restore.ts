/**
 * Phase 6d – restores a backup file into a NEW database. Never overwrites: a name that exists is
 * refused. To make the app use the restored database, change DATABASE_URL (a deliberate step).
 *
 *   npm run db:restore -- <file>                  → a new database "<name>_restored_<date>"
 *   npm run db:restore -- <file> --into <name>    → a new database with this name
 */
import { basename } from 'node:path';
import { loadRootEnv, restoreDatabase, stamp } from './backup-lib.ts';

loadRootEnv();
const file = process.argv[2];
if (!file || file.startsWith('--')) {
  console.error('שימוש: npm run db:restore -- <קובץ גיבוי> [--into <שם מסד חדש>]');
  process.exit(1);
}
const at = process.argv.indexOf('--into');
const source = basename(file).replace(/-\d{4}-\d{2}-\d{2}-\d{4}\.dump$/, '').replace(/[^a-z0-9_]/g, '_') || 'galgalook';
const target = at > 0 ? process.argv[at + 1]! : `${source}_restored_${stamp().replace(/-/g, '_')}`;
try {
  await restoreDatabase(file, target);
  console.log(`✔ הגיבוי שוחזר למסד נתונים חדש: ${target}`);
  console.log('  כדי שהאפליקציה תעבוד מולו, יש לשנות את שם המסד ב-DATABASE_URL שבקובץ .env ולהפעיל מחדש.');
} catch (error) {
  console.error(`✖ השחזור נכשל: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
