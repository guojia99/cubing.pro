import { Pixel, add, icons, events, get, spark, badge } from "./grid.mjs";

import "./home.mjs";

function ev(group, id, label, fn, more = [], words = "") {
  const slug = "event-" + id.toLowerCase().replaceAll("_", "-");
  add(group, slug, label, fn, "", [id, ...more, words].join(" "));
  for (let k of [id, ...more]) events[k] = slug;
  return get(slug);
}
function py(p) {
  p.poly([11, 1, 12, 1, 23, 20, 23, 21, 0, 21, 0, 20]);
  p.poly([11, 4, 12, 4, 20, 19, 3, 19], "g");
  p.poly([12, 4, 12, 19, 20, 19], "b");
  p.poly([11, 4, 12, 4, 14, 8, 9, 8], "y");
  p.poly([9, 9, 14, 9, 12, 13, 11, 13], "m");
  p.poly([9, 14, 14, 14, 12, 18, 11, 18], "y");
  p.rect(7, 8, 16, 8).rect(4, 14, 19, 14);
  for (let [x, X, y] of [
    [8, 14, 8],
    [15, 9, 8],
    [5, 8, 14],
    [18, 15, 14],
  ])
    p.line(x, y, X, 19, "k", 1);
}
function fto(p) {
  p.poly([11, 0, 12, 0, 23, 11, 23, 12, 12, 23, 11, 23, 0, 12, 0, 11]);
  for (let c of ["y", "g", "b", "r"]) {
    p.poly([10, 3, 10, 10, 3, 10], c).line(7, 6, 10, 9, "k", 1).rot();
  }
}
function clock(p) {
  p.round(1, 1, 22, 22, "k", 5).round(3, 3, 20, 20, "b", 4);
  for (let y of [6, 12, 18])
    for (let x of [6, 12, 18])
      p.disk(x - 0.5, y - 0.5, 2.52, "w")
        .rect(x - 1, y - 2, x - 1, y)
        .rect(x, y, x, y);
  for (let y of [8, 14]) for (let x of [8, 14]) p.rect(x, y, x + 1, y + 1, "y");
}
function refinedCube(p, n) {
  p.poly([0, 7, 7, 0, 23, 0, 23, 16, 16, 23, 0, 23]);
  const spans =
    n === 3
      ? [
          [2, 4],
          [7, 9],
          [12, 14],
        ]
      : [
          [2, 7],
          [9, 14],
        ];
  const rows = n === 3 ? [2, 4, 6] : [2, 3, 5, 6];
  for (const [l, r] of spans) {
    for (const [t, b] of spans) {
      p.rect(l, t + 7, r, b + 7, "w");
      if (b === 14) p.rect(l, 21, r, 21, "p");
    }
    for (const h of rows)
      p.rect(l + 7 - h, h, r + 7 - h, h, "y").rect(23 - h, l + h, 23 - h, r + h, n === 3 ? "b" : "g");
  }
  if (n === 3) p.rect(2, 9, 4, 11, "g").rect(7, 14, 9, 16, "b").rect(12, 19, 14, 21, "r");
  else p.rect(2, 9, 7, 14, "g").rect(9, 16, 14, 21, "m");
  return p;
}
function minx(p) {
  p.poly([11, 0, 12, 0, 21, 6, 23, 13, 17, 22, 6, 22, 0, 13, 2, 6]).poly(
    [11, 2, 12, 2, 19, 7, 21, 13, 16, 20, 7, 20, 2, 13, 4, 7],
    "g",
  );
  p.poly([4, 7, 11, 2, 11, 9, 6, 11], "y")
    .poly([21, 13, 18, 7, 13, 11, 15, 18], "r")
    .poly([7, 20, 10, 14, 15, 14, 16, 20], "b")
    .poly([2, 13, 5, 8, 10, 12, 7, 19], "o");
  for (const [x, y, X, Y] of [
    [11, 2, 11, 7],
    [3, 6, 7, 10],
    [20, 6, 15, 10],
    [6, 20, 9, 15],
    [16, 20, 13, 15],
  ])
    p.line(x, y, X, Y, "k", 1);
  p.poly([11, 5, 12, 5, 18, 10, 15, 17, 8, 17, 5, 10]).poly(
    [11, 7, 12, 7, 16, 10, 14, 15, 9, 15, 7, 10],
    "w",
  );
}
const high = ["", "", "g", "b", "r", "o", "g", "b", "y", "r"];
function nx(p, n = 3, c = high[n] || "b") {
  if (n === 2 || n === 3) return refinedCube(p, n);
  const f = ["", "", "m", "u", "l", "a", "m", "u", "a", "l"][n] || "u";
  p.poly([1, 6, 6, 1, 22, 1, 22, 17, 17, 22, 1, 22])
    .poly([3, 6, 7, 3, 19, 3, 16, 6], "y")
    .poly([18, 8, 20, 6, 20, 16, 18, 18], c);
  let N = Math.min(7, n),
    gap = n <= 3 ? 2 : 1,
    start = n === 7 ? 2 : 3,
    end = n === 7 ? 16 : 15,
    sz = end - start + 1,
    off = 5;
  p.rect(start, start + off, end, end + off, "w").rect(start, end + off, end, end + off, "p");
  for (let i = 1; i < N; i++) {
    let a = start + Math.round(((sz + gap) * i) / N) - gap;
    p.rect(a, 7, a + gap - 1, 21)
      .rect(2, a + off, 16, a + off + gap - 1)
      .line(a, 6, a + 3, 3, "k", 1)
      .line(17, a + off, 20, a + off - 3, "k", 1);
  }
  if (n >= 4) {
    p.replace({ y: c });
    if (n >= 5) badge(p, n, "k", 23, 23);
    else p.rect(4, 3, 4, 3).rect(10, 12, 11, 13, f);
  }
  return p;
}
const N = (i) => get(events[i]);
function badgeMode(p, mode) {
  if (mode === "bf")
    p.round(5, 11, 23, 22, ".", 3)
      .rect(5, 14, 23, 16)
      .round(7, 12, 22, 19, "k", 2)
      .rect(9, 19, 13, 20)
      .rect(16, 19, 20, 20)
      .rect(9, 14, 20, 17, "b")
      .rect(10, 17, 12, 18, "b")
      .rect(17, 17, 19, 18, "b")
      .rect(10, 15, 12, 15, "u")
      .rect(14, 17, 15, 19);
  if (mode === "oh") {
    p.stamp(
      "      ...kk...../    .kk.kwkkk.../    .kwkkwkwk.../    .kwkwkwkkk../ ... kwkwkwkwk../.kk..kwkwkwkwk../.kwk.kwkwkwkwk../.kwkkwwwwwwwk../..kwwwwwaaaawk../..kwwwaaaaaawk../...kwaaaaaaak.../....kaaaaaaak.../.....kkkkkkk....",
      8,
      11,
    );
  }
  if (mode === "fm")
    p.line(11, 21, 20, 12, ".", 7)
      .line(11, 21, 20, 12, "k", 5)
      .line(12, 20, 20, 12, "y", 2)
      .line(18, 13, 20, 15, "k", 1)
      .rect(9, 21, 11, 23)
      .rect(11, 20, 12, 21, "a");
  if (mode === "ft")
    p.round(9, 12, 23, 23, ".", 3)
      .round(10, 14, 22, 22, "k", 2)
      .round(12, 16, 20, 20, "o", 2)
      .rect(11, 12, 13, 15)
      .rect(15, 11, 17, 13)
      .rect(19, 12, 20, 14)
      .rect(22, 13, 23, 15);
  return p;
}
function modeIcon(base, mode) {
  let p = new Pixel().paste(N(base), -1, -1, 21);
  if (["555", "666", "777"].includes(base)) p.cut(13, 11, 20, 20);
  badgeMode(p, mode);
  if (/^([4-7])\1\1$/.test(base)) badge(p, base[0], "k", 7, 23);
  return p;
}
for (let n of [3, 2, 4, 5, 6, 7])
  ev(
    "wca",
    String(n).repeat(3),
    "零一二三四五六七"[n] + "阶魔方",
    (p) => nx(p, n),
    [],
    `${n}×${n} ${n}x${n}`,
  );
ev(
  "wca",
  "333bf",
  "三阶盲拧",
  modeIcon("333", "bf"),
  ["o333bf", "3bf", ...Array.from({ length: 7 }, (_, i) => "3bf" + (i + 1))],
  "三盲 BLD",
);
ev("wca", "333fm", "三阶最少步", modeIcon("333", "fm"), [], "FMC");
ev("wca", "333oh", "三阶单手", modeIcon("333", "oh"));
ev("wca", "clock", "魔表", clock);
ev("wca", "minx", "五魔方", minx, ["megaminx"], "五魔 Megaminx");
ev("wca", "pyram", "金字塔", py, [], "Pyraminx");
ev(
  "wca",
  "skewb",
  "斜转",
  (p) => {
    p.poly([1, 6, 6, 1, 22, 1, 22, 17, 17, 22, 1, 22])
      .poly([3, 6, 7, 3, 19, 3, 16, 6], "y")
      .poly([18, 8, 20, 6, 20, 16, 18, 18], "r")
      .rect(3, 8, 15, 20, "g")
      .poly([9, 6, 17, 14, 9, 22, 1, 14])
      .poly([9, 9, 14, 14, 9, 19, 4, 14], "w")
      .line(9, 6, 16, 2, "k", 1)
      .line(17, 14, 21, 9, "k", 1);
  },
  [],
  "Skewb",
);
ev(
  "wca",
  "sq1",
  "SQ-1",
  (p) => {
    p.rect(2, 3, 21, 9)
      .rect(4, 5, 19, 7, "y")
      .rect(9, 5, 10, 7)
      .rect(14, 5, 15, 7)
      .rect(5, 9, 18, 14)
      .rect(7, 10, 16, 13, "r")
      .rect(14, 10, 15, 13)
      .rect(0, 14, 19, 20)
      .rect(2, 16, 17, 18, "g")
      .rect(7, 16, 8, 18)
      .rect(11, 16, 12, 18)
      .rect(13, 16, 17, 18, "b")
      .rect(18, 9, 22, 9)
      .rect(19, 6, 22, 8)
      .rect(19, 15, 20, 18);
  },
  ["sq-1", "SQ-1"],
  "Square-1 斜切",
);
for (let i of [4, 5])
  ev(
    "wca",
    String(i).repeat(3) + "bf",
    (i === 4 ? "四" : "五") + "阶盲拧",
    modeIcon(String(i).repeat(3), "bf"),
    [i + "bf", ...Array.from({ length: 4 }, (_, j) => i + "bf" + (j + 1))],
    (i === 4 ? "四" : "五") + "盲",
  );
ev(
  "wca",
  "333mbf",
  "三阶多盲",
  (p) => {
    p.paste(N("333"), -1, -1, 16).paste(N("333"), 9, 1, 15);
    badgeMode(p, "bf");
  },
  ["3mbf", "3mbf1", "3mbf2", "3mbf3", "3mbf4"],
  "多盲 MBLD",
);
ev("other", "fto", "八面体 FTO", fto);
ev("other", "333mirror", "镜面魔方", (p) => {
  nx(p);
  p.replace({ b: "w", r: "p", g: "s", y: "s" })
    .rect(3, 8, 15, 20, "p")
    .rect(5, 8, 6, 20)
    .rect(12, 8, 13, 20)
    .rect(3, 11, 15, 12)
    .rect(3, 18, 15, 19)
    .rect(7, 13, 11, 15, "s");
  spark(p, 19, 4, "y", 3);
});
ev("other", "333mirroring", "镜面连体", (p) =>
  p.paste(N("333mirror"), 0, 0, 16).paste(N("333mirror").flip(), 8, 8, 16),
);
ev("other", "333clone", "三阶连体", (p) => p.paste(N("333"), 0, 0, 16).paste(N("333").flip(), 8, 8, 16));
ev("other", "333ghost", "鬼魔", (p) =>
  p
    .poly([2, 2, 12, 4, 18, 1, 22, 11, 20, 13, 23, 19, 14, 22, 8, 19, 4, 22, 0, 13, 4, 11])
    .poly([5, 5, 12, 7, 17, 4, 19, 10, 16, 13, 20, 18, 14, 20, 8, 16, 5, 19, 3, 14, 7, 12], "p")
    .trace([5, 3, 10, 14, 21, 18])
    .trace([17, 3, 11, 11, 5, 19])
    .line(4, 11, 20, 9)
    .poly([12, 13, 16, 12, 18, 16], "b"),
);
ev(
  "other",
  "333zongzi",
  "粽子魔方",
  (p) =>
    p
      .poly([10, 1, 14, 1, 22, 14, 22, 17, 12, 22, 10, 22, 1, 16, 1, 13])
      .poly([11, 4, 13, 4, 20, 15, 12, 19, 10, 19, 3, 14], "m")
      .poly([11, 5, 12, 5, 11, 20, 3, 14], "g")
      .rect(10, 5, 12, 20)
      .trace([4, 11, 11, 15, 18, 11])
      .trace([7, 7, 11, 10, 15, 7]),
  ["333Zongzi"],
);
ev("other", "hot_wheels", "风火轮", (p) => {
  p.ring(13, 12, 9.6, "o").ring(13, 12, 5.5, "y");
  for (let a = 0; a < 6; a++)
    p.line(
      13,
      12,
      Math.round(13 + 8 * Math.cos(a * 1.047)),
      Math.round(12 + 8 * Math.sin(a * 1.047)),
      "k",
      1,
    );
  p.disk(13, 12, 2).rect(0, 6, 6, 7, "r").rect(2, 10, 5, 11, "o").rect(0, 14, 4, 15, "r");
});
ev("other", "fisher", "费雪魔方", (p) => {
  nx(p);
  p.rect(3, 8, 15, 20, "o")
    .rect(3, 13, 15, 15, "g")
    .rect(3, 11, 15, 12)
    .rect(3, 16, 15, 17)
    .line(6, 8, 10, 20)
    .line(10, 8, 14, 20);
});
function cog(p, c = "s") {
  for (let i = 0; i < 4; i++) p.rect(9, 1, 14, 5).rect(4, 4, 7, 7).rot();
  return p.ring(11.5, 11.5, 9, c).ring(11.5, 11.5, 5, "w");
}
ev("other", "gear", "齿轮魔方", (p) => {
  cog(p, "y");
  p.box(8, 8, 15, 15, "r", 0, 1).rect(11, 9, 12, 14).rect(9, 11, 14, 12);
});
for (let [key, cn, n] of [
  ["222minx", "二阶五魔", 2],
  ["444minx", "四阶五魔", 4],
  ["555minx", "五阶五魔", 5],
  ["444pyram", "四阶金字塔", 4],
])
  ev("other", key, cn, (p) => badge(p.paste(N(key.slice(3)), 0, 0, 22), n, "k"));
ev("other", "maple_leaf", "枫叶魔方", (p) =>
  p
    .poly([
      11, 0, 15, 6, 18, 4, 17, 10, 22, 8, 21, 13, 23, 14, 16, 19, 12, 18, 12, 23, 10, 23, 10, 18, 6, 19, 0,
      14, 2, 13, 1, 8, 6, 10, 5, 4, 8, 6,
    ])
    .poly([11, 4, 14, 9, 15, 8, 14, 13, 19, 11, 18, 14, 15, 17, 11, 15, 7, 17, 4, 13, 8, 13, 8, 9], "r")
    .line(11, 10, 11, 17),
);
ev("other", "helicopter", "直升机魔方", (p) => {
  nx(p, 2);
  p.rect(3, 8, 15, 20, "m").line(3, 8, 15, 20).line(15, 8, 3, 20).ring(9, 14, 4, "y", 1);
});
ev("other", "redi", "Redi 魔方", (p) => {
  nx(p);
  p.rect(3, 8, 15, 20, "w")
    .poly([3, 8, 9, 8, 3, 14], "r")
    .poly([15, 14, 15, 20, 9, 20], "b")
    .line(3, 14, 9, 8)
    .line(9, 20, 15, 14)
    .line(9, 8, 15, 14)
    .line(3, 14, 9, 20)
    .rect(8, 13, 10, 15, "g");
});
for (let n of [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 21])
  ev("other", n > 9 ? n + "level" : String(n).repeat(3), n + " 阶魔方", (p) => nx(p, n));
for (let key of ["133", "223", "233", "334", "335", "336", "337"])
  ev("other", key, key.split("").join("×") + " 魔方", (p) => {
    const [w, d, h] = key.split("").map(Number);
    let u = Math.min(5, Math.floor(17 / h)),
      x = 2,
      y = Math.floor((24 - u * w + 3) / 2),
      X = x + u * h,
      Y = y + u * w;
    p.poly([x, y, x + 4, y - 4, X + 4, y - 4, X + 4, Y - 4, X, Y, x, Y]);
    for (let i = 0; i < h; i++) {
      p.line(x + 2 + i * u, y - 1, x + 4 + i * u, y - 3, "y", 1);
      for (let j = 0; j < w; j++)
        p.rect(
          x + i * u + 1,
          y + j * u + 1,
          x + (i + 1) * u - 1,
          y + (j + 1) * u - 1,
          j === w - 1 ? "b" : "w",
        );
    }
    for (let j = 0; j < w; j++) p.line(X + 1, y + 1 + j * u, X + 3, y - 1 + j * u, "g", 1);
    if (d === 3) p.line(x + 3, y - 2, X + 2, y - 2, "y", 1);
    if (h >= 4) badge(p, h, "k");
  });
ev("other", "333mini", "迷你三阶", (p) => {
  p.paste(N("333"), 3, 4, 17);
  spark(p, 19, 4, "y");
});
for (let [m, suffix] of [
  ["bf", "盲拧"],
  ["oh", "单手"],
  ["fm", "最少步"],
])
  for (let n of [
    "222",
    "444",
    "555",
    "666",
    "777",
    "pyram",
    "skewb",
    "minx",
    "clock",
    "sq1",
    ...(m === "oh" ? ["333mini"] : []),
  ]) {
    if (
      (m === "bf" && ["444", "555"].includes(n)) ||
      (m === "fm" && !["pyram", "skewb", "clock", "222"].includes(n))
    )
      continue;
    ev(
      "modes",
      n + (/^\d{3}$/.test(n) ? "" : "_") + m,
      icons.get(events[n]).label.replace(/阶魔方/, "阶") + suffix,
      modeIcon(n, m),
    );
  }
for (let n of ["333", "444", "555"])
  ev("modes", n + "bf_oh", n[0] + " 阶单手盲拧", (p) => {
    p.paste(N(n + "bf"), 0, 0, 19);
    badgeMode(p, "oh");
    badge(p, n[0], "k", 7, 23);
  });
ev("modes", "333ft", "三阶脚拧", modeIcon("333", "ft"));
ev(
  "modes",
  "333mbf_unlimited",
  "无限多盲",
  (p) => {
    p.paste(N("333mbf"), 0, 0, 22).cut(0, 14, 15, 23).ring(5, 18, 4.2, "w", 2).ring(12, 18, 4.2, "w", 2);
  },
  ["333mbf-unlimited"],
);
ev("modes", "333mbo", "旧制多盲", (p) => badge(p.paste(N("333mbf"), 0, 0, 22), "O", "o", 7, 23));
for (let id of ["magic", "mmagic"])
  ev("other", id, id === "magic" ? "魔板" : "大师魔板", (p) => {
    let s = id === "magic" ? 5 : 4,
      x = id === "magic" ? 2 : 0;
    for (let i = 0; i < (id === "magic" ? 4 : 6); i++)
      for (let j = 0; j < 2; j++)
        p.box(i * s + x, 7 + j * s, i * s + x + s - 1, 6 + (j + 1) * s, (i + j) % 2 ? "r" : "y", 0, 1);
  });
for (let mode of ["", "oh_"])
  for (let n of [5, 10, 15, 20])
    ev("relay", "333" + mode + "multiple" + n, "三阶" + (mode ? "单手" : "") + " " + n + " 次连拧", (p) => {
      p.paste(N(mode ? "333oh" : "333"), 0, 0, 20);
      badge(p, n, mode ? "o" : "b", n === 5 ? 8 : 12, 23);
      p.trace([19, 9, 22, 6, 19, 3], "g", 1).rect(15, 6, 21, 6, "g");
    });
for (let [id, cn, mark, als] of [
  ["2345relay", "二至五阶接力", "25"],
  ["2345oh_relay", "二至五阶单手接力", "25"],
  ["2_7relay", "正阶连拧", "27", ["2-7relay"]],
  ["2_7oh_relay", "正阶单手连拧", "27"],
  ["345relay_bf", "三至五阶盲拧接力", "35"],
  ["345oh_relay_bf", "三至五阶单手盲拧接力", "35"],
  ["alien_relay", "异形连拧", "", ["alien-relay"]],
  ["alien_oh_relay", "异形单手连拧", ""],
  ["27alien_relay", "全项目连拧", "+"],
  ["27alien_oh_relay", "全项目单手连拧", "+"],
]) {
  ev(
    "relay",
    id,
    cn,
    (p) => {
      let alien = id.includes("alien");
      p.paste(N(alien ? "pyram" : "222"), -1, 0, 13).paste(N(alien ? "minx" : "333"), 11, 0, 13);
      p.trace([7, 6, 15, 6, 12, 3], "k").line(15, 6, 12, 9);
      if (id.includes("bf")) badgeMode(p, "bf");
      if (id.includes("oh")) badgeMode(p, "oh");
      if (!id.includes("bf") && !id.includes("oh"))
        p.trace([20, 13, 20, 17, 12, 17, 15, 14], "g").line(12, 17, 15, 20, "g");
      if (mark) badge(p, mark, "k", 10, 23);
    },
    als,
  );
}
for (let [id, cn, txt] of [
  ["digit", "数字记忆", "01"],
  ["digit_num", "数字串记忆", "19"],
  ["digit_uppercase", "字母记忆", "AB"],
  ["digit_num_uppercase", "数字字母记忆", "A7"],
])
  ev("puzzle", id, cn, (p) =>
    p.box(1, 3, 22, 20, "w", 2).text(txt[0], 5, 7, "k", 2).text(txt[1], 13, 7, "b", 2),
  );
ev("puzzle", "puke", "扑克牌记忆", (p) =>
  p
    .box(2, 1, 15, 19, "b", 2)
    .box(7, 4, 21, 22, "w", 2)
    .text("A", 10, 7)
    .stamp(" rr rr /rrrrrrr/rrrrrrr/ rrrrr /  rrr  /   r   ", 11, 13),
);
for (let [i, key] of ["very_easy", "easy", "moderate", "advanced", "hard", "master"].entries())
  ev("puzzle", "sudoku_" + key, "数独 · " + ["入门", "简单", "中等", "进阶", "困难", "大师"][i], (p) => {
    p.box(1, 1, 21, 21, "w", 1, 1);
    for (let a of [8, 14]) p.rect(a, 2, a, 20).rect(2, a, 20, a);
    p.text(3, 3, 3, "b").text(7, 10, 9).text(9, 3, 15, "g");
    badge(p, i + 1, ["g", "g", "b", "o", "r", "v"][i]);
  });
for (let n of [8, 15, 24, 35, 48, 63, 80])
  ev("puzzle", n + "puzzle", n + " 数码", (p) => {
    for (let i = 0; i < 8; i++) {
      let x = 1 + (i % 3) * 7,
        y = 1 + Math.floor(i / 3) * 7;
      p.box(x, y, x + 6, y + 6, ["w", "y", "b", "g", "w", "w", "w", "r"][i], 0, 1);
    }
    badge(p, n, "k");
  });
ev("puzzle", "jhh", "聚宝浩浩", (p) =>
  p
    .box(2, 6, 21, 21, "o", 2)
    .box(2, 4, 21, 13, "y", 3)
    .rect(6, 6, 7, 19)
    .rect(16, 6, 17, 19)
    .box(9, 10, 14, 16, "g", 1, 1),
);
ev("puzzle", "o_cola", "可乐", (p) =>
  p
    .box(5, 1, 18, 22, "r", 2)
    .rect(7, 3, 16, 5, "s")
    .rect(7, 18, 16, 20, "s")
    .trace([7, 14, 10, 11, 13, 11, 15, 9], "w")
    .rect(8, 7, 9, 9, "l"),
);
export { cog, N };
