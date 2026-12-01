/** "פתוח 3 ימים" – how long a repair has been open (also on the "תחזוקה" screen). */
export const repairDaysText = (n: number) => (n === 0 ? 'נפתח היום' : n === 1 ? 'פתוח יום אחד' : `פתוח ${n} ימים`);
