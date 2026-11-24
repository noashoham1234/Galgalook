/** "14 יום", "7 ימים", "יומיים", "יום אחד". */
export function daysLabel(n: number): string {
  if (n === 1) return 'יום אחד';
  if (n === 2) return 'יומיים';
  return n <= 10 ? `${n} ימים` : `${n} יום`;
}

/** Hint under "זכור אותי במכשיר הזה"; the length comes from the server settings. */
export function rememberMeHint(days: number | undefined): string {
  const length = days ? daysLabel(days) : 'לתקופה ארוכה';
  return `החיבור יישאר פעיל ${length} ויתחדש בכל שימוש. לא לסמן במחשב משותף.`;
}
