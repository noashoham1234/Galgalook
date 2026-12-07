const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A UUID (any version) – checked before a lookup, so a bad id is a clean 404 / 400. Decorator-free. */
export const isUuid = (v: string | undefined | null): v is string => !!v && UUID.test(v);

/** "YYYY-MM-DD" ⇄ a DATE column (midnight UTC). */
export const dateOnlyToDb = (value: string): Date => new Date(`${value}T00:00:00Z`);
export const dateOnlyFromDb = (value: Date): string => value.toISOString().slice(0, 10);
