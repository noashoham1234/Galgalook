/** "נבחרו 2 מטופלים" / "נבחר/ה מטופל/ת אחד/ת". */
export const patientsChosenLabel = (n: number) => (n === 1 ? 'נבחר/ה מטופל/ת אחד/ת' : `נבחרו ${n} מטופלים`);
/** "נבחרו 2 כיסאות" / "נבחר כיסא אחד". */
export const chairsChosenLabel = (n: number) => (n === 1 ? 'נבחר כיסא אחד' : `נבחרו ${n} כיסאות`);
/** A chosen card / row in "מצב בחירה": a thick turquoise frame. */
export const selectedFrame = 'ring-4 ring-teal-600 ring-inset';
