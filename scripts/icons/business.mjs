import { Pixel, set, get, spark, check } from "./grid.mjs";
import { cog } from "./events.mjs";

const comp = set("comp"),
  metric = set("metric"),
  social = set("social"),
  admin = set("admin");
function calendar(p) {
  p.box(2, 4, 21, 21, "w", 2).rect(4, 6, 19, 8, "r").rect(6, 1, 7, 6).rect(16, 1, 17, 6).rect(4, 9, 19, 10);
  for (let x of [6, 11, 16])
    for (let y of [12, 16]) p.rect(x, y, x + 1, y + 1, x === 11 && y === 16 ? "b" : "s");
  return p;
}
comp("calendar", "比赛日历", calendar, "CalendarOutlined BiCalendar", "日期 赛事");
comp(
  "schedule",
  "赛程安排",
  (p) => {
    calendar(p).rect(4, 11, 19, 19, "w");
    check(p, 6, 15);
  },
  "ScheduleOutlined",
  "预定 日程",
);
comp(
  "competition",
  "比赛详情",
  (p) =>
    p
      .box(2, 2, 21, 21, "w", 1)
      .rect(4, 4, 6, 19, "b")
      .rect(10, 6, 17, 7)
      .rect(10, 10, 17, 11)
      .rect(10, 14, 14, 15, "s")
      .rect(10, 17, 13, 17, "s"),
  "ProfileOutlined",
  "比赛信息",
);
comp("competitions", "比赛列表", (p) => {
  for (let [y, c] of [
    [2, "r"],
    [10, "b"],
    [18, "g"],
  ])
    p.box(1, y, 6, y + 4, c, 0, 1)
      .rect(9, y, 21, y + 1)
      .rect(9, y + 3, 16, y + 3, "s");
});
comp(
  "flag",
  "比赛项目",
  (p) =>
    p
      .rect(3, 2, 4, 22)
      .rect(1, 21, 6, 22)
      .rect(5, 3, 12, 13)
      .rect(12, 5, 21, 15)
      .rect(5, 5, 11, 11, "r")
      .rect(12, 7, 19, 13, "r")
      .rect(12, 7, 13, 13, "o")
      .rect(6, 6, 8, 7, "l"),
  "",
  "标记 练习进度",
);
comp("finish", "完赛", (p) => {
  p.rect(3, 2, 4, 22).box(4, 3, 21, 16, "w", 0, 1);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) p.rect(5 + 4 * i, 4 + 4 * j, 8 + 4 * i, 7 + 4 * j);
  p.rect(1, 21, 6, 22, "g");
});
comp(
  "podium",
  "排名",
  (p) =>
    p
      .box(1, 11, 7, 21, "s", 0, 1)
      .box(16, 14, 22, 21, "o", 0, 1)
      .box(7, 6, 16, 21, "y", 0, 1)
      .text("1", 10, 10)
      .rect(1, 20, 22, 21)
      .rect(11, 0, 12, 3, "r")
      .line(5, 2, 7, 4, "b")
      .line(15, 4, 17, 2, "g"),
  "",
  "排行 颁奖 三甲",
);
comp(
  "record",
  "最佳纪录",
  (p) =>
    p
      .poly([10, 1, 15, 1, 9, 10, 20, 10, 12, 22, 8, 22, 12, 14, 3, 14])
      .poly([11, 3, 12, 3, 6, 12, 16, 12, 11, 19, 15, 12, 6, 12], "y")
      .poly([11, 4, 12, 4, 8, 11, 16, 11, 12, 16, 13, 13, 6, 13], "y")
      .rect(3, 4, 6, 5, "o")
      .rect(17, 17, 20, 18, "o"),
  "ThunderboltOutlined",
  "破纪录 闪电 PB WR",
);
comp(
  "crown",
  "冠军",
  (p) =>
    p
      .poly([1, 4, 7, 9, 11, 2, 12, 2, 16, 9, 22, 4, 20, 20, 3, 20])
      .poly([4, 9, 8, 12, 11, 6, 12, 6, 15, 12, 19, 9, 18, 18, 5, 18], "y")
      .rect(4, 15, 19, 16)
      .rect(10, 11, 13, 13, "r")
      .rect(0, 3, 3, 6)
      .rect(20, 3, 23, 6)
      .rect(10, 1, 13, 4),
  "CrownOutlined",
);
function medal(p, c, n) {
  p.poly([1, 1, 8, 1, 12, 8, 15, 1, 22, 1, 16, 12, 7, 12])
    .poly([4, 3, 7, 3, 10, 8, 8, 9], "b")
    .poly([16, 3, 19, 3, 15, 9, 13, 8], "r")
    .ring(11.5, 14.5, 8.3, c)
    .rect(7, 10, 9, 11, { y: "a", s: "p", o: "a" }[c])
    .text(n, 10, 12);
  return p;
}
for (let [i, c] of ["y", "s", "o"].entries())
  comp(["gold", "silver", "bronze"][i], ["金牌", "银牌", "铜牌"][i], (p) => medal(p, c, i + 1));
comp(
  "award",
  "荣誉勋章",
  (p) =>
    p
      .poly([6, 12, 17, 12, 20, 22, 14, 20, 12, 23, 10, 23, 8, 20, 3, 22])
      .rect(7, 15, 9, 18, "r")
      .rect(14, 15, 16, 18, "r")
      .ring(11.5, 8.5, 8.2, "y")
      .stamp("  kk  /kkkkkk/ kkkk / kkkk / k  k ", 9, 6),
  "FiAward",
  "群赛 奖项",
);
comp(
  "location",
  "比赛地点",
  (p) =>
    p
      .poly([3, 10, 20, 10, 12, 22, 11, 22])
      .ring(11.5, 9, 8.6, "r")
      .poly([6, 11, 17, 11, 12, 18, 11, 18], "r")
      .ring(11.5, 9, 4.3, "w", 2),
  "LuMapPin",
  "定位",
);
comp("ticket", "参赛报名", (p) =>
  p
    .box(1, 5, 22, 18, "a", 1)
    .rect(14, 6, 15, 8)
    .rect(14, 10, 15, 12)
    .rect(14, 14, 15, 16)
    .disk(1, 11.5, 3)
    .disk(1, 11.5, 1.7, ".")
    .disk(22, 11.5, 3)
    .disk(22, 11.5, 1.7, ".")
    .text("1", 8, 9, "r"),
);
comp("stopwatch-list", "成绩管理", (p) => {
  p.paste(get("competition"), -2, -2, 22)
    .round(8, 8, 23, 23, ".", 5)
    .ring(16, 16, 7, "y")
    .trace([15, 12, 15, 16, 18, 16]);
});
comp("result-entry", "录入成绩", (p) => {
  p.box(2, 2, 19, 21, "w", 1)
    .rect(6, 0, 15, 4)
    .rect(5, 7, 14, 8, "s")
    .rect(5, 11, 11, 12, "s")
    .rect(5, 15, 8, 16, "s");
  p.line(11, 20, 20, 11, ".", 7).line(11, 20, 20, 11, "k", 5).line(11, 20, 20, 11, "y");
});
comp("runner", "体育赛事", (p) =>
  p
    .ring(16, 4, 3.5, "y", 1)
    .trace([3, 10, 7, 6, 12, 7, 16, 11, 20, 9])
    .line(12, 8, 9, 13, "b", 4)
    .trace([9, 14, 15, 15, 17, 21], "k", 3)
    .trace([9, 14, 6, 18, 2, 18], "k", 3)
    .rect(0, 12, 4, 13, "o"),
);
comp("ball", "体育项目", (p) =>
  p
    .ring(11.5, 11.5, 10.7, "w")
    .poly([11, 7, 12, 7, 16, 10, 14, 15, 9, 15, 7, 10])
    .trace([11, 7, 11, 3, 15, 2])
    .trace([8, 11, 3, 9, 3, 7])
    .trace([14, 10, 20, 9, 19, 6])
    .line(9, 14, 6, 18)
    .line(13, 14, 16, 18)
    .rect(10, 19, 13, 20, "g"),
);
comp("versus", "对战", (p) =>
  p
    .poly([1, 1, 6, 2, 21, 17, 17, 21, 2, 6])
    .line(4, 4, 17, 17, "r")
    .line(13, 20, 20, 13, "k", 3)
    .poly([22, 1, 21, 6, 6, 21, 2, 17, 17, 2])
    .line(5, 17, 18, 4, "b")
    .line(3, 13, 10, 20, "k", 3),
);
metric(
  "bar-chart",
  "柱状图",
  (p) => {
    p.trace([2, 2, 2, 20, 21, 20]);
    for (let [x, y, c] of [
      [6, 12, "b"],
      [12, 4, "g"],
      [18, 8, "y"],
    ])
      p.rect(x, y, x + 2, 17, c);
  },
  "LuChartColumn BarChartOutlined",
  "统计",
);
metric(
  "bars",
  "分布图",
  (p) => p.box(2, 10, 6, 20, "p", 0, 1).box(9, 3, 13, 20, "b", 0, 1).box(16, 7, 20, 20, "p", 0, 1),
  "LuChartNoAxesColumn",
);
metric(
  "line-chart",
  "趋势图",
  (p) => {
    p.trace([2, 2, 2, 20, 21, 20]).trace([5, 15, 10, 10, 14, 13, 20, 5], "b");
    for (let [x, y] of [
      [5, 15],
      [10, 10],
      [14, 13],
      [20, 5],
    ])
      p.rect(x - 1, y - 1, x + 2, y + 2);
  },
  "LineChartOutlined",
  "折线图",
);
metric(
  "trend",
  "上升趋势",
  (p) => p.trace([2, 17, 9, 10, 13, 14, 21, 5]).trace([14, 5, 21, 5, 21, 12], "g"),
  "RiseOutlined",
);
metric(
  "combined",
  "综合数据",
  (p) => {
    for (let [x, y] of [
      [2, 15],
      [8, 11],
      [14, 15],
      [20, 9],
    ])
      p.rect(x, y, x + 2, 21, x === 14 ? "s" : "b");
    p.trace([1, 11, 8, 4, 14, 9, 20, 2]);
  },
  "LuChartNoAxesCombined",
);
metric(
  "radar",
  "雷达图",
  (p) => {
    p.poly([11, 0, 12, 0, 23, 8, 19, 21, 4, 21, 0, 8])
      .poly([11, 3, 12, 3, 20, 9, 17, 19, 6, 19, 3, 9], "p")
      .poly([11, 5, 18, 10, 14, 14, 7, 18, 6, 10], "b");
    for (let [x, y] of [
      [11, 2],
      [2, 9],
      [20, 9],
      [5, 20],
      [18, 20],
    ])
      p.line(x, y, 11, 12, "k", 1);
    p.disk(11, 12, 2, "w");
  },
  "RadarChartOutlined",
  "实力",
);
metric(
  "pulse",
  "实时动态",
  (p) => p.trace([1, 12, 5, 12, 9, 3, 13, 20, 17, 9, 19, 12, 21, 12]).rect(8, 3, 10, 6, "r"),
  "LuActivity FiActivity",
  "监控 活动",
);
metric(
  "fit",
  "比例拟合",
  (p) => {
    p.trace([2, 2, 2, 20, 21, 20]).line(5, 17, 20, 4, "b");
    for (let [x, y] of [
      [5, 12],
      [8, 15],
      [10, 9],
      [13, 12],
      [15, 4],
      [19, 9],
    ])
      p.rect(x, y, x + 1, y + 1, "o");
  },
  "",
  "估算",
);
metric(
  "best",
  "个人最佳",
  (p) => {
    p.paste(get("podium"), 0, 4, 20).cut(7, 1, 14, 7);
    spark(p, 17, 5, "o", 4);
    p.rect(16, 4, 19, 7, "y");
  },
  "",
  "最佳成绩 个人纪录 PB",
);
metric(
  "ranking-custom",
  "自定义榜单",
  (p) => {
    p.paste(get("bars"), 0, 0, 21).cut(9, 10, 23, 23);
    p.line(12, 20, 20, 12, "k", 5).line(12, 20, 20, 12, "y");
  },
  "",
  "DIY 排行榜",
);
metric(
  "recap",
  "年度总结",
  (p) => {
    p.box(3, 1, 20, 22, "w", 2)
      .rect(5, 3, 18, 6, "b")
      .rect(8, 10, 9, 16, "g")
      .rect(11, 13, 12, 16, "r")
      .rect(14, 8, 15, 16, "y")
      .rect(7, 18, 16, 18);
    spark(p, 20, 4, "o");
  },
  "",
  "年度报告",
);
metric("scale", "对比分析", (p) =>
  p
    .rect(11, 2, 12, 20)
    .rect(6, 20, 17, 21)
    .rect(3, 5, 20, 6)
    .trace([0, 13, 4, 6, 8, 13], "k", 1)
    .trace([15, 13, 19, 6, 23, 13], "k", 1)
    .round(0, 13, 8, 16, "b", 1)
    .round(15, 13, 23, 16, "r", 1),
);
function person(p, c = "b") {
  return p
    .ring(11.5, 7, 5.8, "w")
    .round(3, 13, 20, 22, "k", 5)
    .round(5, 15, 18, 20, c, 3)
    .rect(7, 17, 9, 18, c === "b" ? "u" : "m");
}
social("user", "个人中心", person, "UserOutlined", "用户 账号");
social(
  "people",
  "选手列表",
  (p) =>
    p
      .ring(15.5, 7, 5, "p")
      .round(10, 13, 22, 20, "k", 4)
      .round(12, 15, 20, 18, "g", 2)
      .disk(8, 8, 6, ".")
      .ring(8, 8, 5, "w")
      .round(0, 13, 16, 22, ".", 4)
      .round(1, 14, 15, 21, "k", 4)
      .round(3, 16, 13, 19, "b", 2),
  "LuUsersRound BsPeople",
  "用户成员",
);
social(
  "team",
  "主办团队",
  (p) => {
    for (const x of [5, 18])
      p.ring(x, 9, 3.7, "p", 1)
        .round(x - 5, 14, x + 5, 19, "k", 3)
        .round(x - 3, 15, x + 3, 18, "g", 1);
    p.disk(11.5, 7, 6, ".")
      .ring(11.5, 7, 5, "w")
      .round(4, 12, 19, 22, ".", 4)
      .round(5, 13, 18, 21, "k", 3)
      .round(7, 15, 16, 19, "b", 2);
  },
  "TeamOutlined",
  "组织者 群组",
);
social(
  "user-add",
  "添加成员",
  (p) => {
    p.paste(get("user"), -2, 1, 21);
    p.cut(13, 9, 23, 20);
    spark(p, 17, 14, "g", 4);
  },
  "UserAddOutlined",
);
social(
  "player",
  "选手资料",
  (p) => {
    p.paste(get("user"), -1, 0, 22);
    p.disk(17.5, 16.5, 6.4, ".").ring(17.5, 16.5, 5.5, "y").rect(17, 14, 18, 19);
  },
  "",
  "WCA 站内选手",
);
social("user-search", "选手搜索", (p) => {
  p.paste(get("user"), -1, 0, 21)
    .disk(15, 15, 6.8, ".")
    .line(16, 16, 21, 21, "k", 3)
    .ring(15, 15, 5.5, "p")
    .rect(13, 14, 14, 15, "w");
});
social(
  "bell",
  "通知",
  (p) =>
    p
      .disk(11.5, 20, 3, "k")
      .rect(10, 0, 13, 3)
      .round(4, 3, 19, 17, "k", 5)
      .round(6, 5, 17, 17, "y", 4)
      .rect(2, 15, 21, 18)
      .rect(5, 14, 18, 16, "y")
      .rect(8, 7, 9, 11, "a")
      .disk(18, 5, 5, ".")
      .disk(18, 5, 3.8, "r"),
  "LuBell",
  "消息 提醒",
);
social(
  "message",
  "我的评论",
  (p) =>
    p
      .poly([5, 15, 14, 15, 5, 22])
      .box(1, 3, 22, 17, "w", 3)
      .poly([7, 15, 10, 15, 7, 18], "w")
      .rect(5, 8, 18, 9, "b")
      .rect(5, 12, 13, 13, "s"),
  "LuMessageCircle",
  "留言 评论 反馈",
);
social(
  "discussion",
  "公式讨论",
  (p) =>
    p
      .box(6, 8, 22, 19, "b", 2)
      .poly([14, 18, 19, 18, 19, 22])
      .box(1, 2, 17, 14, "w", 2)
      .poly([4, 13, 10, 13, 4, 17])
      .rect(5, 6, 13, 7)
      .rect(5, 10, 10, 11, "s"),
  "",
  "社区 对话",
);
social(
  "reply",
  "回复我的",
  (p) =>
    p
      .poly([1, 10, 10, 2, 10, 7, 15, 7, 20, 10, 22, 14, 22, 21, 17, 16, 13, 14, 10, 14, 10, 19])
      .poly([4, 10, 8, 7, 8, 9, 15, 9, 19, 12, 20, 16, 15, 12, 8, 12, 8, 14], "b"),
  "FiCornerUpLeft",
  "返回 回复",
);
social(
  "mail",
  "邮件",
  (p) =>
    p
      .box(1, 4, 22, 19, "w", 2)
      .trace([3, 6, 11, 13, 12, 13, 20, 6])
      .line(4, 16, 8, 12, "s")
      .line(15, 12, 19, 16, "s")
      .rect(10, 12, 13, 14, "r"),
  "FiMail",
  "信箱",
);
social(
  "heart",
  "致谢",
  (p) =>
    p
      .poly([1, 6, 4, 3, 8, 3, 11, 6, 12, 6, 15, 3, 19, 3, 22, 6, 22, 11, 12, 21, 11, 21, 1, 11])
      .poly([3, 7, 5, 5, 8, 5, 11, 8, 12, 8, 15, 5, 18, 5, 20, 7, 20, 10, 12, 18, 11, 18, 3, 10], "r")
      .rect(5, 7, 7, 8, "l"),
  "",
  "喜欢 感谢",
);
social(
  "coffee",
  "赞助",
  (p) =>
    p
      .box(14, 7, 22, 15, "w", 2)
      .round(1, 7, 18, 20, "k", 3)
      .rect(1, 7, 18, 10)
      .round(3, 9, 16, 18, "w", 3)
      .rect(3, 9, 16, 13, "w")
      .rect(1, 20, 20, 21)
      .stamp("rr rr/rrrrr/ rrr /  r  ", 7, 12)
      .rect(6, 2, 7, 5, "o")
      .rect(11, 1, 12, 4, "o"),
  "",
  "支持 请喝咖啡",
);
social(
  "star",
  "收藏",
  (p) =>
    p
      .poly([
        10, 1, 13, 1, 16, 8, 23, 8, 23, 10, 18, 15, 19, 22, 16, 22, 11, 19, 6, 22, 4, 22, 5, 15, 0, 10, 0, 8,
        7, 8,
      ])
      .poly([11, 5, 12, 5, 14, 10, 20, 10, 16, 14, 17, 19, 11, 16, 6, 19, 7, 14, 3, 10, 9, 10], "y")
      .rect(10, 9, 12, 11, "a"),
  "LuStar",
  "星标",
);
social("chat-support", "在线客服", (p) =>
  p
    .ring(11.5, 11, 10, "w")
    .cut(0, 11, 23, 23)
    .box(1, 10, 7, 18, "b", 2)
    .box(16, 10, 22, 18, "b", 2)
    .trace([19, 18, 16, 21, 11, 21])
    .rect(10, 20, 13, 22, "g"),
);
social(
  "login",
  "登录",
  (p) =>
    p
      .box(10, 2, 21, 21, "p", 2)
      .cut(9, 6, 15, 17)
      .rect(2, 11, 14, 12, "b")
      .trace([9, 6, 14, 11, 14, 12, 9, 17], "b"),
  "LuLogIn",
  "WCA 授权",
);
social("logout", "退出登录", (p) =>
  p
    .box(2, 2, 13, 21, "p", 2)
    .cut(9, 6, 15, 17)
    .rect(9, 11, 21, 12, "r")
    .trace([16, 6, 21, 11, 21, 12, 16, 17], "r"),
);
social(
  "verified",
  "认证通过",
  (p) => {
    p.poly([2, 5, 11, 1, 12, 1, 21, 5, 21, 13, 18, 18, 12, 22, 11, 22, 5, 18, 2, 13]).poly(
      [4, 6, 11, 3, 12, 3, 19, 6, 19, 13, 16, 17, 12, 20, 11, 20, 7, 17, 4, 13],
      "m",
    );
    check(p, 6, 12, "k");
  },
  "SafetyCertificateOutlined",
  "安全 权限 授权",
);
admin("dashboard", "管理后台", (p) =>
  p
    .box(1, 2, 22, 21, "w", 2)
    .rect(3, 4, 20, 7, "b")
    .rect(3, 8, 20, 9)
    .rect(8, 9, 9, 19)
    .rect(12, 12, 18, 13, "g")
    .rect(12, 16, 16, 17, "s")
    .rect(5, 5, 6, 6, "w"),
);
admin("organizer", "主办方", (p) => {
  p.box(4, 1, 16, 21, "p", 1).box(15, 8, 21, 21, "b", 1).rect(1, 20, 22, 21).rect(9, 16, 11, 19);
  for (let x of [7, 12]) for (let y of [4, 8, 12]) p.rect(x, y, x + 1, y + 1);
});
admin("create-event", "创建比赛", (p) => {
  calendar(p);
  p.round(10, 10, 23, 23, ".", 1);
  spark(p, 16, 16, "g", 5);
});
admin("approval", "群赛审批", (p) => {
  p.box(3, 3, 20, 22, "w", 2).box(7, 1, 16, 6, "y", 1, 1).rect(7, 9, 13, 10, "s");
  check(p, 6, 15);
});
admin("manage", "管理赛事", (p) => {
  p.paste(get("calendar"), 0, 0, 20).disk(16.5, 16.5, 7.5, ".").paste(cog(new Pixel(), "y"), 10, 10, 14);
});
admin("user-admin", "用户管理", (p) =>
  p.paste(get("user"), -2, 0, 22).disk(16.5, 16.5, 7.5, ".").paste(cog(new Pixel(), "g"), 10, 10, 14),
);
admin("moderate", "评论管理", (p) =>
  p.paste(get("message"), 0, 0, 21).disk(16.5, 16.5, 7.5, ".").paste(get("verified"), 10, 10, 14),
);
admin("megaphone", "网站公告", (p) =>
  p
    .poly([1, 8, 8, 8, 19, 2, 19, 20, 8, 14, 1, 14])
    .rect(4, 13, 8, 21)
    .rect(6, 16, 6, 19, "s")
    .rect(3, 10, 8, 12, "y")
    .poly([10, 9, 17, 6, 17, 16, 10, 13], "r")
    .rect(21, 9, 23, 11, "o")
    .rect(21, 4, 22, 5, "o")
    .rect(21, 15, 22, 16, "o"),
);
admin("ad", "广告位", (p) =>
  p.box(1, 3, 22, 18, "w", 2).text("AD", 5, 6, "b", 2).rect(6, 19, 7, 21).rect(16, 19, 17, 21),
);
admin(
  "server",
  "服务器",
  (p) => {
    for (let y of [3, 13])
      p.box(1, y, 22, y + 7, "p", 2)
        .rect(5, y + 3, 7, y + 4, "g")
        .rect(13, y + 3, 18, y + 4);
  },
  "LuServer",
  "服务",
);
admin("monitor", "服务器监控", (p) =>
  p
    .box(1, 2, 22, 18, "w", 2)
    .rect(10, 19, 13, 21)
    .rect(6, 21, 17, 22)
    .trace([4, 10, 7, 10, 10, 6, 13, 14, 16, 9, 19, 9], "g"),
);
admin(
  "cpu",
  "处理器",
  (p) => {
    for (let i = 0; i < 4; i++) {
      for (let x of [7, 11, 15]) p.rect(x, 1, x + 1, 4);
      p.rot();
    }
    p.box(4, 4, 19, 19, "p", 2).box(8, 8, 15, 15, "b", 1, 1);
  },
  "LuCpu",
  "CPU",
);
admin(
  "memory",
  "内存",
  (p) => {
    p.box(1, 5, 22, 17, "g", 1);
    for (let x of [4, 10, 16]) p.rect(x, 8, x + 3, 13);
    for (let x = 3; x <= 19; x += 3) p.rect(x, 18, x + 1, 19, "y");
  },
  "LuMemoryStick",
  "RAM",
);
admin(
  "database",
  "用户 KV",
  (p) =>
    p
      .box(3, 3, 20, 21, "p", 3)
      .ring(11.5, 5.5, 9, "b", 2, "k", 4.5)
      .rect(4, 12, 19, 13)
      .rect(6, 15, 7, 16, "g")
      .rect(4, 17, 19, 18),
  "",
  "数据存储",
);
admin("bot", "助手", (p) =>
  p
    .rect(11, 3, 12, 8)
    .round(9, 0, 14, 5, "r", 2)
    .box(2, 6, 21, 21, "p", 3)
    .rect(0, 11, 2, 16)
    .rect(21, 11, 23, 16)
    .rect(6, 10, 8, 13, "b")
    .rect(15, 10, 17, 13, "b")
    .rect(9, 16, 14, 17),
);
admin("lab", "测试", (p) =>
  p
    .poly([8, 2, 15, 2, 15, 9, 22, 19, 22, 21, 1, 21, 1, 19, 8, 9])
    .rect(6, 1, 17, 3)
    .poly([10, 4, 13, 4, 13, 10, 19, 19, 4, 19, 10, 10], "p")
    .poly([8, 13, 15, 13, 19, 19, 4, 19], "g")
    .rect(8, 16, 10, 17, "m")
    .rect(11, 9, 12, 10, "b"),
);
