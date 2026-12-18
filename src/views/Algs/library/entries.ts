import type { Entry, Formula, Snapshot } from "@/services/cubing-pro/algs/library";

export const blank = (): Formula => ({ title: "", cube: "333", setup: "", solutions: [""], tags: [], notes: "" });
export const copy = (item: Snapshot): Entry => ({ id: crypto.randomUUID(), data: { ...item.data, notes: "" } });
export const bytes = (n: number) =>
  n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(2) + " KiB" : Number((n / 1048576).toFixed(3)) + " MiB";

// Canonical field order, independent of JSON object key order and cloud metadata.
export function fingerprint({ title, cube, setup, tags, solutions, notes }: Formula) {
  return JSON.stringify([title, cube, setup, tags, solutions, notes]);
}
export function matches(data: Formula, query: string) {
  const q = query.trim().toLowerCase();
  return (
    [data.title, data.cube, ...data.tags].some((s) => s.toLowerCase().includes(q)) ||
    [data.setup ?? "", ...data.solutions].some((s) => s.trimStart().toLowerCase().startsWith(q))
  );
}
export type Decision = "local" | "cloud" | "both";
export function preview(local: Entry[], cloud: Entry[]) {
  const ids = new Map(cloud.map((e) => [e.id, e]));
  const byContent = new Map(cloud.map((e) => [fingerprint(e.data), e]));
  return local.map((item) => {
    const same = byContent.get(fingerprint(item.data));
    const remote = ids.get(item.id);
    return { item, remote, same };
  });
}

export function parseBackup(text: string): Entry[] {
  const source = JSON.parse(text);
  if (source?.version !== 1 || !Array.isArray(source.items)) throw Error("backup");
  return source.items.map(({ id, data }: Entry) => {
    const strings = (v: unknown, n: number): v is string[] =>
      Array.isArray(v) && v.every((s) => typeof s === "string" && s.trim() && Array.from(s).length <= n);
    if (
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) ||
      typeof data.title !== "string" ||
      !data.title.trim() ||
      Array.from(data.title).length > 200 ||
      typeof data.cube !== "string" ||
      !data.cube.trim() ||
      data.cube.length > 64 ||
      typeof data.notes !== "string" ||
      !(data.setup === null || (typeof data.setup === "string" && data.setup.length <= 16384)) ||
      !strings(data.tags, 80) ||
      data.tags.length > 64 ||
      !strings(data.solutions, 16384) ||
      !data.solutions.length ||
      data.solutions.length > 100
    )
      throw Error("entry");
    const { title, cube, setup, solutions, tags, notes } = data;
    return { id, data: { title, cube, setup, solutions, tags, notes } };
  });
}

export function legacy(key: string, value: string): Entry | undefined {
  if (!key.startsWith("algs_custom_")) return;
  let solutions: unknown;
  try {
    solutions = JSON.parse(value);
  } catch {
    return;
  }
  if (!Array.isArray(solutions)) return;
  const usable = solutions.filter((s) => typeof s === "string" && s.trim());
  if (!usable.length) return;
  const [cube, ...parts] = key.slice("algs_custom_".length).split("-");
  return {
    id: crypto.randomUUID(),
    data: {
      ...blank(),
      cube: cube || "333",
      title: parts.join(" · ").replaceAll("_", " ") || cube,
      setup: null,
      solutions: usable,
    },
  };
}
