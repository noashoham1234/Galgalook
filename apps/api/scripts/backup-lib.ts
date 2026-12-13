/**
 * Phase 6d – database backup and restore (decorator-free; used by db-backup.ts, db-restore.ts and
 * the tests). PostgreSQL's own tools run INSIDE the database container (`docker compose exec db`),
 * so nothing has to be installed on the computer.
 *
 * - Backup: `pg_dump -Fc` (compressed, complete: tables, data, constraints) → a file in `backups/`.
 * - Restore: ALWAYS into a NEW database (refused when the name exists) – a restore never overwrites
 *   data. Switching the app to the restored database is a deliberate step (DATABASE_URL).
 */
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
export const BACKUP_DIR = join(ROOT, 'backups');

/** The repo-root .env (database user / name) – loaded once, never printed. */
export function loadRootEnv(): void {
  const file = join(ROOT, '.env');
  if (existsSync(file) && !process.env.POSTGRES_USER) process.loadEnvFile(file);
}

export function dbUser(): string {
  const user = process.env.POSTGRES_USER;
  if (!user) throw new Error('POSTGRES_USER חסר ב-.env (npm run setup:env).');
  return user;
}

/** Database names we create or read: letters, digits and _ only (they go into commands). */
export function checkDbName(name: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(name)) throw new Error(`שם מסד נתונים לא תקין: ${name}`);
  return name;
}

/** The database of a postgresql:// address (DATABASE_URL). */
export function dbNameOf(url: string): string {
  return checkDbName(decodeURIComponent(new URL(url).pathname.replace(/^\//, '')));
}

/** "2026-12-13-0930" in Israel time – part of the file name. */
export function stamp(date = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}-${p.hour}${p.minute}`;
}

function exec(args: string[], input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', ['compose', 'exec', '-T', 'db', ...args], { cwd: ROOT, stdio: [input ? 'pipe' : 'ignore', output ? 'pipe' : 'ignore', 'pipe'] });
    let errors = '';
    child.stderr?.on('data', (d: Buffer) => (errors += d.toString()));
    if (input && child.stdin) input.pipe(child.stdin);
    if (output && child.stdout) child.stdout.pipe(output);
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${args[0]} נכשל (${code}): ${errors.trim().split('\n')[0] ?? ''}`))));
  });
}

/** Does a database with this name exist? */
export function databaseExists(name: string): boolean {
  const res = spawnSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', dbUser(), '-d', 'postgres', '-tAc', `SELECT 1 FROM pg_database WHERE datname = '${checkDbName(name)}'`], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (res.status !== 0) throw new Error(`לא ניתן לבדוק את מסד הנתונים: ${(res.stderr || '').trim().split('\n')[0]}`);
  return res.stdout.trim() === '1';
}

/** Backs up one database to a file; returns the file and its size. */
export async function backupDatabase(database: string, file?: string): Promise<{ file: string; bytes: number }> {
  const target = file ?? join(BACKUP_DIR, `${checkDbName(database)}-${stamp()}.dump`);
  mkdirSync(join(target, '..'), { recursive: true });
  const out = createWriteStream(target);
  const closed = new Promise<void>((resolve, reject) => {
    out.on('finish', resolve);
    out.on('error', reject);
  });
  await exec(['pg_dump', '-U', dbUser(), '-d', checkDbName(database), '-Fc', '--no-owner'], undefined, out);
  await closed;
  const bytes = statSync(target).size;
  if (bytes === 0) throw new Error('קובץ הגיבוי ריק.');
  return { file: target, bytes };
}

/** Restores a backup file into a NEW database (refused when it already exists). */
export async function restoreDatabase(file: string, target: string): Promise<void> {
  if (!existsSync(file)) throw new Error(`הקובץ לא נמצא: ${file}`);
  checkDbName(target);
  if (databaseExists(target)) throw new Error(`מסד הנתונים "${target}" כבר קיים – שחזור אף פעם לא דורס נתונים. בחרו שם חדש.`);
  await exec(['createdb', '-U', dbUser(), target]);
  await exec(['pg_restore', '-U', dbUser(), '-d', target, '--no-owner', '--exit-on-error'], createReadStream(file));
}
