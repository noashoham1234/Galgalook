import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { clearTestDatabase, testDatabaseUrl } from '../../test/db.ts';
import { createPrismaClient } from '../prisma/create-client.ts';
import { verifyPassword } from './password.ts';
import { createFirstAdmin, FirstAdminExistsError } from './first-admin.ts';

const url = testDatabaseUrl();
const prisma = createPrismaClient(url);
const apiDir = fileURLToPath(new URL('../..', import.meta.url));

beforeEach(() => clearTestDatabase(prisma, url));
afterAll(() => prisma.$disconnect());

/** Runs `npm run setup:first-admin` (the script) against the TEST database with typed answers. */
function runScript(answers: string[]) {
  try {
    const stdout = execFileSync('node', ['scripts/first-admin.ts'], {
      cwd: apiDir,
      env: { ...process.env, DATABASE_URL: url },
      input: answers.join('\n') + '\n',
      encoding: 'utf8',
    });
    return { code: 0, stdout };
  } catch (error) {
    const e = error as { status: number; stdout: string };
    return { code: e.status, stdout: e.stdout };
  }
}

describe('first admin', () => {
  it('creates the first user as physio manager, with a hashed password and an audit entry', async () => {
    const user = await createFirstAdmin(prisma, { fullName: '  דנה   לוי ', password: 'first-admin-pass' });
    expect(user).toMatchObject({ fullName: 'דנה לוי', role: 'physio_manager', mustChangePassword: false });
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored.passwordHash).not.toContain('first-admin-pass');
    expect(await verifyPassword(stored.passwordHash, 'first-admin-pass')).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: 'user.bootstrap', targetUserId: user.id } })).toBe(1);
  });

  it('works only once', async () => {
    await createFirstAdmin(prisma, { fullName: 'דנה לוי', password: 'first-admin-pass' });
    await expect(
      createFirstAdmin(prisma, { fullName: 'יוסי', password: 'second-admin-pass' }),
    ).rejects.toBeInstanceOf(FirstAdminExistsError);
    expect(await prisma.user.count()).toBe(1);
  });

  it('the setup script asks again on invalid answers and creates the user', async () => {
    const result = runScript(['דנה <לוי>', 'דנה לוי', 'short', 'long-enough-pass', 'mismatch-pass-1', 'long-enough-pass', 'long-enough-pass']);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('אותיות בעברית או באנגלית');
    expect(result.stdout).toContain('"דנה לוי"'); // tells the login name // "<" is not allowed in a name
    expect(result.stdout).toContain('לפחות 10 תווים');
    expect(result.stdout).toContain('הסיסמאות אינן זהות');
    expect(result.stdout).not.toContain('long-enough-pass');
    expect(await prisma.user.findUniqueOrThrow({ where: { loginName: 'דנה לוי' } })).toMatchObject({ role: 'physio_manager' });
  });

  it('the setup script refuses when users already exist', async () => {
    await createFirstAdmin(prisma, { fullName: 'דנה לוי', password: 'first-admin-pass' });
    const result = runScript([]);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('כבר קיימים משתמשים');
  });
});
