import { set, get, alias, spark } from "./grid.mjs";
import { cog } from "./events.mjs";

const tool = set("tool"),
  file = set("file");
tool("settings", "设置", (p) => cog(p, "p").disk(11.5, 11.5, 2.8, "b"), "LuSettings FiSettings", "齿轮 偏好");
tool(
  "sliders",
  "参数调节",
  (p) => {
    for (let [x, y, c] of [
      [8, 4, "b"],
      [16, 11, "g"],
      [6, 18, "y"],
    ])
      p.rect(2, y, 21, y + 1).box(x - 3, y - 3, x + 3, y + 3, c, 1, 1);
  },
  "LuSlidersHorizontal",
  "偏好 滤镜",
);
tool(
  "wrench",
  "辅助工具",
  (p) =>
    p
      .line(4, 19, 15, 8, "k", 7)
      .line(4, 19, 15, 8, "s", 3)
      .ring(15.5, 7.5, 6.9, "s")
      .poly([15, 1, 22, 1, 22, 8, 18, 8, 15, 5], ".")
      .trace([14, 1, 14, 5, 17, 8, 21, 8])
      .rect(3, 18, 5, 20, "b"),
  "FiTool",
  "扳手",
);
tool(
  "cube",
  "三维视图",
  (p) =>
    p
      .poly([1, 6, 11, 1, 12, 1, 22, 6, 22, 17, 12, 22, 11, 22, 1, 17])
      .poly([4, 7, 11, 3, 12, 3, 19, 7, 12, 10, 11, 10], "y")
      .poly([3, 9, 10, 12, 10, 19, 3, 16], "w")
      .poly([13, 12, 20, 9, 20, 16, 13, 19], "b"),
  "FiBox",
  "3D 立体",
);
tool(
  "palette",
  "调色板",
  (p) => {
    p.ring(11.5, 11.5, 10.8, "w")
      .disk(18, 17, 6, ".")
      .line(13, 20, 13, 16)
      .line(13, 16, 16, 13)
      .line(16, 13, 21, 13);
    for (let [x, y, c] of [
      [6, 9, "r"],
      [11, 6, "y"],
      [17, 8, "g"],
      [7, 15, "b"],
    ])
      p.disk(x, y, 2, c);
  },
  "",
  "绘图 颜色",
);
tool(
  "brush",
  "画笔",
  (p) =>
    p
      .line(9, 14, 20, 3, "k", 5)
      .line(10, 13, 20, 3, "o")
      .poly([0, 21, 4, 17, 4, 14, 7, 11, 11, 11, 14, 15, 13, 19, 10, 22, 0, 22])
      .poly([5, 20, 7, 14, 10, 14, 12, 16, 10, 19], "b")
      .rect(8, 16, 9, 17, "u"),
  "",
  "绘制",
);
tool("fill", "填色", (p) =>
  p
    .poly([1, 12, 10, 3, 20, 13, 11, 22])
    .poly([4, 12, 10, 6, 17, 13, 11, 19], "p")
    .poly([5, 13, 16, 13, 11, 19], "g")
    .line(3, 1, 10, 8)
    .poly([20, 14, 23, 19, 22, 22, 19, 22, 18, 19], "g"),
);
tool("eraser", "橡皮擦", (p) =>
  p
    .poly([1, 13, 13, 1, 23, 11, 13, 21, 8, 21])
    .poly([4, 13, 13, 4, 20, 11, 12, 19, 9, 19], "l")
    .poly([4, 13, 8, 9, 16, 17, 12, 19, 9, 19], "w")
    .line(7, 8, 15, 16)
    .rect(13, 20, 22, 21),
);
tool("pipette", "吸取颜色", (p) =>
  p
    .line(5, 18, 17, 6, "k", 5)
    .line(5, 18, 15, 8, "p", 2)
    .line(4, 19, 8, 15, "g", 2)
    .line(10, 3, 20, 13, "k", 3)
    .disk(18, 5, 4)
    .rect(17, 3, 19, 4, "s")
    .rect(1, 20, 3, 22, "g"),
);
tool("crop", "裁切", (p) =>
  p.trace([1, 5, 18, 5, 18, 21]).trace([5, 1, 5, 18, 21, 18], "b").line(9, 14, 14, 9, "s", 1),
);
tool("zoom-in", "放大", get("search").replace({ u: "w" }).rect(6, 9, 13, 10, "b").rect(9, 6, 10, 13, "b"));
tool("zoom-out", "缩小", get("search").replace({ u: "w" }).rect(6, 9, 13, 10, "b"));
tool("mirror", "镜像", (p) => {
  p.poly([1, 19, 8, 5, 8, 19])
    .poly([3, 18, 7, 10, 7, 18], "g")
    .poly([15, 5, 22, 19, 15, 19])
    .poly([16, 10, 20, 18, 16, 18], "b");
  for (let i = 2; i < 23; i += 5) p.rect(11, i, 12, i + 2);
});
tool(
  "calculator",
  "计算器",
  (p) => {
    p.box(3, 1, 20, 22, "w", 2).box(5, 3, 18, 9, "m", 0, 1);
    for (let y of [11, 15, 18]) for (let x of [6, 11, 16]) p.rect(x, y, x + 1, y + 1);
    p.rect(16, 15, 17, 19, "o");
  },
  "LuCalculator",
);
tool(
  "globe",
  "语言与地区",
  (p) =>
    p
      .ring(11.5, 11.5, 10.9, "w")
      .ring(11.5, 11.5, 5.8, "p", 2, "k", 10)
      .rect(3, 7, 20, 8, "b")
      .rect(3, 15, 20, 16, "b"),
  "GlobalOutlined LuGlobe",
  "国际化 世界",
);
tool(
  "translate",
  "翻译",
  (p) =>
    p
      .rect(2, 5, 13, 6)
      .rect(7, 2, 8, 4)
      .trace([11, 7, 8, 12, 3, 16])
      .trace([4, 8, 7, 12, 10, 14])
      .text("A", 14, 11, "b", 2)
      .rect(19, 1, 20, 6, "o")
      .rect(17, 3, 22, 4, "o"),
  "RiTranslateAi",
  "切换语言 中英文",
);
tool(
  "sun",
  "浅色模式",
  (p) => {
    for (let i = 0; i < 4; i++) p.rect(11, 0, 12, 3).line(3, 3, 5, 5).rot();
    p.ring(11.5, 11.5, 6.9, "y").rect(9, 8, 11, 9, "a");
  },
  "",
  "白天 日间",
);
tool(
  "moon",
  "深色模式",
  (p) => {
    p.ring(11, 12, 10.1, "y").disk(16, 7, 9.2).disk(17, 6, 8.3, ".").cut(18, 0, 23, 14).cut(11, 0, 17, 2);
    spark(p, 17, 5, "b", 3);
    p.rect(20, 11, 21, 12, "u");
  },
  "",
  "夜间 暗色",
);
tool("system", "跟随系统", (p) =>
  p.box(1, 2, 22, 18, "p", 2).rect(11, 4, 20, 16, "b").rect(10, 19, 13, 21).rect(6, 21, 17, 22),
);
tool("mobile", "移动端", (p) =>
  p
    .box(5, 0, 18, 23, "w", 2)
    .rect(7, 3, 16, 17, "p")
    .rect(10, 19, 13, 20)
    .rect(10, 2, 13, 3)
    .rect(9, 7, 11, 9, "r")
    .rect(13, 7, 15, 9, "b")
    .rect(9, 11, 11, 13, "g")
    .rect(13, 11, 15, 13, "y"),
);
tool("pin", "固定", (p) =>
  p
    .poly([5, 3, 18, 3, 18, 6, 16, 6, 16, 12, 21, 15, 21, 16, 2, 16, 2, 15, 7, 12, 7, 6, 5, 6])
    .rect(11, 17, 12, 22)
    .rect(9, 5, 14, 13, "r")
    .rect(7, 13, 16, 14, "r")
    .rect(10, 6, 11, 9, "l"),
);
tool("language-auto", "自动识别", (p) => {
  p.paste(get("globe"), 0, 0, 19);
  spark(p, 17, 16, "b", 5);
  p.rect(16, 15, 19, 18, "y");
});
function paper(p) {
  return p
    .poly([3, 1, 14, 1, 20, 7, 20, 22, 3, 22])
    .poly([5, 3, 13, 3, 18, 8, 18, 20, 5, 20], "w")
    .poly([12, 2, 19, 9, 12, 9])
    .poly([14, 5, 16, 7, 14, 7], "s");
}
file(
  "document",
  "文档",
  (p) => paper(p).rect(7, 11, 15, 12).rect(7, 15, 13, 16, "b"),
  "LuFileText",
  "说明 文件",
);
file(
  "changelog",
  "更新日志",
  (p) => {
    paper(p);
    for (let y of [10, 14, 18]) p.rect(6, y, 7, y + 1, "g").rect(9, y, 15, y + 1);
  },
  "",
  "历史 版本",
);
file("folder", "文件夹", (p) =>
  p
    .round(1, 3, 10, 10, "k", 1)
    .box(1, 6, 22, 20, "y", 2)
    .rect(3, 5, 8, 8, "y")
    .rect(3, 10, 20, 11)
    .rect(3, 12, 20, 13, "a"),
);
file("archive", "归档", (p) => p.box(3, 6, 20, 21, "p", 1).box(1, 3, 22, 10, "o", 1).rect(8, 13, 15, 14));
file(
  "image",
  "图片",
  (p) =>
    p
      .box(1, 3, 22, 20, "p", 2)
      .poly([3, 17, 9, 10, 16, 18, 3, 18], "g")
      .poly([10, 18, 17, 12, 20, 16, 20, 18], "b")
      .disk(15, 8, 2.5, "y"),
  "LuImage",
  "相册",
);
file(
  "download",
  "下载",
  (p) =>
    p
      .rect(11, 2, 12, 14, "b")
      .trace([5, 9, 11, 15, 12, 15, 18, 9], "b")
      .trace([2, 15, 2, 20, 20, 20, 20, 15]),
  "LuDownload AiOutlineDownload DownloadOutlined",
  "导出",
);
file(
  "upload",
  "上传",
  (p) =>
    p.rect(11, 3, 12, 15, "g").trace([5, 9, 11, 3, 12, 3, 18, 9], "g").trace([2, 15, 2, 20, 20, 20, 20, 15]),
  "UploadOutlined",
  "导入",
);
file(
  "image-down",
  "下载图片",
  (p) =>
    p
      .paste(get("image"), 0, 0, 21)
      .cut(12, 11, 23, 23)
      .rect(17, 11, 18, 21, "b")
      .trace([13, 17, 17, 21, 18, 21, 22, 17], "b"),
  "LuImageDown",
  "保存图片",
);
for (const [t, c] of [
  ["PNG", "g"],
  ["JPG", "o"],
  ["SVG", "b"],
  ["CSV", "g"],
  ["PDF", "r"],
  ["ZIP", "o"],
])
  file(
    "file-" + t.toLowerCase(),
    t + " 文件",
    (p) => paper(p).rect(1, 11, 21, 20, c).rect(3, 12, 19, 19, "w").text(t, 6, 14),
    t === "PNG" ? "BiSolidFilePng" : t === "JPG" ? "BiSolidFileJpg" : "",
  );
file("share", "分享", (p) =>
  p.trace([17, 5, 5, 11, 17, 18]).ring(18, 5, 4, "b").ring(5, 11.5, 4, "g").ring(18, 18, 4, "y"),
);
file(
  "link",
  "链接",
  (p) =>
    p
      .trace([7, 9, 3, 13, 3, 17, 6, 20, 10, 20, 14, 16])
      .trace([9, 7, 13, 3, 17, 3, 20, 6, 20, 10, 16, 14])
      .line(7, 16, 16, 7, "b", 3),
  "",
  "网址 外链",
);
file("attachment", "附件", (p) =>
  p
    .trace([8, 10, 15, 3, 19, 3, 21, 5, 21, 8, 9, 20, 5, 20, 2, 17, 2, 13, 12, 3])
    .trace([16, 7, 8, 15, 7, 14, 10, 11], "b"),
);
file(
  "qr",
  "二维码",
  (p) => {
    for (let [x, y] of [
      [2, 2],
      [13, 2],
      [2, 13],
    ])
      p.box(x, y, x + 8, y + 8, ".", 0).rect(x + 3, y + 3, x + 5, y + 5);
    p.rect(13, 13, 16, 16, "b").rect(19, 13, 21, 18).rect(13, 19, 18, 21).rect(20, 20, 21, 21, "b");
  },
  "",
  "扫码入口",
);
file("print", "打印", (p) =>
  p
    .box(5, 1, 18, 8, "w", 1)
    .box(1, 6, 22, 17, "p", 2)
    .box(5, 12, 18, 22, "w", 1)
    .rect(8, 15, 15, 16)
    .rect(8, 18, 13, 19)
    .rect(17, 9, 19, 10, "g"),
);
file(
  "github",
  "GitHub 仓库",
  (p) =>
    p
      .disk(11.5, 11.5, 10.8)
      .round(5, 6, 18, 15, "w", 4)
      .poly([5, 4, 11, 8, 5, 10], "w")
      .poly([18, 4, 12, 8, 18, 10], "w")
      .round(9, 14, 14, 22, "w", 2)
      .trace([4, 15, 7, 18, 10, 18], "w", 1)
      .rect(8, 10, 9, 12)
      .rect(14, 10, 15, 12),
  "FiGithub",
  "开源 代码",
);
file(
  "qq",
  "QQ 联系",
  (p) =>
    p
      .disk(11.5, 10, 8.5, "k", 10)
      .disk(11.5, 14, 6.3, "w")
      .disk(9, 6, 1.9, "w")
      .disk(14, 6, 1.9, "w")
      .rect(9, 6, 9, 7)
      .rect(14, 6, 14, 7)
      .rect(9, 8, 14, 9, "y")
      .rect(4, 11, 19, 13, "r")
      .rect(5, 14, 7, 16, "r")
      .line(5, 12, 2, 17, "k", 3)
      .line(18, 12, 21, 17, "k", 3)
      .rect(5, 20, 10, 21, "o")
      .rect(13, 20, 18, 21, "o"),
  "QqOutlined",
  "账号",
);
alias("podium", "SiCodeforces");
alias("bars", "SiBytedance");
alias("competition", "ProductOutlined");
