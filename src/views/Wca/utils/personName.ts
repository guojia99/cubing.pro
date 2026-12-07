export function formatWcaPersonName(name: string): string {
  const nativeName = name.match(/[（(]([^()（）]+)[)）]\s*$/)?.[1].trim();
  return nativeName || name;
}
