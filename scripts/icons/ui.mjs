import { set, get, check } from "./grid.mjs";
import "./events.mjs";

const nav = set("nav"),
  edit = set("edit"),
  media = set("media"),
  state = set("state");
nav(
  "search",
  "搜索",
  (p) => p.line(15, 15, 21, 21, "k", 3).ring(10, 10, 8.8, "w").line(6, 9, 9, 6, "u"),
  "LuSearch SearchOutlined",
  "查找 放大镜",
);
nav("menu", "菜单", (p) => p.rect(2, 4, 21, 5).rect(2, 11, 21, 12).rect(2, 18, 15, 19), "LuMenu");
nav(
  "more",
  "更多操作",
  (p) => {
    for (let i of [3, 10, 17]) p.rect(i, 10, i + 3, 13);
  },
  "MoreOutlined",
);
nav("more-vertical", "纵向菜单", get("more").rot());
for (const [i, d] of ["right", "down", "left", "up"].entries()) {
  let name = ["向右", "向下", "向左", "向上"][i],
    cap = d[0].toUpperCase() + d.slice(1);
  nav(
    "arrow-" + d,
    name,
    (p) => p.rect(2, 11, 20, 12).trace([13, 4, 20, 11, 20, 12, 13, 19]).rot(i),
    ["LuArrowRight FiArrowRight", "", "LuArrowLeft", "LuArrowUp"][i],
  );
  nav(
    "chevron-" + d,
    ["下一页", "展开", "上一页", "收起"][i],
    (p) => p.trace([8, 5, 14, 11, 14, 12, 8, 18], "k", 3).rot(i),
    "LuChevron" +
      cap +
      " " +
      ["FiChevronRight RightOutlined", "FiChevronDown DownOutlined", "FiChevronLeft", "UpOutlined"][i],
    name,
  );
}
nav(
  "external",
  "外部链接",
  (p) => p.line(5, 17, 17, 5, "k", 3).rect(7, 4, 19, 6).rect(17, 4, 19, 16),
  "FiArrowUpRight LuArrowUpRight",
  "新窗口 外链",
);
nav(
  "swap",
  "交换",
  (p) => p.trace([2, 7, 21, 7, 16, 2]).trace([20, 16, 2, 16, 7, 21], "b"),
  "LuArrowRightLeft",
  "切换",
);
nav(
  "move",
  "移动",
  (p) => {
    for (let i = 0; i < 4; i++) p.trace([8, 5, 11, 2, 12, 2, 15, 5]).rect(11, 3, 12, 12).rot();
  },
  "FiMove",
  "拖动",
);
nav(
  "expand",
  "进入全屏",
  (p) => {
    for (let i = 0; i < 4; i++) p.trace([2, 8, 2, 2, 8, 2]).rot();
  },
  "LuExpand FullscreenOutlined",
  "放大",
);
nav(
  "maximize",
  "最大化",
  (p) => {
    for (let i = 0; i < 2; i++) p.trace([2, 9, 2, 2, 9, 2]).line(2, 2, 9, 9).rot(2);
  },
  "LuMaximize2 FiMaximize2",
);
nav(
  "minimize",
  "最小化",
  (p) => {
    for (let i = 0; i < 2; i++) p.trace([2, 9, 9, 9, 9, 2]).line(2, 2, 9, 9).rot(2);
  },
  "LuMinimize2 FiMinimize2",
);
nav(
  "compress",
  "退出全屏",
  (p) => {
    for (let i = 0; i < 4; i++) p.trace([2, 8, 8, 8, 8, 2]).rot();
  },
  "CompressOutlined",
  "缩小",
);
nav(
  "compass",
  "探索",
  (p) =>
    p
      .ring(11.5, 11.5, 10.7, "w")
      .poly([6, 17, 9, 9, 17, 6, 14, 14])
      .poly([9, 9, 17, 6, 14, 14], "r")
      .rect(11, 11, 12, 12, "w"),
  "FiCompass",
  "导航",
);
nav(
  "crosshair",
  "定位中心",
  (p) => {
    p.ring(11.5, 11.5, 8.5);
    for (let i = 0; i < 4; i++) p.rect(11, 0, 12, 6).rot();
    p.rect(10, 10, 13, 13, "b");
  },
  "FiCrosshair",
  "瞄准",
);
nav(
  "history",
  "历史记录",
  (p) => p.ring(12, 12, 9.7).cut(1, 6, 6, 15).trace([2, 4, 2, 10, 8, 10]).trace([11, 7, 11, 12, 15, 15], "b"),
  "LuHistory HistoryOutlined",
  "最近",
);
nav(
  "refresh",
  "刷新",
  (p) => {
    for (let i = 0; i < 2; i++)
      p.trace([3, 8, 5, 5, 9, 3, 14, 3, 19, 7, 20, 9]).trace([14, 9, 20, 9, 20, 3]).rot(2);
  },
  "LuRefreshCw ReloadOutlined",
  "重载",
);
nav(
  "eye",
  "显示",
  (p) =>
    p
      .poly([0, 11, 5, 6, 9, 4, 14, 4, 18, 6, 23, 11, 23, 12, 18, 17, 14, 19, 9, 19, 5, 17, 0, 12])
      .poly([3, 11, 8, 7, 15, 7, 20, 11, 20, 12, 15, 16, 8, 16, 3, 12], "w")
      .ring(11.5, 11.5, 5.5, "b")
      .rect(11, 10, 12, 11, "w"),
  "LuEye",
  "可见 查看",
);
nav(
  "eye-off",
  "隐藏",
  get("eye").line(3, 3, 20, 20, ".", 5).line(3, 3, 20, 20, "k", 2),
  "LuEyeOff",
  "不可见",
);
nav("top", "返回顶部", (p) => p.rect(3, 2, 20, 3).trace([5, 13, 11, 7, 12, 7, 18, 13]).rect(11, 8, 12, 21));
edit("plus", "添加", (p) => p.rect(3, 11, 20, 12).rect(11, 3, 12, 20), "FiPlus PlusOutlined", "增加 新建");
edit("minus", "减去", (p) => p.rect(3, 11, 20, 12), "FiMinus", "减少");
edit("close", "关闭", (p) => p.line(5, 5, 18, 18, "k", 3).line(5, 18, 18, 5, "k", 3), "FiX LuX", "取消 叉号");
edit("check", "确认", (p) => p.trace([3, 12, 9, 18, 21, 5], "k", 3), "LuCheck FiCheck", "勾选 完成");
edit("square", "未选中", (p) => p.box(3, 3, 20, 20, ".", 1), "FiSquare BorderOutlined", "方形 边框");
edit(
  "checked",
  "已选中",
  (p) => {
    p.box(2, 2, 21, 21, "b", 2);
    check(p, 6, 12, "w");
  },
  "CheckSquareOutlined",
  "复选框",
);
edit(
  "copy",
  "复制",
  (p) =>
    p
      .box(2, 2, 15, 15, "p", 2)
      .cut(6, 6, 22, 22)
      .box(8, 8, 21, 21, "w", 2)
      .rect(11, 12, 18, 13, "b")
      .rect(11, 16, 16, 17, "s"),
  "FiCopy CopyOutlined",
  "剪贴板",
);
edit("paste", "粘贴", (p) =>
  p
    .box(3, 3, 19, 21, "p", 2)
    .box(7, 1, 15, 6, "w", 1)
    .box(10, 10, 22, 22, "w", 1)
    .rect(13, 14, 19, 15, "b")
    .rect(13, 18, 17, 19, "s"),
);
edit(
  "pencil",
  "编辑",
  (p) =>
    p
      .poly([2, 16, 16, 2, 19, 2, 22, 5, 22, 8, 8, 22, 2, 22])
      .poly([5, 16, 16, 5, 19, 8, 8, 19], "y")
      .rect(4, 18, 6, 19, "w")
      .line(15, 5, 18, 8)
      .line(17, 4, 20, 7, "r"),
  "LuPencil FiEdit2 EditOutlined",
  "修改",
);
edit(
  "write",
  "撰写",
  (p) =>
    p
      .box(2, 4, 19, 21, "w", 2)
      .cut(10, 2, 21, 14)
      .line(9, 14, 20, 3, "k", 5)
      .line(10, 13, 20, 3, "y", 2)
      .rect(7, 14, 9, 16),
  "FiEdit3",
  "编辑文字",
);
edit(
  "trash",
  "删除",
  (p) =>
    p
      .box(5, 6, 18, 21, "w", 1)
      .rect(2, 5, 21, 6)
      .rect(9, 2, 14, 4)
      .rect(9, 10, 10, 17, "r")
      .rect(13, 10, 14, 17, "r"),
  "LuTrash2 DeleteOutlined",
  "回收站 清除",
);
edit(
  "backspace",
  "退格",
  (p) =>
    p
      .poly([0, 11, 7, 4, 22, 4, 22, 19, 7, 19, 0, 12])
      .poly([3, 11, 8, 6, 20, 6, 20, 17, 8, 17, 3, 12], "w")
      .line(11, 9, 16, 14)
      .line(11, 14, 16, 9),
  "FiDelete",
  "删除上一步",
);
edit(
  "undo",
  "撤销",
  (p) =>
    p
      .trace([3, 11, 8, 5, 13, 4, 18, 6, 21, 11, 20, 16, 17, 19, 11, 20, 6, 18])
      .trace([2, 4, 2, 11, 9, 11], "b"),
  "LuRotateCcw FiRotateCcw",
  "逆时针 重置",
);
edit("redo", "重做", get("undo").flip(), "FiRotateCw", "顺时针");
edit(
  "save",
  "保存",
  (p) =>
    p
      .box(2, 2, 21, 21, "b", 2)
      .box(6, 2, 17, 9, "w", 0)
      .rect(13, 4, 14, 7)
      .box(5, 12, 18, 21, "w", 0)
      .rect(8, 15, 15, 16, "s")
      .rect(8, 18, 13, 18, "s"),
  "",
  "存档",
);
edit(
  "filter",
  "筛选",
  (p) => p.rect(2, 4, 21, 6).rect(6, 11, 17, 13).rect(10, 18, 13, 20, "b"),
  "LuListFilter",
  "过滤",
);
edit("sort", "排序", (p) =>
  p
    .trace([2, 7, 6, 3, 10, 7])
    .rect(6, 4, 7, 20)
    .trace([13, 16, 17, 20, 21, 16], "b")
    .rect(17, 3, 18, 20, "b"),
);
edit(
  "list",
  "无序列表",
  (p) => {
    for (let y of [4, 10, 16]) p.rect(2, y, 4, y + 2, "b").rect(8, y + 1, 21, y + 2);
  },
  "UnorderedListOutlined",
  "目录",
);
edit(
  "ordered",
  "有序列表",
  (p) => {
    for (let i = 0; i < 3; i++) p.text(i + 1, 2, 2 + i * 7, "b").rect(8, 4 + i * 7, 21, 5 + i * 7);
  },
  "LuListOrdered OrderedListOutlined",
  "排行 序号",
);
edit(
  "tasks",
  "任务清单",
  (p) => {
    for (let y of [3, 10, 17]) p.trace([1, y + 1, 3, y + 3, 6, y], "g").rect(10, y + 1, 21, y + 2);
  },
  "LuListChecks",
);
edit(
  "table",
  "表格",
  (p) =>
    p
      .box(1, 3, 22, 20, "w", 1)
      .rect(3, 5, 20, 7, "u")
      .rect(2, 8, 21, 9)
      .rect(2, 13, 21, 14)
      .rect(8, 9, 9, 18)
      .rect(15, 9, 16, 18),
  "TableOutlined",
);
edit(
  "columns",
  "分栏",
  (p) => p.box(2, 3, 21, 20, "w", 2).rect(11, 5, 12, 18).rect(4, 5, 10, 18, "p"),
  "FiColumns",
  "单组",
);
edit(
  "merge",
  "合并单元格",
  (p) =>
    p
      .box(1, 3, 22, 20, "w", 1)
      .rect(11, 4, 12, 7)
      .rect(11, 16, 12, 19)
      .trace([6, 8, 9, 11, 6, 14], "b")
      .trace([16, 8, 13, 11, 16, 14], "b")
      .rect(3, 11, 8, 12, "b")
      .rect(16, 11, 20, 12, "b"),
  "MergeCellsOutlined",
);
edit("tag", "标签", (p) =>
  p.poly([1, 2, 12, 2, 22, 12, 12, 22, 1, 11]).poly([3, 4, 11, 4, 19, 12, 12, 19, 3, 10], "y").disk(7, 8, 2),
);
media(
  "clock",
  "时间",
  (p) => p.ring(11.5, 11.5, 10.5, "w").trace([11, 5, 11, 11, 16, 14]).rect(10, 10, 13, 13, "r"),
  "FiClock",
);
media(
  "hourglass",
  "沙漏",
  (p) =>
    p
      .poly([4, 3, 19, 3, 19, 7, 14, 12, 19, 17, 19, 20, 4, 20, 4, 17, 9, 12, 4, 7])
      .poly([6, 4, 17, 4, 17, 6, 12, 11, 11, 11, 6, 6], "w")
      .poly([7, 6, 16, 6, 12, 10, 11, 10], "y")
      .poly([6, 19, 6, 18, 11, 13, 12, 13, 17, 18, 17, 19], "p")
      .poly([6, 19, 11, 15, 12, 15, 17, 19], "y")
      .rect(2, 1, 21, 3)
      .rect(2, 20, 21, 22),
  "HourglassOutlined",
  "倒计时 等待",
);
media(
  "play",
  "开始",
  (p) => p.poly([5, 2, 7, 2, 21, 11, 21, 12, 7, 21, 5, 21]).poly([7, 5, 17, 11, 17, 12, 7, 18], "g"),
  "FiPlay LuPlay",
  "播放",
);
media("pause", "暂停", (p) => p.box(5, 3, 9, 20, "y", 0, 1).box(14, 3, 18, 20, "y", 0, 1), "FiPause LuPause");
media("stop", "停止", (p) => p.box(4, 4, 19, 19, "r", 1));
media(
  "play-circle",
  "播放",
  (p) => p.ring(11.5, 11.5, 10.7, "w").poly([9, 6, 17, 11, 17, 12, 9, 17], "g"),
  "LuCirclePlay PlayCircleOutlined",
);
media(
  "pause-circle",
  "暂停播放",
  (p) => p.ring(11.5, 11.5, 10.7, "w").rect(8, 7, 10, 16).rect(13, 7, 15, 16),
  "PauseCircleOutlined",
);
media(
  "skip-next",
  "下一步",
  (p) => p.poly([4, 4, 15, 11, 15, 12, 4, 19]).rect(17, 4, 19, 19),
  "FiSkipForward",
);
media("skip-prev", "上一步", get("skip-next").flip(), "FiSkipBack");
media("fast-forward", "快进", (p) =>
  p.poly([2, 5, 11, 11, 11, 12, 2, 18]).poly([12, 5, 21, 11, 21, 12, 12, 18], "b"),
);
media("rewind", "快退", get("fast-forward").flip());
media("lap", "分段计时", (p) =>
  p
    .paste(get("timer"), -1, -1, 22)
    .cut(10, 12, 23, 23)
    .rect(12, 13, 21, 14, "b")
    .rect(12, 17, 19, 18, "b")
    .rect(12, 21, 17, 22, "b"),
);
media(
  "keyboard",
  "键盘",
  (p) => {
    p.box(0, 5, 23, 18, "w", 1);
    for (let y of [8, 11]) for (let x of [3, 7, 11, 15, 19]) p.rect(x, y, x + 1, y + 1);
    p.rect(7, 14, 16, 15, "b");
  },
  "LuKeyboard",
  "快捷键",
);
media(
  "film",
  "视频回放",
  (p) => {
    p.box(1, 3, 22, 20, "p", 1)
      .rect(5, 4, 6, 19)
      .rect(17, 4, 18, 19)
      .poly([9, 7, 15, 11, 15, 12, 9, 16], "b");
    for (let y of [7, 11, 15]) p.rect(3, y, 5, y + 1).rect(18, y, 20, y + 1);
  },
  "LuFilm",
  "录像",
);
media("speed", "速度", (p) =>
  p
    .ring(11.5, 13, 10.7, "p")
    .cut(0, 19, 23, 23)
    .rect(3, 18, 20, 19)
    .line(11, 14, 16, 8, "r", 2)
    .disk(11.5, 14, 2.7)
    .rect(5, 11, 6, 12)
    .rect(10, 5, 11, 6)
    .rect(17, 11, 18, 12),
);
state(
  "info",
  "信息",
  (p) =>
    p
      .ring(11.5, 11.5, 10.6, "p")
      .rect(10, 5, 12, 7, "b")
      .rect(9, 10, 12, 11, "b")
      .rect(10, 12, 12, 16, "b")
      .rect(8, 16, 14, 17, "b"),
  "LuInfo",
  "详情",
);
state(
  "help",
  "帮助",
  (p) => p.ring(11.5, 11.5, 10.6, "w").text("?", 9, 7, "b", 2).rect(8, 7, 10, 8, "b"),
  "QuestionCircleOutlined",
  "问题",
);
state("success", "成功", (p) => check(p.ring(11.5, 11.5, 10.7, "m"), 6, 12, "k"));
state(
  "error",
  "失败",
  (p) => p.ring(11.5, 11.5, 10.7, "l").line(8, 8, 14, 14).line(8, 14, 14, 8),
  "",
  "错误",
);
state(
  "warning",
  "注意",
  (p) =>
    p
      .poly([10, 2, 13, 2, 23, 19, 23, 21, 0, 21, 0, 19])
      .poly([11, 5, 12, 5, 20, 19, 3, 19], "y")
      .rect(11, 9, 12, 14)
      .rect(11, 16, 12, 17),
  "",
  "警告",
);
state(
  "empty",
  "暂无记录",
  (p) =>
    p
      .poly([5, 5, 18, 5, 22, 13, 22, 20, 1, 20, 1, 13])
      .poly([6, 7, 17, 7, 20, 13, 3, 13], "p")
      .rect(3, 15, 20, 18, "w")
      .rect(8, 13, 15, 15, "w")
      .rect(9, 9, 14, 10, "s"),
  "",
  "空状态",
);
state("loading", "加载中", (p) => {
  for (let i = 0; i < 8; i++) {
    let x = Math.round(10 + 8 * Math.sin((i * Math.PI) / 4)),
      y = Math.round(10 - 8 * Math.cos((i * Math.PI) / 4));
    p.rect(x, y, x + 3, y + 3, ["b", "b", "k", "k", "s", "s", "p", "p"][i]);
  }
});
state("offline", "网络断开", (p) =>
  p
    .trace([1, 8, 6, 5, 11, 4, 17, 5, 21, 8])
    .trace([4, 12, 8, 10, 14, 10, 18, 12])
    .trace([8, 16, 11, 15, 14, 16])
    .rect(10, 19, 13, 21)
    .line(3, 2, 20, 19, ".", 5)
    .line(3, 2, 20, 19, "r"),
);
state(
  "lock",
  "私密",
  (p) => p.box(5, 1, 18, 15, "w", 4).box(3, 9, 20, 21, "y", 1).rect(10, 13, 13, 15).rect(11, 15, 12, 18),
  "",
  "锁定",
);
state("unlock", "公开", get("lock").cut(15, 6, 19, 8).replace({ y: "m" }), "", "解锁");
state("ban", "禁用", (p) => p.ring(11.5, 11.5, 10.7, "w", 2, "r").line(5, 5, 17, 17, "r", 3));
state("online", "在线", (p) => p.ring(11.5, 11.5, 7.6, "g").rect(8, 8, 10, 10, "m"));
