import { useI18n } from "@/contexts/I18nProvider";
import { FACES } from "../TwoSolver/engine/state";
import { COLORS } from "../TwoSolver/engine/types";
import { address, corner, type Mode, type Picks } from "./training";
import styles from "./TwoOneLook.module.css";

// Face-local row-major order, as viewed from outside. Unfold B to the right of R.
const net = [
  ["U", 2, 0, [2, 1, 3, 0]], ["L", 0, 2, [2, 3, 6, 5]], ["F", 2, 2, [3, 0, 5, 4]],
  ["R", 4, 2, [0, 1, 4, 7]], ["B", 6, 2, [1, 2, 7, 6]], ["D", 2, 4, [5, 4, 6, 7]],
] as const;
const cells = net.flatMap(([face, x, y, slots]) => slots.map((slot, index) => ({
  face, slot, cell: slot * 3 + FACES[slot].indexOf(face), x: x + index % 2, y: y + Math.floor(index / 2),
})));
export const palette = Object.fromEntries(COLORS.map(c => [c.id, c.hex]));

export function markIndex(marks: Picks, mode: Mode, cell: number) {
  return marks.findIndex(value => value !== null && (mode === "position" ? corner(value) === corner(cell) : value === cell));
}

type Props = {
  stickers?: string[][]; mode: Mode; marks: Picks; label: string; onPlace?: (cell: number) => void;
};

/** Use the same orientation and physical addresses on both sides of the quiz. */
export default function CubeNet({ stickers, mode, marks, label, onPlace }: Props) {
  const { t } = useI18n();
  return <div className={styles.net} role={onPlace ? "group" : "img"} aria-label={label}>
    {cells.map(({ face, slot, cell, x, y }) => {
      const color = stickers?.[slot][cell % 3];
      const index = markIndex(marks, mode, cell);
      const mark = index >= 0 && <b>{index + 1}</b>;
      const style = { gridColumn: x + 1, gridRow: y + 1, backgroundColor: color && palette[color] };
      const name = address(cell, mode);
      if (onPlace && slot < 4 && (mode !== "position" || face === "U")) {
        return <button key={cell} type="button" className={styles.blank} style={style} data-cell={cell}
          aria-label={index < 0 ? name : `${name} · ${index + 1}`} aria-pressed={index >= 0} onClick={() => onPlace(cell)}>{mark}</button>;
      }
      const title = color ? `${address(cell, "oll")} · ${t(`two.main.color.${color as "U" | "R" | "F" | "D" | "L" | "B"}`)}` : undefined;
      return <span key={cell} className={styles.sticker} style={style} data-cell={cell} data-color={color} title={title}>{mark}</span>;
    })}
    {net.map(([face, x, y]) => <small key={face} aria-hidden="true" style={{ gridArea: `${y + 1} / ${x + 1} / span 2 / span 2` }}>{face}</small>)}
  </div>;
}

export function Thumbnail({ stickers }: { stickers: string[][] }) {
  return <svg className={styles.thumbnail} viewBox="0 0 80 60" aria-hidden="true">
    {cells.map(({ slot, cell, x, y }) => <rect key={cell} x={x * 10} y={y * 10} width="9" height="9" rx="1.6"
      fill={stickers[slot][cell % 3] === "D" ? palette.D : "currentColor"} />)}
  </svg>;
}
