const CASE_NAME_TRANSLATIONS: Record<string, string> = {
  "Paired Edges": "成对棱边",
  "Perpendicular Edges": "垂直棱边",
  "Parallel Edges": "平行棱边",
  Scallop: "扇贝形",
  Shield: "盾牌形",
  Fist: "拳形",
  Muffin: "松饼形",
  Kite: "风筝形",
  Barrel: "桶形",
  Pawn: "兵形",
  Square: "方形",
  Star: "星形",
};

const DIRECTIONS: Record<string, string> = {
  Left: "左",
  Right: "右",
};

function translatePart(part: string): string {
  const directionMatch = part.match(/^(Left|Right)\s+(.+)$/);
  if (directionMatch) {
    const [, direction, shape] = directionMatch;
    return `${DIRECTIONS[direction]}${CASE_NAME_TRANSLATIONS[shape] ?? shape}`;
  }

  return CASE_NAME_TRANSLATIONS[part] ?? part;
}

/** Translate the catalog's compound `top shape / bottom shape` CSP labels. */
export function translateCspCaseName(name: string): string {
  const sliceGroup = name.match(/^(\d+) Slices?$/i);
  if (sliceGroup) return `${sliceGroup[1]} 刀`;
  return name.split("/").map((part) => translatePart(part.trim())).join(" / ");
}

export function translateCspCaseVariant(variant: string): string {
  if (variant === "Odd") return "奇数";
  if (variant === "Even") return "偶数";
  return variant;
}
