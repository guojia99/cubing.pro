const colors = {
  k: "#102942",
  s: "#a9c6ea",
  p: "#e1eeff",
  w: "#ffffff",
  b: "#1c60e9",
  u: "#88c9ff",
  g: "#00b16a",
  m: "#7de1b5",
  r: "#f33b3f",
  l: "#ff9a8c",
  o: "#ff791e",
  y: "#ffca08",
  a: "#ffea8e",
  v: "#875eea",
  d: "#5276a3",
};
const night = {
  ...colors,
  k: "#e4efff",
  s: "#42628c",
  p: "#233e60",
  w: "#12253e",
  b: "#5799ff",
  u: "#2d64b6",
  g: "#10c984",
  m: "#287d65",
  r: "#ff5e62",
  l: "#9a4852",
  o: "#ff8d36",
  y: "#ffcd27",
  a: "#826426",
  v: "#b294ff",
  d: "#8caee1",
};
const font = {
  0: "75557",
  1: "26227",
  2: "71747",
  3: "71717",
  4: "55711",
  5: "74717",
  6: "74757",
  7: "71122",
  8: "75757",
  9: "75717",
  A: "25755",
  B: "65656",
  C: "74447",
  D: "65556",
  E: "74647",
  F: "74644",
  G: "74557",
  H: "55755",
  I: "72227",
  J: "11152",
  K: "55655",
  L: "44447",
  M: "57555",
  N: "57775",
  O: "75557",
  P: "75744",
  Q: "75573",
  R: "65655",
  S: "74717",
  T: "72222",
  U: "55557",
  V: "55552",
  W: "55575",
  X: "55255",
  Y: "55222",
  Z: "71247",
  "+": "02720",
  "-": "00700",
  "?": "61202",
  "!": "22202",
  "%": "51245",
  "/": "11244",
  " ": "00000",
  "=": "07070",
  ":": "02020",
  "*": "05250",
};
class Pixel {
  constructor(from) {
    this.z = from ? from.z.map((row) => row.slice()) : Array.from({ length: 24 }, () => Array(24).fill("."));
  }
  clone() {
    return new Pixel(this);
  }
  dot(x, y, c = "k") {
    if (x >= 0 && x < 24 && y >= 0 && y < 24) {
      if (c !== "." && !colors[c]) throw Error("color " + c);
      this.z[y][x] = c;
    }
    return this;
  }
  rect(x, y, X, Y, c = "k") {
    for (let j = y; j <= Y; j++) for (let i = x; i <= X; i++) this.dot(i, j, c);
    return this;
  }
  cut(x, y, X, Y) {
    return this.rect(x, y, X, Y, ".");
  }
  round(x, y, X, Y, c = "k", r = 2) {
    for (let j = y; j <= Y; j++) {
      const i = Math.max(0, r - Math.min(j - y, Y - j));
      this.rect(x + i, j, X - i, j, c);
    }
    return this;
  }
  box(x, y, X, Y, c = ".", r = 2, t = 2, k = "k") {
    return this.round(x, y, X, Y, k, r).round(x + t, y + t, X - t, Y - t, c, Math.max(0, r - t + 1));
  }
  line(x, y, X, Y, c = "k", t = 2) {
    let len = Math.max(Math.abs(X - x), Math.abs(Y - y)) || 1;
    const a = Math.floor((t - 1) / 2),
      b = t - a - 1;
    for (let i = 0; i <= len; i++) {
      const px = Math.round(x + ((X - x) * i) / len),
        py = Math.round(y + ((Y - y) * i) / len);
      this.rect(px - a, py - a, px + b, py + b, c);
    }
    return this;
  }
  trace(q, c = "k", t = 2) {
    for (let i = 2; i < q.length; i += 2) this.line(q[i - 2], q[i - 1], q[i], q[i + 1], c, t);
    return this;
  }
  poly(q, c = "k") {
    for (let j = 0; j < 24; j++) {
      let a = [];
      for (let n = 0; n < q.length; n += 2) {
        let h = (n + 2) % q.length,
          y = q[n + 1],
          Y = q[h + 1];
        if (j >= y != j >= Y) a.push(q[n] + ((j - y) * (q[h] - q[n])) / (Y - y));
      }
      a.sort((a, b) => a - b);
      for (let i = 0; i < a.length; i += 2) this.rect(Math.ceil(a[i]), j, Math.floor(a[i + 1]), j, c);
    }
    return this.trace(q.concat(q.slice(0, 2)), c, 1);
  }
  disk(x, y, r, c = "k", h = r) {
    for (let j = Math.floor(y - h); j <= Math.ceil(y + h); j++)
      for (let i = Math.floor(x - r); i <= Math.ceil(x + r); i++)
        if (((i - x) / r) ** 2 + ((j - y) / h) ** 2 <= 1.00001) this.dot(i, j, c);
    return this;
  }
  ring(x, y, r, c = ".", t = 2, k = "k", h = r) {
    return this.disk(x, y, r, k, h).disk(x, y, r - t, c, h - t);
  }
  text(s, x, y, c = "k", scale = 1) {
    for (const ch of String(s)) {
      if (!font[ch]) throw Error("font " + ch);
      [...font[ch]].forEach((n, i) => {
        for (let j = 0; j < 3; j++)
          if (+n & (4 >> j))
            this.rect(x + j * scale, y + i * scale, x + j * scale + scale - 1, y + i * scale + scale - 1, c);
      });
      x += scale * 4;
    }
    return this;
  }
  stamp(lines, x = 0, y = 0) {
    (typeof lines === "string" ? lines.split("/") : lines).forEach((s, j) =>
      [...s].forEach((c, i) => {
        if (c !== " ") this.dot(i + x, j + y, c);
      }),
    );
    return this;
  }
  paste(other, x = 0, y = 0, w = 24, h = w) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        let c = other.z[Math.floor(((j + 0.5) * 24) / h)][Math.floor(((i + 0.5) * 24) / w)];
        if (c !== ".") this.dot(x + i, y + j, c);
      }
    return this;
  }
  flip(axis = "x") {
    if (axis === "x") this.z.forEach((row) => row.reverse());
    else this.z.reverse();
    return this;
  }
  rot(n = 1) {
    while (n-- > 0) this.z = this.z[0].map((_, i) => this.z.map((row) => row[i]).reverse());
    return this;
  }
  replace(dict) {
    this.z = this.z.map((row) => row.map((c) => dict[c] || c));
    return this;
  }
  paths() {
    let paths = {},
      done = new Set();
    for (let y = 0; y < 24; y++)
      for (let x = 0; x < 24; x++) {
        let c = this.z[y][x];
        if (c === "." || done.has(y * 24 + x)) continue;
        let w = 1,
          h = 1;
        while (x + w < 24 && this.z[y][x + w] === c && !done.has(y * 24 + x + w)) w++;
        outer: for (; y + h < 24; h++)
          for (let i = 0; i < w; i++)
            if (this.z[y + h][x + i] !== c || done.has((y + h) * 24 + x + i)) break outer;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) done.add((y + j) * 24 + x + i);
        paths[c] = (paths[c] || "") + `M${x} ${y}h${w}v${h}h-${w}Z`;
      }
    return paths;
  }
}
const groups = {
  main: "主导航与快捷入口",
  study: "公式与练习",
  wca: "WCA 比赛项目",
  comp: "赛事与成绩",
  metric: "统计与榜单",
  social: "用户与社区",
  admin: "主办与管理",
  tool: "工具与设置",
  file: "文件与分享",
  media: "计时与播放",
  nav: "页面与导航",
  edit: "编辑与列表",
  state: "状态与提示",
  other: "异形与高阶",
  modes: "群赛拓展项目",
  relay: "连拧与接力",
  puzzle: "记忆与益智",
};
const icons = new Map(),
  aliases = {},
  routes = {},
  events = {},
  custom = {};
function get(id) {
  if (!icons.has(id)) throw Error("icon " + id);
  return icons.get(id).pic.clone();
}
function add(group, id, label, draw, imports = "", keywords = "") {
  if (icons.has(id) || !groups[group]) throw Error("id " + id);
  let pic = draw instanceof Pixel ? draw : new Pixel();
  if (typeof draw === "function") draw(pic);
  const data = pic.paths();
  if (!Object.keys(data).length) throw Error("blank " + id);
  icons.set(id, { id, label, group, keywords, data, pic });
  alias(id, imports);
  return pic;
}
function alias(id, str) {
  if (str)
    for (const k of str.split(/ +/).filter(Boolean)) {
      if (aliases[k] && aliases[k] !== id) throw Error("import " + k);
      aliases[k] = id;
    }
}
function set(g) {
  return (...a) => add(g, ...a);
}
const spark = (p, x, y, c = "y", size = 2) =>
  p.rect(x, y - size, x + 1, y + size + 1, c).rect(x - size, y, x + 1 + size, y + 1, c);
const check = (p, x, y, c = "g", t = 2) => p.trace([x, y, x + 3, y + 3, x + 10, y - 4], c, t);
function badge(p, s, c = "b", x = 23, y = 23) {
  s = String(s);
  let w = s.length * 4 + 2;
  p.round(x - w - 1, y - 9, x + 1, y + 1, ".", 2)
    .round(x - w, y - 8, x, y, "k", 1)
    .text(s, x - w + 2, y - 6, "w");
  if (c !== "k") p.rect(x - w + 1, y - 8, x - 1, y - 8, c);
  return p;
}
export {
  colors,
  night,
  groups,
  Pixel,
  icons,
  aliases,
  routes,
  custom,
  events,
  get,
  add,
  set,
  alias,
  spark,
  check,
  badge,
};
