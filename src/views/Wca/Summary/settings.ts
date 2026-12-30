export const chapterKeys = [
  "radar", "averageRadar", "gains", "averageGains", "history", "averageHistory",
  "singlePB", "averagePB", "singleRecord", "averageRecord", "singleNearPB", "averageNearPB",
  "consistency", "placements", "podiums", "bestRanks", "rate", "favorites", "calendar", "highlights", "map", "peers",
] as const;
export type Chapter = (typeof chapterKeys)[number];
export const modules = [...chapterKeys, "timeline"] as const;
export type RecapModule = (typeof modules)[number];
export type Scene = RecapModule | "opening";
export const speeds = [0.5, 0.75, 1, 1.5, 2, 3, 4];
export const chapterTime = 4, maxOpeningSeconds = 16;
export const maxDuration = (maxOpeningSeconds + modules.length * chapterTime) / Math.min(...speeds);
export type Settings = {
  hidden: RecapModule[];
  speed: number;
  overrides: Partial<Record<Scene, number>>;
};
export const defaults: Settings = { hidden: [], speed: 1, overrides: {} };
export const settingsKey = "wca.summary.settings.v1";

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) ?? "null");
    if (!saved) return defaults;
    const overrides: Settings["overrides"] = {};
    for (const key of ["opening", ...modules] as const) {
      if (speeds.includes(saved.overrides?.[key])) overrides[key] = saved.overrides[key];
    }
    return {
      hidden: modules.filter((key) => Array.isArray(saved.hidden) && saved.hidden.includes(key)),
      speed: speeds.includes(saved.speed) ? saved.speed : 1, overrides,
    };
  } catch { return defaults; }
}

export function speedFor(settings: Settings = defaults, scene: Scene) {
  return settings.overrides[scene] ?? settings.speed;
}

// Changing the selection for one period must preserve preferences for sparse modules.
export function selectModules(settings: Settings, available: RecapModule[], action: "all" | "invert"): Settings {
  const hidden = modules.filter((key) => available.includes(key)
    ? action === "invert" && !settings.hidden.includes(key)
    : settings.hidden.includes(key));
  return { ...settings, hidden };
}
