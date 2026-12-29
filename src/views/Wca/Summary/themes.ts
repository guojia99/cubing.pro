import type { CSSProperties } from "react";
import type { Story } from "./charts";

export const themes = ["plain", "cyber", "pixel", "arcade", "minimal", "glitch", "doodle", "ink"] as const;
export type Theme = typeof themes[number];
export function parseTheme(value?: string | null) {
  return themes.find((key) => key === value) ?? "plain";
}

const serif = 'Georgia, "Songti SC", "STSong", serif';
export const fontFamily = '"Avenir Next", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
export const palettes = {
  plain: { bg: "#f5f4ef", card: "#ffffff", ink: "#2b302f", muted: "#676e6b", primary: "#486477", second: "#ac713e", third: "#775995",
    font: fontFamily, display: fontFamily, qr: "#213844", finder: "#39594e" },
  cyber: { bg: "#06101e", card: "#0c1d31", ink: "#e0f5ff", muted: "#9ebacf", primary: "#47f6d6", second: "#ff84c6", third: "#81b5ff",
    font: `RecapHeading, ui-monospace, ${fontFamily}`, display: "RecapCircuit, RecapHeading, monospace", qr: "#063143", finder: "#005959" },
  pixel: { bg: "#bfeaff", card: "#fff8da", ink: "#242042", muted: "#584768", primary: "#085e99", second: "#bc3a19", third: "#6553a3",
    font: "RecapPixelLatin, RecapPixels, monospace", display: "RecapPixelLatin, RecapPixels, monospace", qr: "#211c46", finder: "#0c5182" },
  arcade: { bg: "#a2bf69", card: "#d1e69c", ink: "#1b3a28", muted: "#3a542b", primary: "#244f2b", second: "#556a20", third: "#0f3225",
    font: "RecapPixelLatin, RecapLCD, monospace", display: "RecapGame, RecapLCD, monospace", qr: "#152f21", finder: "#39571c" },
  minimal: { bg: "#f4f1e9", card: "#fcfbf7", ink: "#1d1b18", muted: "#6f6659", primary: "#282520", second: "#a06927", third: "#627276",
    font: `RecapAntique, ${serif}`, display: `RecapAntique, ${serif}`, qr: "#1d1b18", finder: "#614e30" },
  glitch: { bg: "#100e18", card: "#1e1b29", ink: "#fff9ed", muted: "#c1bcd0", primary: "#4bf4f2", second: "#ff596e", third: "#ffd436",
    font: "RecapHeading, ui-monospace, monospace", display: "RecapPoster, RecapHeading, Impact, sans-serif", qr: "#1d152a", finder: "#801334" },
  doodle: { bg: "#fff5d9", card: "#fffdf5", ink: "#1c2e49", muted: "#495976", primary: "#1e59a3", second: "#c0412c", third: "#216d50",
    font: `RecapHand, ${fontFamily}`, display: `RecapPencil, RecapHand, ${fontFamily}`, qr: "#153566", finder: "#852824" },
  ink: { bg: "#f3ecdc", card: "#fcf7ec", ink: "#1b3031", muted: "#55615d", primary: "#24586a", second: "#ab3827", third: "#8f663c",
    font: `RecapAntique, ${serif}`, display: `RecapBrushLatin, RecapBrush, ${serif}`, qr: "#173030", finder: "#822718" },
};
export function themeStyle(key: Theme): CSSProperties {
  const t = palettes[key];
  return { "--paper": t.bg, "--sheet": t.card, "--pen": t.ink, "--sub": t.muted, "--accent": t.primary,
    "--spot": t.second, "--third": t.third, "--body": t.font, "--display": t.display } as CSSProperties;
}

export type Artwork = { hero?: HTMLImageElement; stickers?: HTMLImageElement };
export function artUrl(key: Theme) {
  return `/summary/${key}.${["arcade", "minimal", "glitch"].includes(key) ? "svg" : "webp"}`;
}
async function image(src: string) {
  const img = new Image();
  img.src = src;
  try { await img.decode(); return img; } catch { return undefined; }
}

// A static chart won't repaint when a webfont arrives. Wait for this theme only.
export async function loadArtwork(key: Theme): Promise<Artwork> {
  const { font, display } = palettes[key];
  const [hero, stickers] = await Promise.all([image(artUrl(key)), key === "doodle" ? image("/summary/stickers.webp") : undefined,
    ...[font, display].map(f => document.fonts.load(`600 24px ${f}`, "CP2024年度总结").catch(() => []))]);
  return { hero, stickers };
}

// Use validated report values. Never copy the current origin or unrelated URL parameters into shared images.
export function summaryLink({ report, p, theme = "plain", opening }: Story) {
  const params = new URLSearchParams({ id: report.wca_id, year: String(report.year), span: p.career ? "all" : String(p.years), theme });
  if (opening) {
    params.set("event", opening.event.event_id);
    if (opening.selected && opening.group) params.set("group", opening.group);
  }
  return `https://cubing.pro/wca/summary/?${params}`;
}
