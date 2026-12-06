export const pixelsPerMm = 96 / 25.4;
export const slipSeparatorMm = 4;

/** Keep each slip together and omit separators at page boundaries. */
export function slipPageCounts(heights: readonly number[], pageHeight: number, separatorHeight: number): number[] {
  const counts: number[] = [];
  let usedHeight = 0;
  let count = 0;
  for (const height of heights) {
    const nextHeight = usedHeight + (count > 0 ? separatorHeight : 0) + height;
    if (count > 0 && nextHeight > pageHeight) {
      counts.push(count);
      count = 0;
      usedHeight = 0;
    }
    usedHeight += (count > 0 ? separatorHeight : 0) + height;
    count++;
  }
  if (count > 0) counts.push(count);
  return counts;
}
