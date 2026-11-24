import { hash, verify } from '@node-rs/argon2';

/**
 * Password hashing with argon2id (library defaults: 19 MiB memory, 2 iterations,
 * as recommended by OWASP). Only the hash is stored.
 */
export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

/** A real hash of a random value, checked when the username does not exist, so the answer takes the same time. */
let dummyHash: Promise<string> | undefined;

export async function verifyPassword(passwordHash: string | null, password: string): Promise<boolean> {
  if (!passwordHash) {
    dummyHash ??= hash(`dummy-${Math.random()}`);
    await verify(await dummyHash, password).catch(() => false);
    return false;
  }
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
