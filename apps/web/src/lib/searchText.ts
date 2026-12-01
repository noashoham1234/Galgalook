/** The text a search uses: spaces at the start and the end are ignored, inner spaces stay. */
export function searchText(raw: string): string | undefined {
  const value = raw.trim();
  return value ? value : undefined;
}
