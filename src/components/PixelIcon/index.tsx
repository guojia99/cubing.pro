import { createElement, type SVGProps } from "react";
import {
  paths,
  compactPaths,
  colors,
  opacity,
  eventIds,
  routeIds,
  labels,
  type PixelIconName,
} from "./pixel-data";
export { eventIds, routeIds, type PixelIconName };
export type PixelIconProps = Omit<SVGProps<SVGSVGElement>, "name"> & {
  name: PixelIconName;
  size?: number | string;
  mode?: "light" | "dark" | "mono";
  /** Use the dedicated 16-unit master, when available. Automatic at 16 and 32 px. */
  compact?: boolean;
  /** Supply a localized accessible label for a meaningful stand-alone image. */
  label?: string;
};
export function eventIcon(id: string): PixelIconName {
  const key = id.trim().toLowerCase().replace(/\s+/g, "_");
  if (Object.prototype.hasOwnProperty.call(eventIds, key)) return eventIds[key as keyof typeof eventIds];
  const old = /^([345])(m?bf)\d*$/.exec(key);
  if (old) return old[2] === "mbf" ? "event-333mbf" : (`event-${old[1].repeat(3)}bf` as PixelIconName);
  return "cube";
}
export function PixelIcon({ name, mode = "light", size = 24, compact, label, ...rest }: PixelIconProps) {
  const small = (compact ?? [16, 32].includes(Number(size))) && compactPaths[name];
  const data = small || paths[name];
  const alt = label || rest["aria-label"];
  const labelled = alt || rest["aria-labelledby"];
  const mono = mode === "mono";
  return createElement(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      width: size,
      height: size,
      viewBox: small ? "0 0 16 16" : "0 0 24 24",
      shapeRendering: "crispEdges",
      focusable: false,
      role: labelled ? "img" : undefined,
      "aria-label": alt,
      "aria-hidden": labelled ? undefined : true,
      ...rest,
    },
    Object.entries(data).map(([key, d]) =>
      createElement("path", {
        key,
        d,
        fill: mono ? "currentColor" : colors[mode][key],
        fillOpacity: mono ? opacity[key] : undefined,
      }),
    ),
  );
}
export function EventIcon({ event, label, ...rest }: Omit<PixelIconProps, "name"> & { event: string }) {
  const name = eventIcon(event);
  return createElement(PixelIcon, {
    ...rest,
    name,
    label: label ?? (name === "cube" ? event : labels[name]),
  });
}
