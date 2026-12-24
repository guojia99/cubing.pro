import { set, get, spark } from "./grid.mjs";

const main = set("main"),
  study = set("study");
main("home", "首页", (p) =>
  p
    .rect(4, 9, 19, 21)
    .poly([1, 10, 10, 1, 13, 1, 22, 10, 22, 12, 1, 12])
    .rect(16, 3, 19, 8)
    .rect(6, 11, 17, 19, "w")
    .poly([4, 10, 11, 3, 12, 3, 19, 10], "r")
    .rect(2, 11, 21, 12)
    .rect(9, 14, 14, 21)
    .rect(11, 16, 12, 21, "b")
    .rect(6, 18, 8, 19, "p")
    .rect(15, 18, 17, 19, "p")
    .rect(10, 6, 13, 7, "l")
    .rect(15, 8, 16, 9, "l"),
);
main(
  "book",
  "公式库",
  (p) =>
    p
      .rect(1, 3, 8, 19)
      .rect(3, 2, 8, 3)
      .rect(8, 4, 10, 20)
      .rect(10, 5, 13, 21)
      .rect(13, 4, 15, 20)
      .rect(15, 2, 20, 19)
      .rect(15, 3, 22, 19)
      .rect(3, 5, 8, 17, "w")
      .rect(8, 6, 10, 18, "w")
      .rect(13, 6, 15, 18, "w")
      .rect(15, 5, 20, 17, "w")
      .rect(3, 16, 8, 17, "p")
      .rect(15, 16, 20, 17, "p")
      .rect(5, 8, 8, 9)
      .rect(5, 12, 8, 13)
      .rect(15, 13, 18, 14)
      .rect(15, 3, 18, 10, "r")
      .cut(16, 10, 17, 10)
      .rect(15, 3, 18, 4, "l"),
  "FiBookOpen ReadOutlined",
  "算法 algs OLL PLL",
);
function trophy(p) {
  p.box(0, 5, 23, 12, "w", 2)
    .rect(3, 12, 20, 13)
    .rect(10, 15, 13, 19)
    .rect(6, 19, 17, 22)
    .rect(8, 18, 15, 20)
    .rect(8, 20, 15, 20, "y");
  p.rect(4, 1, 19, 10)
    .rect(5, 9, 18, 12)
    .rect(7, 12, 16, 14)
    .rect(9, 14, 14, 15)
    .rect(6, 3, 17, 10, "y")
    .rect(7, 10, 16, 11, "y")
    .rect(9, 12, 14, 13, "o")
    .rect(7, 4, 8, 7, "a")
    .rect(16, 3, 17, 10, "o");
  spark(p, 11, 7, "w", 2);
}
main("trophy", "线上群赛", trophy, "TrophyOutlined", "冠军 奖杯");
main(
  "stats",
  "WCA 数据",
  (p) => {
    for (const [x, y, c] of [
      [2, 13, "g"],
      [9, 9, "b"],
      [16, 5, "y"],
    ])
      p.box(x, y, x + 5, 21, c, 0, 1).rect(x + 1, y + 1, x + 4, y + 2, { g: "m", b: "u", y: "a" }[c]);
    p.rect(1, 20, 22, 21).trace([2, 9, 7, 4, 11, 4, 14, 1]);
  },
  "LuChartColumnIncreasing",
  "世界魔方协会 统计",
);
main(
  "tools",
  "工具箱",
  (p) =>
    p
      .box(7, 2, 16, 8, "w", 1)
      .box(1, 6, 22, 21, "r", 2)
      .rect(3, 8, 20, 11, "o")
      .rect(3, 8, 20, 8, "a")
      .rect(2, 12, 21, 13)
      .box(9, 11, 14, 16, "y", 0, 1)
      .rect(5, 16, 6, 18, "l"),
  "",
  "工具集",
);
main(
  "apps",
  "更多功能",
  (p) => {
    for (const [x, y, c, l] of [
      [2, 2, "b", "u"],
      [13, 2, "y", "a"],
      [2, 13, "r", "l"],
      [13, 13, "g", "m"],
    ])
      p.box(x, y, x + 8, y + 8, c, 1).rect(x + 2, y + 2, x + 5, y + 3, l);
  },
  "FiGrid AppstoreOutlined",
  "全部项目 应用",
);
function timer(p) {
  p.rect(8, 0, 15, 1)
    .rect(10, 2, 13, 4)
    .line(18, 6, 20, 4, "k", 3)
    .ring(11.5, 13, 10, "w")
    .rect(6, 18, 17, 18, "p")
    .rect(8, 19, 15, 20, "p")
    .poly([12, 6, 15, 6, 18, 9, 18, 12, 12, 12], "b")
    .line(12, 12, 16, 8)
    .round(10, 11, 13, 14, "k", 1)
    .rect(5, 12, 6, 13, "s")
    .rect(11, 18, 12, 19, "s");
}
main("timer", "自由计时", timer, "LuTimer", "秒表 timer 练习");
function cubeFace(p, n = 2, top = "g", face = "w", side = "m") {
  p.poly([1, 6, 6, 1, 22, 1, 22, 17, 17, 22, 1, 22]);
  p.poly([3, 6, 7, 3, 19, 3, 16, 6], top)
    .poly([18, 8, 20, 6, 20, 16, 18, 18], side)
    .rect(3, 8, 15, 20, face)
    .rect(3, 19, 15, 20, "p");
  if (n === 2)
    p.rect(9, 7, 10, 21)
      .rect(2, 13, 16, 14)
      .trace([9, 6, 12, 3], "k", 2)
      .line(4, 5, 18, 5, "k", 1)
      .line(17, 14, 20, 11)
      .line(19, 6, 19, 17, "k", 1);
  if (n === 3) {
    for (let i of [6, 11]) p.rect(i, 7, i + 1, 21).line(i, 6, i + 3, 3);
    for (let y of [11, 16]) p.rect(2, y, 16, y + 1).line(17, y, 20, y - 3);
    p.rect(5, 5, 18, 5).rect(19, 6, 19, 17);
  }
  return p;
}
main("two-solver", "二阶求解", (p) => cubeFace(p), "", "2x2 二阶求解器");
function miniCube(p, x, y, c = "o", f = "w", s = "p") {
  p.stamp(
    "    kkk    /  kkCCCkk  /kkCCCCCCCkk/kFkCCCCSkSk/kFFkkCkkSSk/kFFFFkSSSSk/kFFFFkSSSSk/kFFFFkSSSSk/ kkFFkSSkk /   kkkkk   /     k     "
      .replaceAll("C", c)
      .replaceAll("F", f)
      .replaceAll("S", s),
    x,
    y,
  );
  return p;
}
main(
  "f2l",
  "F2L 求解",
  (p) => {
    miniCube(p, 12, 0, "o", "a", "o");
    miniCube(p, 1, 12, "p", "w", "s");
    p.trace([20, 14, 20, 18, 15, 18]).trace([17, 16, 15, 18, 17, 20]);
    p.rect(3, 4, 4, 9, "g").rect(1, 6, 6, 7, "g");
  },
  "",
  "三阶 前两层 配对",
);
main(
  "team-match",
  "团体赛",
  (p) =>
    p
      .box(1, 3, 7, 8, "b", 1, 1)
      .box(1, 15, 7, 20, "r", 1, 1)
      .trace([8, 5, 11, 5, 11, 17, 8, 17])
      .rect(12, 11, 16, 12)
      .box(15, 8, 22, 15, "y", 1, 1)
      .rect(17, 10, 19, 11, "a"),
  "ProjectOutlined",
  "对阵 淘汰赛 赛程",
);
main(
  "pk",
  "PK 计时",
  (p) => {
    p.box(1, 3, 22, 20, "p", 3)
      .rect(3, 6, 20, 17, "w")
      .rect(3, 5, 9, 6, "b")
      .rect(14, 5, 20, 6, "r")
      .text("1", 5, 10)
      .text("2", 16, 10)
      .poly([12, 1, 15, 1, 12, 10, 15, 10, 9, 22, 11, 13, 8, 13], "o");
  },
  "",
  "对战 双人",
);
main(
  "player-card",
  "选手小卡",
  (p) =>
    p
      .box(1, 3, 22, 20, "w", 2)
      .rect(3, 5, 20, 7, "b")
      .rect(3, 17, 20, 18, "p")
      .disk(7.5, 11, 2.4)
      .round(4, 14, 11, 17, "k", 2)
      .rect(14, 10, 18, 11)
      .rect(14, 14, 17, 15, "g")
      .rect(5, 5, 7, 5, "u"),
  "IdcardOutlined",
  "名片 身份证",
);
study(
  "bookmarked",
  "我的公式库",
  (p) =>
    p
      .box(3, 1, 20, 22, "b", 2)
      .rect(6, 3, 7, 16, "u")
      .box(3, 15, 20, 22, "w", 1)
      .rect(8, 18, 18, 18, "s")
      .rect(12, 1, 16, 10, "y")
      .rect(14, 9, 14, 10, "b"),
  "LuBookMarked",
  "收藏",
);
study(
  "algs-list",
  "公式列表",
  (p) => {
    p.rect(2, 2, 6, 21)
      .rect(4, 4, 5, 15, "b")
      .rect(8, 4, 12, 21)
      .rect(10, 10, 11, 17, "g")
      .poly([13, 4, 17, 3, 22, 20, 18, 21])
      .line(16, 6, 19, 16, "y", 2)
      .rect(1, 20, 22, 21);
  },
  "",
  "书架",
);
study(
  "formula",
  "公式详情",
  (p) =>
    p
      .box(2, 2, 21, 21, "w", 2)
      .rect(4, 4, 19, 6, "y")
      .text("R U", 6, 10)
      .rect(9, 9, 9, 10, "b")
      .rect(6, 17, 13, 18, "s"),
  "",
  "转动 步骤 算法",
);
study("shared-book", "公式社区", (p) => {
  p.paste(get("book"), 0, 3, 21);
  p.round(9, 0, 23, 12, ".", 2).box(10, 1, 22, 10, "g", 2).poly([12, 10, 12, 13, 16, 10]);
  for (let i of [13, 16, 19]) p.rect(i, 5, i, 6, "w");
});
study(
  "practice",
  "专项训练",
  (p) =>
    p
      .ring(11, 12, 10, "w")
      .ring(11, 12, 6, "w", 2, "r")
      .disk(11, 12, 2.4, "r")
      .line(11, 11, 19, 3)
      .rect(17, 2, 18, 6)
      .rect(18, 5, 21, 6),
  "FiTarget",
  "目标 熟练度",
);
study(
  "one-look",
  "一眼预判",
  (p) => {
    p.poly([0, 12, 5, 7, 9, 5, 14, 5, 18, 7, 23, 12, 18, 17, 14, 19, 9, 19, 5, 17])
      .poly([3, 12, 8, 8, 15, 8, 20, 12, 15, 16, 8, 16], "w")
      .box(7, 7, 16, 16, "g", 1, 1)
      .rect(11, 8, 12, 15)
      .rect(8, 11, 15, 12);
    spark(p, 19, 2, "y", 2);
  },
  "",
  "二阶 做底",
);
function mask(p) {
  p.rect(1, 7, 22, 11)
    .round(3, 5, 20, 16, "k", 3)
    .rect(5, 15, 9, 17)
    .rect(14, 15, 18, 17)
    .round(5, 7, 18, 13, "b", 1)
    .rect(6, 12, 9, 15, "b")
    .rect(14, 12, 17, 15, "b")
    .rect(6, 8, 9, 9, "u")
    .rect(16, 8, 17, 10, "u")
    .rect(10, 13, 13, 15);
  return p;
}
study("blind", "盲拧练习", mask, "", "眼罩 BLD");
study(
  "multi-blind",
  "多盲练习",
  (p) => {
    p.paste(get("two-solver"), 0, 0, 14)
      .paste(get("two-solver").replace({ g: "y", m: "o" }), 10, 2, 14)
      .cut(3, 12, 20, 21);
    p.paste(get("blind"), 2, 8, 20);
  },
  "",
  "MBLD",
);
study(
  "pinyin",
  "盲拧拼音",
  (p) =>
    p
      .box(1, 4, 22, 20, "w", 2)
      .text("A", 5, 7, "b", 2)
      .text("B", 15, 12)
      .line(6, 2, 10, 0, "r")
      .rect(14, 7, 17, 8, "s"),
  "",
  "编码 字母",
);
study(
  "associate",
  "联想词",
  (p) =>
    p
      .ring(11.5, 9, 8.5, "y")
      .rect(7, 14, 16, 18)
      .rect(9, 14, 14, 16, "y")
      .rect(8, 19, 15, 20)
      .rect(10, 21, 13, 22)
      .rect(10, 11, 13, 16, "o")
      .rect(8, 9, 9, 11, "o")
      .rect(14, 9, 15, 11, "o")
      .line(7, 7, 9, 5, "a"),
  "",
  "记忆 灵感",
);
study(
  "fr",
  "FR 练习",
  (p) => {
    cubeFace(p, 3, "y");
    p.rect(13, 8, 15, 10, "r")
      .rect(13, 13, 15, 15, "r")
      .rect(18, 8, 18, 10, "g")
      .rect(18, 13, 18, 14, "g")
      .rect(8, 8, 10, 10, "y");
  },
  "",
  "软降 Floppy Reduction",
);
study(
  "csp",
  "CSP 练习",
  (p) => {
    p.ring(11.5, 11.5, 11, "a")
      .poly([11, 12, 6, 4, 11, 2, 16, 4], "b")
      .poly([12, 12, 20, 9, 20, 15, 16, 19], "o")
      .poly([11, 12, 10, 20, 6, 18, 3, 14], "g");
    for (const [x, y] of [
      [6, 3],
      [16, 3],
      [21, 8],
      [17, 19],
      [10, 21],
      [2, 14],
    ])
      p.line(11, 11, x, y);
    p.disk(11.5, 11.5, 3, "k").disk(11.5, 11.5, 1.3, "w");
  },
  "",
  "SQ1 切割",
);
study(
  "layers",
  "分层",
  (p) => {
    for (let i of [11, 6, 1])
      p.poly([1, i + 5, 11, i, 12, i, 22, i + 5, 22, i + 7, 12, i + 12, 11, i + 12, 1, i + 7]).poly(
        [4, i + 6, 11, i + 2, 12, i + 2, 19, i + 6, 12, i + 9, 11, i + 9],
        i === 1 ? "g" : i === 6 ? "p" : "w",
      );
  },
  "LuLayers",
  "图层",
);
study(
  "net",
  "展开图",
  (p) => {
    for (let [x, y, c] of [
      [0, 9, "o"],
      [6, 9, "g"],
      [12, 9, "r"],
      [18, 9, "b"],
      [6, 3, "y"],
      [6, 15, "w"],
    ])
      p.box(x, y, x + 5, y + 5, c, 0, 1);
  },
  "BuildOutlined",
  "贴纸",
);
study(
  "scramble",
  "打乱",
  (p) => {
    p.trace([2, 5, 5, 5, 17, 17, 21, 17])
      .trace([2, 17, 5, 17, 9, 13], "b")
      .trace([13, 9, 17, 5, 21, 5], "b")
      .trace([18, 2, 21, 5, 18, 8], "b")
      .trace([18, 14, 21, 17, 18, 20]);
  },
  "FiShuffle LuShuffle",
  "随机",
);
study(
  "dices",
  "随机抽取",
  (p) => {
    p.box(9, 1, 22, 14, "y", 2)
      .rect(12, 4, 13, 5)
      .rect(18, 4, 19, 5)
      .rect(18, 10, 19, 11)
      .cut(0, 8, 15, 23)
      .box(1, 9, 14, 22, "w", 2);
    for (let [x, y] of [
      [4, 12],
      [7, 15],
      [10, 18],
    ])
      p.rect(x, y, x + 1, y + 1, "b");
  },
  "LuDices",
  "骰子",
);
study(
  "progress",
  "熟练度",
  (p) =>
    p
      .ring(11.5, 11.5, 10.8, "w")
      .poly([12, 3, 15, 3, 20, 8, 20, 12, 12, 12], "g")
      .poly([12, 12, 20, 12, 19, 16, 16, 19, 12, 20], "m")
      .rect(11, 3, 12, 12)
      .rect(11, 11, 20, 12)
      .rect(11, 12, 12, 20, "s"),
  "",
  "饼图",
);
study("wheel", "随机转盘", (p) => {
  p.ring(11, 13, 9.8, "w");
  for (const [x, y] of [
    [4, 6],
    [18, 6],
    [4, 20],
    [18, 20],
  ])
    p.line(11, 12, x, y, "k", 1);
  p.poly([11, 13, 6, 7, 10, 5, 14, 6], "g")
    .poly([11, 13, 16, 19, 11, 21, 6, 19], "y")
    .disk(11, 13, 2)
    .poly([8, 0, 14, 0, 11, 6], "r");
});
export { cubeFace, miniCube, mask };
