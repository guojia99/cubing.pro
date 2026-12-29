import { encode, QrCodeDataType } from "uqr";
import type { Story } from "./charts";
import type { Context } from "./draw";
import { palettes, summaryLink } from "./themes";

// Keep the four-module quiet zone clear. Snap to physical pixels, even on the
// long poster where the export scale depends on how many sections are shown.
export function drawQR(c: Context, story: Story, x: number, y: number, side: number) {
  const { theme = "plain" } = story, t = palettes[theme];
  const { size, data, types } = encode(summaryLink(story), { ecc: "Q", border: 4 });
  const { a, e, f } = c.getTransform();
  const unit = Math.max(1, Math.floor(side * a / size));
  const inset = (side * a - unit * size) / 2;
  c.save(); c.resetTransform();
  c.translate(Math.round(x * a + e + inset), Math.round(y * a + f + inset));
  const edge = size * unit;
  // Draw the frame outside all four quiet modules.
  const margin = Math.min(Math.floor(inset), unit);
  if (margin && theme !== "plain") {
    c.fillStyle = theme === "ink" || theme === "glitch" ? t.second : t.primary;
    if (theme === "cyber" || theme === "pixel") {
      for (let i = 0; i < 4; i++) {
        c.fillRect(-margin, -margin, edge * 0.21, margin);
        c.fillRect(-margin, -margin, margin, edge * 0.21);
        c.translate(edge, 0); c.rotate(Math.PI / 2);
      }
    } else if (theme === "glitch") c.fillRect(margin, margin, edge, edge);
    else {
      c.strokeStyle = c.fillStyle;
      c.lineWidth = theme === "minimal" ? 1 : margin / 2;
      c.strokeRect(-margin / 2, -margin / 2, edge + margin, edge + margin);
    }
  }
  c.fillStyle = theme === "arcade" ? "#eefac9" : theme === "ink" ? "#fffaf0" : "#ffffff";
  c.fillRect(0, 0, size * unit, size * unit);
  const radius = theme === "doodle" ? 0.44 : theme === "ink" ? 0.32 : theme === "cyber" ? 0.24 : 0;
  data.forEach((row, j) => row.forEach((dark, i) => {
    if (!dark) return;
    const type = types[j][i];
    c.fillStyle = type === QrCodeDataType.Position ? t.finder : t.qr;
    if (type === QrCodeDataType.Data && radius) {
      c.beginPath(); c.roundRect(i * unit, j * unit, unit, unit, radius * unit); c.fill();
    } else c.fillRect(i * unit, j * unit, unit, unit);
  }));
  c.restore();
}
