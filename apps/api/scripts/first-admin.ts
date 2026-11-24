/**
 * npm run setup:first-admin
 *
 * Creates the first user of the system (role: physio manager). Asks for the
 * name, username and password in the terminal – the password is not shown while
 * typing and is never written to any file. Works only when there are no users yet.
 */
import { firstAdminSchema, fullNameSchema, passwordSchema, usernameSchema } from '@galgalook/shared';
import type { z } from 'zod';
import { createFirstAdmin, FirstAdminExistsError } from '../src/auth/first-admin.ts';
import { loadConfig } from '../src/config/env.ts';
import { createPrismaClient } from '../src/prisma/create-client.ts';

const { stdin, stdout } = process;

/** Input piped in (not a terminal), e.g. in automated tests: read all lines once. */
let pipedLines: string[] | undefined;
async function readPipedLine(): Promise<string> {
  pipedLines ??= await new Promise<string[]>((resolve) => {
    let data = '';
    stdin.setEncoding('utf8');
    stdin.on('data', (chunk: string) => (data += chunk));
    stdin.on('end', () => resolve(data.split(/\r?\n/)));
  });
  const line = pipedLines.shift();
  if (line === undefined) throw new Error('Input ended before all questions were answered.');
  return line;
}

/** Reads one line. With `hidden`, typed characters are shown as "*". */
function prompt(question: string, hidden = false): Promise<string> {
  stdout.write(question);
  if (!stdin.isTTY) return readPipedLine().finally(() => stdout.write('\n'));
  return new Promise((resolve) => {
    let value = '';
    const interactive = true;
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          // Ctrl+C
          stdout.write('\n');
          process.exit(130);
        }
        if (ch === '\r' || ch === '\n') {
          stdin.off('data', onData);
          stdin.setRawMode(false);
          stdin.pause();
          if (interactive) stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = [...value].slice(0, -1).join('');
            if (interactive) stdout.write('\b \b');
          }
          continue;
        }
        value += ch;
        if (interactive) stdout.write(hidden ? '*' : ch);
      }
    };
    stdin.on('data', onData);
  });
}

/** Asks until the answer passes the schema, showing the Hebrew error each time. */
async function askValid<S extends z.ZodType>(question: string, schema: S, hidden = false): Promise<z.output<S>> {
  for (;;) {
    const answer = await prompt(question, hidden);
    const result = schema.safeParse(answer);
    if (result.success) return result.data;
    console.log(`  ✖ ${result.error.issues[0]?.message ?? 'ערך לא תקין'}`);
  }
}

async function main() {
  const config = loadConfig();
  const prisma = createPrismaClient(config.databaseUrl);
  try {
    if ((await prisma.user.count()) > 0) {
      console.log('✖ כבר קיימים משתמשים במערכת, ולכן אי אפשר ליצור "משתמש ראשון".');
      console.log('  משתמשים נוספים מוסיפים מתוך המערכת, במסך "ניהול משתמשים".');
      process.exitCode = 1;
      return;
    }

    console.log('יצירת המשתמש הראשון במערכת (מנהל/ת פיזיותרפיה)');
    console.log('───────────────────────────────────────────────');
    const fullName = await askValid('שם מלא: ', fullNameSchema);
    const username = await askValid('שם משתמש (עברית או אנגלית, בלי רווחים): ', usernameSchema);
    let password: string;
    for (;;) {
      password = await askValid('סיסמה (לפחות 10 תווים, לא תוצג): ', passwordSchema, true);
      const again = await prompt('הקלידו שוב את הסיסמה: ', true);
      if (again === password) break;
      console.log('  ✖ הסיסמאות אינן זהות. נסו שוב.');
    }

    const user = await createFirstAdmin(prisma, firstAdminSchema.parse({ fullName, username, password }));
    console.log('');
    console.log(`✔ נוצר/ה ${user.fullName} (שם משתמש: ${user.username}) בתפקיד מנהל/ת פיזיותרפיה.`);
    console.log('  עכשיו אפשר להתחבר למערכת עם שם המשתמש והסיסמה שבחרת.');
  } catch (error) {
    if (error instanceof FirstAdminExistsError) {
      console.log('✖ כבר קיימים משתמשים במערכת, ולכן אי אפשר ליצור "משתמש ראשון".');
      process.exitCode = 1;
    } else {
      throw error;
    }
  } finally {
    await prisma.$disconnect();
  }
}

await main();
