export const isWcaId = (id: string): boolean => /^\d{4}[a-z]{4}\d{2}$/i.test(id);

export function normalizeWcaId(value?: string | null): string {
  const id = value?.trim() ?? "";
  return isWcaId(id) ? id.toUpperCase() : "";
}

export function extractWcaIds(text: string): string[] {
  const ids = new Set<string>();
  for (const [, id] of text.matchAll(/(?:^|[^a-z0-9])(\d{4}[a-z]{4}\d{2})(?![a-z0-9])/gi)) {
    ids.add(id.toUpperCase());
  }
  return [...ids];
}
