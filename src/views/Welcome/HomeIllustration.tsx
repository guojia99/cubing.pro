const gold = "#ffca55", mint = "#42d9b1", sky = "#50c3ee";
const blue = "#3973da", white = "#f1fcff", coral = "#ff8365";

function Face({ transform, tiles }: { transform: string; tiles: string[] }) {
  return (
    <g transform={transform}>
      <rect width="90" height="90" rx="4" fill="#153b56" stroke="#153b56" strokeWidth="3" />
      {tiles.map((fill, i) => (
        <rect key={i} x={i % 3 * 30 + 1.5} y={Math.floor(i / 3) * 30 + 1.5} width="27" height="27" rx="4.5" fill={fill} />
      ))}
    </g>
  );
}

export function HomeIllustration() {
  return (
    <svg className="welcome-illustration" viewBox="0 0 360 228" fill="none" aria-hidden="true" focusable="false">
      <g stroke="currentColor" strokeWidth="1.5">
        <ellipse cx="180" cy="124" rx="168" ry="66" strokeDasharray="5 7" opacity=".32" transform="rotate(-16 180 124)" />
        <path d="M28 93h16m-8-8v16m261 41h14m-7-7v14M89 188h10m-5-5v10m176-157h12m-6-6v12" opacity=".7" />
        <path d="M60 49q24-23 64-27m-11-5 11 5-9 9m185 139q-24 23-64 27m11 5-11-5 9-9" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <ellipse cx="180" cy="203" rx="81" ry="10" fill="currentColor" opacity=".1" />
      <g transform="rotate(-8 180 110)">
        <Face transform="matrix(1 .5 -1 .5 180 18)" tiles={[gold, gold, white, gold, gold, white, mint, mint, gold]} />
        <Face transform="matrix(1 .5 0 1 90 63)" tiles={[sky, sky, coral, mint, mint, coral, mint, mint, white]} />
        <Face transform="matrix(1 -.5 0 1 180 108)" tiles={[gold, blue, blue, blue, blue, blue, blue, sky, sky]} />
      </g>
    </svg>
  );
}
