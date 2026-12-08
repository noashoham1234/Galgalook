/**
 * The institution's REAL starting catalogs (not personal data).
 * Used by the database seed (every environment) and by the in-browser demo.
 * Order here = display order. Catalogs can be extended later without code changes.
 */

/** The 10 departments. Every department is also a location. `key` is a stable technical slug. */
export const INITIAL_DEPARTMENTS = [
  { key: 'odem', name: 'אודם' },
  { key: 'ahlama', name: 'אחלמה' },
  { key: 'leshem', name: 'לשם' },
  { key: 'bareket', name: 'ברקת' },
  { key: 'yahalom', name: 'יהלום' },
  { key: 'tarshish', name: 'תרשיש' },
  { key: 'sapir', name: 'ספיר' },
  { key: 'inbar', name: 'ענבר' },
  { key: 'topaz', name: 'טופז' },
  { key: 'shoham', name: 'שוהם' },
] as const;

/** The only storage rooms. */
export const INITIAL_STORAGE_ROOMS = [
  { key: 'store-physio', name: 'מחסן פיזיותרפיה' },
  { key: 'store-lobby', name: 'מחסן מבואה' },
  { key: 'store-entrance', name: 'מחסן קומת כניסה' },
] as const;

/** The chair models ("דגם"). */
export const INITIAL_MODELS = [
  { key: 'recliner', name: 'ריקליינר' },
  { key: 'standard', name: 'כס״ג רגיל' },
  { key: 'tis', name: 'TIS' },
  { key: 'geriatric', name: 'כורסא גריאטרית מרופדת' },
  { key: 'dayease', name: 'כורסת דיאליזה' }, // "כורסא דיאיזה" until 2026-12-08 (renamed by migration)
  { key: 'powered', name: 'כיסא ממונע' },
  // Added 2026-12-08.
  { key: 'lightweight', name: 'כיסא קל משקל' },
] as const;

/** Seat sizes ("מידה"), width X depth in cm. */
export const INITIAL_SEAT_SIZES = [
  { widthCm: 40, depthCm: 40 },
  { widthCm: 45, depthCm: 40 },
  { widthCm: 45, depthCm: 45 },
  { widthCm: 51, depthCm: 40 },
  { widthCm: 55, depthCm: 40 },
  // Added 2026-12-07 (migration 20261207100000_seat_size_60x45_desk_tray adds it to an existing database).
  { widthCm: 60, depthCm: 45 },
] as const;

/**
 * Accessories are NOT a real catalog yet: the real system starts with an empty
 * list (user decision). These names exist only in demo data.
 */
export const DEMO_ACCESSORY_NAMES = [
  'כרית למניעת פצעי לחץ',
  'משענת ראש',
  'שולחנית',
  'חגורת בטיחות',
  'מונע התהפכות',
  'תומכי צד',
  'מתקן לבלון חמצן',
] as const;
