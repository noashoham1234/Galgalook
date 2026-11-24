import { randomInt } from 'node:crypto';

/** No look-alike characters (0/O, 1/l/I), so it can be read aloud or copied by hand. */
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/**
 * A random temporary password like "k7mx-q9rt-a3fp" (14 characters, ~60 bits).
 * The user must replace it at the first login.
 */
export function generateTemporaryPassword(): string {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${group()}-${group()}-${group()}`;
}
