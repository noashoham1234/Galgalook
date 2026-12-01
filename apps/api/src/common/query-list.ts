/** A repeated query parameter (?department=a&department=b) as a list; undefined when absent. */
export function queryList(value: string | string[] | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  const list = (Array.isArray(value) ? value : [value]).filter(Boolean);
  return list.length ? list : undefined;
}
