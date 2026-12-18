import { CUBE_FACE_LETTERS, WCA_COLORS } from "@/vendor/puzzle-drawing/shared/src/cube_unfolded_svg";
import { FACES, type Face } from "./engine/cube";
import styles from "./f2lSolver.module.css";

export function color(face: string) {
  return WCA_COLORS[CUBE_FACE_LETTERS.indexOf(face as Face)] ?? "var(--border-strong)";
}

const positions = ["1 / 2", "2 / 3", "2 / 2", "3 / 2", "2 / 1", "2 / 4"];

export function CubeNet({ facelets, onPaint }: { facelets: string; onPaint?: (index: number) => void }) {
  return <div className={styles.net} data-facelets={facelets}>
    {FACES.map((face, i) => <div key={face} style={{ gridArea: positions[i] }}>
      {Array.from({ length: 9 }, (_, offset) => {
        const index = 9 * i + offset;
        const style = { backgroundColor: color(facelets[index]) };
        return onPaint && offset !== 4
          ? <button type="button" key={index} aria-label={`${face}${offset + 1}: ${facelets[index] ?? "?"}`} onClick={() => onPaint(index)} style={style} />
          : <span key={index} data-color={facelets[index]} style={style}>{offset === 4 ? face : ""}</span>;
      })}
    </div>)}
  </div>;
}
