import { icons, Pixel, events } from "./grid.mjs";
import "./map.mjs";

function mini(id, draw) {
  let it = icons.get(id),
    p = new Pixel();
  draw(p);
  if (p.z.some((r, y) => r.some((c, x) => c !== "." && (x > 15 || y > 15)))) throw Error(id);
  it.compact = p.paths();
  return p;
}
function ev(s, fn) {
  return mini(events[s], fn);
}
mini("home", (p) =>
  p
    .poly([0, 7, 7, 0, 8, 0, 15, 7, 15, 8, 13, 8, 13, 15, 2, 15, 2, 8, 0, 8])
    .rect(11, 2, 12, 5)
    .poly([2, 7, 7, 2, 8, 2, 13, 7], "r")
    .rect(4, 9, 11, 13, "w")
    .rect(6, 10, 9, 15)
    .rect(7, 11, 8, 15, "b")
    .rect(6, 4, 7, 4, "l"),
);
mini("book", (p) =>
  p
    .stamp(
      " kkkkk    kkkkk / kwwwkkkkkwwrrk / kwwwwwkkwwwrrk / kwkkkwkkwwwrrk / kwwwwwkkwwwrrk / kwkkkwkkwwwwwwk/ kwwwwwkkwkkkwk / kwkkwwkkwwwwwk / kwwwwwkkwwkkwk / kppppwkkwppppk / kkkkkwkkwkkkkk /     kkkkkk     /       kk       ",
      0,
      2,
    )
    .dot(15, 7, ".")
    .dot(14, 7, "k"),
);
mini("trophy", (p) =>
  p.stamp(
    "  kkkkkkkkkkkk  /  kyyyyyyyyyyk  /kkkyayyyyyyoykkk/kwkyayyyyyyoykwk/kwkyyyywwyyoykwk/kwkyyywwwwyoykwk/ kkyyyywwyyoykk /  kkyyyyyyoykk  /    kyyyyyyk    /     kkkkkk     /       kk       /       kk       /     kkkkkk     /    kyyyyyyk    /   kkkkkkkkkk   ",
  ),
);
mini("stats", (p) => {
  for (let [x, y, c] of [
    [1, 10, "g"],
    [6, 7, "b"],
    [11, 4, "y"],
  ])
    p.box(x, y, x + 3, 14, c, 0, 1);
  p.rect(0, 14, 15, 14).trace([1, 7, 5, 3, 8, 3, 10, 1], "k", 1);
});
mini("tools", (p) =>
  p
    .box(5, 1, 10, 5, "w", 1, 1)
    .box(0, 4, 15, 14, "r", 1, 1)
    .rect(1, 5, 14, 7, "o")
    .rect(1, 5, 14, 5, "a")
    .rect(1, 8, 14, 8)
    .box(6, 7, 9, 10, "y", 0, 1),
);
mini("apps", (p) => {
  for (let [x, y, c] of [
    [1, 1, "b"],
    [9, 1, "y"],
    [1, 9, "r"],
    [9, 9, "g"],
  ])
    p.box(x, y, x + 5, y + 5, c, 0, 1).rect(x + 1, y + 1, x + 3, y + 1, "w");
});
mini("timer", (p) =>
  p
    .rect(5, 0, 10, 1)
    .rect(7, 2, 8, 3)
    .line(12, 5, 14, 3)
    .ring(7.5, 9, 7, "w", 1.6)
    .poly([8, 4, 12, 7, 8, 10], "b")
    .line(8, 9, 11, 6, "k", 1)
    .rect(7, 8, 8, 9),
);
function smallCube(p, n = 3, c = "y", front = "w", side = "b") {
  p.poly([0, 4, 4, 0, 15, 0, 15, 11, 11, 15, 0, 15])
    .poly([2, 3, 4, 1, 13, 1, 11, 3], c)
    .poly([12, 5, 14, 3, 14, 11, 12, 13], side)
    .rect(1, 5, 10, 14, front);
  if (n === 2)
    p.rect(5, 5, 6, 14)
      .rect(1, 9, 10, 10)
      .line(6, 3, 8, 1, "k", 1)
      .rect(4, 2, 12, 2)
      .line(12, 9, 14, 7, "k", 1)
      .rect(13, 4, 13, 12);
  if (n === 3 || n > 4) {
    for (let x of [4, 7])
      p.rect(x, 5, x, 14)
        .rect(1, x + 4, 10, x + 4)
        .line(x, 3, x + 2, 1, "k", 1)
        .line(12, x + 4, 14, x + 2, "k", 1);
    p.rect(4, 2, 12, 2).rect(13, 4, 13, 12);
  }
  if (n === 4)
    for (let x of [3, 5, 8])
      p.rect(x, 5, x, 14)
        .rect(1, x + 4, 10, x + 4)
        .line(x, 3, x + 2, 1, "k", 1)
        .line(12, x + 4, 14, x + 2, "k", 1);
  if (n > 4) p.cut(8, 7, 15, 15).round(9, 8, 15, 15, "k", 1).text(n, 11, 10, "w");
  return p;
}
mini("two-solver", (p) => smallCube(p, 2, "g", "w", "m"));
mini("f2l", (p) =>
  p
    .stamp("  kkk  /kkooook/kkaakok/kaakook/kaakook/ kkkok /   kk  ", 9, 0)
    .stamp("  kkk  /kkwwwkk/kwkkkwk/kwwkpsk/kwwkpsk/ kkkpk /   kk  ", 0, 9)
    .rect(2, 2, 2, 6, "g")
    .rect(0, 4, 4, 4, "g")
    .trace([13, 10, 13, 13, 10, 13, 12, 11], "k", 1),
);
mini("team-match", (p) =>
  p
    .box(1, 2, 5, 6, "b", 0, 1)
    .box(1, 10, 5, 14, "r", 0, 1)
    .trace([6, 4, 8, 4, 8, 12, 6, 12], "k", 1)
    .rect(8, 8, 11, 8)
    .box(10, 6, 14, 10, "y", 0, 1),
);
mini("pk", (p) =>
  p
    .box(0, 2, 15, 13, "w", 1, 1)
    .rect(1, 3, 5, 4, "b")
    .rect(10, 3, 14, 4, "r")
    .text(1, 2, 6)
    .text(2, 11, 6)
    .poly([8, 1, 10, 1, 8, 7, 10, 7, 5, 14, 7, 8, 5, 8], "o"),
);
mini("player-card", (p) =>
  p
    .box(0, 2, 15, 13, "w", 1, 1)
    .rect(1, 3, 14, 5, "b")
    .disk(5, 8, 1.5)
    .round(2, 10, 8, 12, "k", 1)
    .rect(10, 7, 13, 8)
    .rect(10, 10, 12, 10, "g"),
);
ev("222", (p) => smallCube(p, 2, "y", "w", "g").rect(1, 5, 4, 8, "g").rect(7, 11, 10, 14, "m"));
ev("333", (p) => smallCube(p).rect(1, 5, 3, 7, "g").rect(5, 9, 6, 10, "b").rect(8, 12, 10, 14, "r"));
for (let n of [4, 5, 6, 7])
  ev(String(n).repeat(3), (p) => smallCube(p, n, "....rogb"[n], "w", "....rogb"[n]));
function tiny(p, x, y, c) {
  p.box(x, y, x + 8, y + 8, "w", 0, 1)
    .rect(x + 1, y + 1, x + 7, y + 2, c)
    .rect(x, y + 3, x + 8, y + 3)
    .rect(x + 3, y + 1, x + 3, y + 7)
    .rect(x + 6, y + 1, x + 6, y + 7)
    .rect(x, y + 6, x + 8, y + 6);
  return p;
}
for (let n of ["333bf", "444bf", "555bf", "333mbf"])
  ev(n, (p) => {
    if (n === "333mbf") {
      tiny(p, 0, 1, "g");
      tiny(p, 7, 0, "y");
    } else {
      tiny(p, 1, 1, { "333bf": "y", "444bf": "r", "555bf": "o" }[n]);
      p.text(n[0], 11, 2);
    }
    p.stamp(
      "  kkkkkkkkkkkk  /kkkbbbbbbbbbbkkk/kkkbuubbbbbubkkk/  kbbbbkkbbbbk  /   kbbk  kbbk   /    kk    kk    ",
      0,
      9,
    );
  });
ev("333fm", (p) => {
  tiny(p, 1, 1, "y");
  p.line(6, 13, 13, 6, "k", 5).line(6, 13, 13, 6, "y", 1).rect(4, 14, 5, 15);
});
ev("333oh", (p) => {
  tiny(p, 0, 1, "y");
  p.stamp("    k    /  kkwkk  /  kwkwkk /  kwkwkwk/kkkwkwkwk/kwkwwwwwk/ kwwwwwwk/  kwaaawk/   kkkkk ", 7, 7);
});
ev("clock", (p) => {
  p.box(0, 0, 15, 15, "b", 3, 1);
  for (let x of [3, 8, 12]) for (let y of [3, 8, 12]) p.disk(x, y, 1.7, "w").dot(x, y);
  for (let x of [5, 10]) for (let y of [5, 10]) p.dot(x, y, "y");
});
ev("minx", (p) =>
  p
    .poly([7, 0, 8, 0, 14, 4, 15, 10, 11, 15, 4, 15, 0, 10, 1, 4])
    .poly([7, 1, 8, 1, 13, 5, 14, 9, 10, 14, 5, 14, 1, 9, 2, 5], "g")
    .poly([2, 4, 7, 1, 7, 7], "y")
    .poly([9, 8, 13, 5, 14, 9, 10, 14], "r")
    .poly([5, 14, 8, 8, 10, 14], "b")
    .poly([7, 3, 12, 7, 10, 11, 5, 11, 3, 7])
    .poly([7, 5, 10, 7, 9, 10, 6, 10, 5, 7], "w")
    .line(7, 1, 7, 4, "k", 1)
    .line(2, 5, 5, 7, "k", 1)
    .line(13, 5, 10, 7, "k", 1)
    .line(10, 11, 11, 14, "k", 1)
    .line(5, 11, 4, 14, "k", 1),
);
ev("pyram", (p) =>
  p
    .poly([7, 0, 8, 0, 15, 14, 0, 14])
    .poly([7, 3, 8, 3, 13, 13, 2, 13], "g")
    .poly([8, 4, 13, 13, 8, 13], "b")
    .rect(5, 5, 10, 5)
    .rect(3, 9, 12, 9)
    .line(5, 5, 9, 13, "k", 1)
    .line(10, 5, 6, 13, "k", 1)
    .line(3, 9, 5, 13, "k", 1)
    .line(12, 9, 10, 13, "k", 1)
    .rect(7, 3, 8, 4, "y"),
);
ev("skewb", (p) =>
  smallCube(p, 1, "y", "g", "r").poly([0, 9, 5, 4, 11, 9, 5, 15]).poly([2, 9, 5, 6, 9, 9, 5, 13], "w"),
);
ev("sq1", (p) =>
  p
    .box(1, 2, 14, 6, "y", 0, 1)
    .rect(5, 3, 5, 5)
    .rect(9, 3, 9, 5)
    .box(3, 6, 13, 9, "r", 0, 1)
    .rect(10, 6, 10, 9)
    .box(0, 9, 12, 13, "g", 0, 1)
    .rect(4, 10, 4, 12)
    .rect(8, 10, 8, 12)
    .rect(9, 10, 11, 12, "b"),
);
