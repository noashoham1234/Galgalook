/** "בתיקון 3 ימים" – how long a chair has been in repair (the "תחזוקה" list). */
export const repairDaysText = (n: number) => (n === 0 ? 'בתיקון מהיום' : n === 1 ? 'בתיקון יום אחד' : `בתיקון ${n} ימים`);
