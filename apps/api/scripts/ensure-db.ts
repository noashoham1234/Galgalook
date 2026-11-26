/**
 * Makes sure the database (PostgreSQL in Docker) is running before the app
 * starts: `docker compose up -d --wait` from the repo root. Quick when it is
 * already up; starts it when it was stopped (e.g. with the ■ button in Docker
 * Desktop). Clear Hebrew messages when Docker Desktop itself is not running.
 *
 *   node apps/api/scripts/ensure-db.ts      (used by npm run dev / dev:phone / dev:tunnel)
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));

const docker = spawnSync('docker', ['info', '--format', '{{.ServerVersion}}'], { cwd: root, encoding: 'utf8', shell: false });
if (docker.error || docker.status !== 0) {
  console.error('');
  console.error('✖ Docker Desktop לא פועל (או לא מותקן), ולכן אי אפשר להפעיל את מסד הנתונים.');
  console.error('  פתחו את Docker Desktop מתפריט התחל, חכו שיופיע "Engine running", והריצו שוב את הפקודה.');
  console.error('');
  process.exit(1);
}

const up = spawnSync('docker', ['compose', 'up', '-d', '--wait'], { cwd: root, encoding: 'utf8', shell: false });
if (up.status !== 0) {
  console.error(up.stderr || up.stdout);
  console.error('✖ לא ניתן היה להפעיל את מסד הנתונים. נסו: npm run db:up');
  process.exit(1);
}
console.log('✔ מסד הנתונים פועל.');
