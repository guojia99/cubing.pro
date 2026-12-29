import type { IconType } from "react-icons";
import { LuAperture, LuEye, LuFilm, LuIdCard, LuLayers, LuShuffle, LuUsers, LuWrench } from "react-icons/lu";
import "@/components/CubeIcon/cube_icon.css";

// Puzzle tools use the same event glyphs as the competition pages.
const icons: Record<string, string | IconType> = {
  "tool-team-match": LuUsers,
  "tool-fr": LuShuffle,
  "tool-csp-practice": LuAperture,
  "tool-pbl-practice": LuLayers,
  "tool-video-review": LuFilm,
  "tool-two-solver": "222",
  "tool-two-one-look": LuEye,
  "tool-f2l-solver": "333",
  "draw-player-card": LuIdCard,
  "draw-sq1": "sq1",
  "draw-minx": "minx",
  "draw-sk": "skewb",
  "draw-py": "pyram",
  "draw-fto": "fto",
};

export function ToolIcon({ id }: { id: string }) {
  const Icon = icons[id] ?? LuWrench;
  return typeof Icon === "string"
    ? <i className={`cubing-icon cubing-icon-${Icon}`} aria-hidden="true" />
    : <Icon aria-hidden="true" />;
}
