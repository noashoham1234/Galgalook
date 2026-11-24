/**
 * Creates or completes the root ".env" file from ".env.example".
 *
 * - "__RANDOM__" values become a new random secret (hex, URL-safe).
 * - "${NAME}" references are replaced with the value of NAME.
 * - Keys that already exist in .env are never overwritten, so running this
 *   again after a new key is added to .env.example is safe.
 *
 * Run from the repo root:  npm run setup:env
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const RANDOM_MARKER = '__RANDOM__';

type Entry = { key: string; value: string };

/** Parses KEY=value lines; ignores comments and blank lines. */
export function parseEnv(text: string): Entry[] {
  const entries: Entry[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    entries.push({ key: line.slice(0, eq).trim(), value: line.slice(eq + 1).trim() });
  }
  return entries;
}

/**
 * Returns the lines to append to the existing .env content (empty when nothing
 * is missing). `existing` holds the current .env text ('' when there is none).
 */
export function computeMissingEntries(
  exampleText: string,
  existingText: string,
  randomSecret: () => string = () => randomBytes(24).toString('hex'),
): Entry[] {
  const resolved = new Map(parseEnv(existingText).map((e) => [e.key, e.value]));
  const added: Entry[] = [];

  for (const { key, value } of parseEnv(exampleText)) {
    if (resolved.has(key)) continue;
    let finalValue = value === RANDOM_MARKER ? randomSecret() : value;
    finalValue = finalValue.replace(/\$\{([A-Z0-9_]+)\}/g, (match, name: string) => {
      const ref = resolved.get(name);
      if (ref === undefined) throw new Error(`.env.example: ${key} refers to unknown ${match}`);
      return ref;
    });
    resolved.set(key, finalValue);
    added.push({ key, value: finalValue });
  }
  return added;
}

function main(): void {
  const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
  const examplePath = resolve(root, '.env.example');
  const envPath = resolve(root, '.env');

  const existing = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
  const added = computeMissingEntries(readFileSync(examplePath, 'utf8'), existing);

  if (added.length === 0) {
    console.log('✔ .env כבר קיים ומעודכן – לא שונה דבר.');
    return;
  }

  const header = existing
    ? ''
    : '# GalgaLook local settings – created by "npm run setup:env".\n# Contains secrets: never commit or share this file.\n';
  const separator = existing && !existing.endsWith('\n') ? '\n' : '';
  const body = added.map((e) => `${e.key}=${e.value}`).join('\n') + '\n';
  writeFileSync(envPath, existing + separator + header + body, 'utf8');

  console.log(existing ? '✔ .env עודכן. נוספו ההגדרות:' : '✔ נוצר קובץ .env עם ההגדרות:');
  for (const e of added) console.log(`   • ${e.key}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
