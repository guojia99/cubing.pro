export type FmSource =
  | { kind: "practice"; userId: string; practice: number }
  | { kind: "league"; season: number; week: number }
  | { kind: "daily"; day: string }
  | { kind: "weekly"; year: number; week: number };

export type FmErrorCode = "invalidLink" | "invalidInput" | "notFound" | "unpublished" | "network" | "invalidData" | "diagramFailed" | "printFailed";

export class FmError extends Error {
  constructor(public readonly code: FmErrorCode) {
    super(code);
  }
}

export interface FmScramble {
  id: number;
  number: number;
  scramble: string;
}

export interface FmCompetition {
  source: FmSource | { kind: "random"; date: string };
  name: string;
  url?: string;
  scrambles: FmScramble[];
}

export interface FmChoice {
  name: string;
  url: string;
  status: number;
}

export interface FmSeason {
  number: number;
  title: string;
}

const API_BASE = "https://api.333.fm";
const SITE_BASE = "https://333.fm";
const positiveInteger = (value: number) => Number.isSafeInteger(value) && value > 0;
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function isFmUserId(value: string): boolean {
  return /^\d{4}[A-Z]{4}\d{2}$/.test(value) || /^[1-9]\d*$/.test(value);
}

export function isFmDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseFmLink(input: string): FmSource {
  let url: URL;
  try {
    const trimmed = input.trim();
    url = new URL(trimmed.startsWith("/") ? trimmed : trimmed.includes("://") ? trimmed : `https://${trimmed}`, SITE_BASE);
  } catch {
    throw new FmError("invalidLink");
  }
  if (url.hostname !== "333.fm" || !["https:", "http:"].includes(url.protocol) || url.port || url.username || url.password) {
    throw new FmError("invalidLink");
  }
  const path = url.pathname.replace(/\/+$/, "");
  let match = /^\/practice\/([^/]+)\/([1-9]\d*)$/.exec(path);
  if (match && isFmUserId(match[1].toUpperCase()) && positiveInteger(Number(match[2]))) {
    return { kind: "practice", userId: match[1].toUpperCase(), practice: Number(match[2]) };
  }
  match = /^\/league\/([1-9]\d*)\/week\/([1-9]\d*)$/.exec(path);
  if (match && positiveInteger(Number(match[1])) && positiveInteger(Number(match[2]))) {
    return { kind: "league", season: Number(match[1]), week: Number(match[2]) };
  }
  match = /^\/daily\/(\d{4}-\d{2}-\d{2})$/.exec(path);
  if (match && isFmDate(match[1])) return { kind: "daily", day: match[1] };
  match = /^\/weekly\/(\d{4})-(\d{1,2})$/.exec(path);
  if (match && Number(match[1]) > 0 && Number(match[2]) >= 1 && Number(match[2]) <= 53) {
    return { kind: "weekly", year: Number(match[1]), week: Number(match[2]) };
  }
  throw new FmError("invalidLink");
}

async function getJson(path: string, signal: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: "omit",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new FmError("network");
  }
  if (response.status === 404) throw new FmError("notFound");
  if (!response.ok) throw new FmError("network");
  try {
    return await response.json();
  } catch (error) {
    if (signal.aborted) throw error;
    throw new FmError("invalidData");
  }
}

function competition(raw: unknown, source: FmSource): FmCompetition {
  if (!record(raw) || typeof raw.name !== "string" || !raw.name.trim() || !Array.isArray(raw.scrambles)) throw new FmError("invalidData");
  if (!raw.scrambles.length) throw new FmError("unpublished");
  const scrambles = raw.scrambles.map((item): FmScramble => {
    if (!record(item) || typeof item.id !== "number" || !positiveInteger(item.id) ||
      typeof item.number !== "number" || !positiveInteger(item.number) || typeof item.scramble !== "string" || !item.scramble.trim()) {
      throw new FmError("invalidData");
    }
    return { id: item.id, number: item.number, scramble: item.scramble.trim() };
  }).sort((a, b) => a.number - b.number);
  if (new Set(scrambles.map(item => item.number)).size !== scrambles.length || new Set(scrambles.map(item => item.id)).size !== scrambles.length) {
    throw new FmError("invalidData");
  }
  return { source, name: raw.name, url: fmSourceUrl(source), scrambles };
}

export function fmSourceUrl(source: FmSource): string {
  switch (source.kind) {
    case "practice": return `${SITE_BASE}/practice/${source.userId}/${source.practice}`;
    case "league": return `${SITE_BASE}/league/${source.season}/week/${source.week}`;
    case "daily": return `${SITE_BASE}/daily/${source.day}`;
    case "weekly": return `${SITE_BASE}/weekly/${String(source.year).padStart(4, "0")}-${String(source.week).padStart(2, "0")}`;
  }
}

export async function loadFmCompetition(source: FmSource, signal: AbortSignal): Promise<FmCompetition> {
  const url = fmSourceUrl(source);
  try {
    source = parseFmLink(url);
  } catch {
    throw new FmError("invalidInput");
  }
  if (source.kind === "practice") {
    const profile = await getJson(`/profile/${encodeURIComponent(source.userId)}`, signal);
    if (!record(profile) || typeof profile.id !== "number" || !positiveInteger(profile.id)) throw new FmError("invalidData");
    const canonicalId = typeof profile.wcaId === "string" && isFmUserId(profile.wcaId) ? profile.wcaId : String(profile.id);
    const resolved = { ...source, userId: canonicalId };
    return competition(await getJson(`/practice/practice-${profile.id}-${source.practice}`, signal), resolved);
  }
  const path = source.kind === "league"
    ? `/league/season/${source.season}/${source.week}`
    : new URL(url).pathname;
  return competition(await getJson(path, signal), source);
}

function choices(raw: unknown, kind: "practice" | "league"): FmChoice[] {
  if (!Array.isArray(raw)) throw new FmError("invalidData");
  return raw.map(item => {
    if (!record(item) || typeof item.name !== "string" || typeof item.url !== "string" || typeof item.status !== "number") {
      throw new FmError("invalidData");
    }
    return { name: item.name, url: fmSourceUrl(apiSource(item.url, kind)), status: item.status };
  });
}

export async function loadFmPractices(userId: string, signal: AbortSignal): Promise<FmChoice[]> {
  if (!isFmUserId(userId)) throw new FmError("invalidInput");
  const raw = await getJson(`/practice/${encodeURIComponent(userId)}/competitions`, signal);
  if (!record(raw)) throw new FmError("invalidData");
  return choices(raw.created, "practice");
}

export async function loadFmSeasons(signal: AbortSignal): Promise<FmSeason[]> {
  const raw = await getJson("/league/seasons", signal);
  if (!Array.isArray(raw)) throw new FmError("invalidData");
  return raw.map(item => {
    if (!record(item) || typeof item.number !== "number" || !positiveInteger(item.number) || typeof item.title !== "string") {
      throw new FmError("invalidData");
    }
    return { number: item.number, title: item.title };
  }).sort((a, b) => b.number - a.number);
}

export async function loadFmLeagueWeeks(season: number, signal: AbortSignal): Promise<FmChoice[]> {
  if (!positiveInteger(season)) throw new FmError("invalidInput");
  const raw = await getJson(`/league/season/${season}`, signal);
  if (!record(raw)) throw new FmError("invalidData");
  return choices(raw.competitions, "league");
}

function apiSource(url: string, kind: FmSource["kind"]): FmSource {
  try {
    const source = parseFmLink(url);
    if (source.kind === kind) return source;
  } catch {
    // Upstream links with an unexpected shape are a data error.
  }
  throw new FmError("invalidData");
}

export async function loadFmOngoing(kind: "daily" | "weekly", signal: AbortSignal): Promise<FmCompetition> {
  const raw = await getJson(`/${kind}/on-going`, signal);
  if (!record(raw) || typeof raw.url !== "string") throw new FmError("invalidData");
  return competition(raw, apiSource(raw.url, kind));
}

/** csTimer silently skips unrecognized tokens, so validate every token before drawing. */
export function fmDiagramScramble(scramble: string): string {
  const tokens = scramble.trim().replace(/[’′]/g, "'").split(/\s+/).map(token => token.replace(/2'$/, "2"));
  if (tokens.some(token => !/^(?:(?:2?[URFDLB]w)|[URFDLBurfdlbMESxyz])(?:2|')?$/.test(token))) throw new FmError("invalidData");
  return tokens.join(" ");
}
