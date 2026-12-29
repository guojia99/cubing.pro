import { routes, custom, aliases, alias, get, set } from "./grid.mjs";

import "./business.mjs";
import "./ui.mjs";
import "./more.mjs";

alias("radar", "LuRadar");
alias("help", "LuCircleHelp");
alias("external", "LuExternalLink");
alias("play-circle", "LuMusic2");
alias("upload", "LuUpload");
alias("cube", "LuBox");
alias("globe", "LuOrbit");
alias("star", "LuSparkles");
alias("system", "LuMonitor");
alias("mobile", "LuSmartphone");
alias("search", "LuSearchX");
alias("home", "LuHouse");
alias("book", "LuBookOpen");
alias("apps", "LuLayoutGrid LuGrid3X3");
alias("more", "LuEllipsis");
alias("trophy", "LuTrophy");
alias("github", "LuGithub");
alias("discussion", "LuMessageSquare");
alias("calendar", "LuCalendarDays");
alias("people", "LuUsers");
alias("wrench", "LuWrench");
alias("speed", "LuGauge");
alias("sliders", "LuSettings2");
alias("sort", "LuArrowDownWideNarrow");
alias("move", "LuGripVertical");
alias("plus", "LuPlus");
const comp = set("comp");
comp("event-results", "分项目成绩", (p) => {
  p.paste(get("event-333"), -1, 0, 17);
  p.round(8, 9, 23, 22, ".", 2)
    .rect(9, 17, 11, 21, "g")
    .rect(14, 13, 16, 21, "b")
    .rect(19, 10, 21, 21, "y")
    .rect(8, 20, 22, 21);
});
const admin = set("admin");
admin("group-admin", "群组管理", (p) =>
  p.paste(get("team"), -1, -1, 21).disk(17, 17, 7.5, ".").paste(get("settings"), 10, 10, 14),
);
const tool = set("tool");
tool("puzzle-draw", "魔方绘图", (p) =>
  p
    .paste(get("event-333"), 0, 0, 21)
    .cut(12, 11, 23, 23)
    .line(11, 21, 21, 11, ".", 7)
    .line(11, 21, 21, 11, "k", 5)
    .line(11, 21, 21, 11, "o", 2)
    .rect(9, 21, 11, 23),
);
aliases.SiBytedance = "event-results";
Object.assign(routes, {
  welcome: "home",
  "buy-coffee": "coffee",
  changelog: "changelog",
  "external-links": "link",
  advertisement: "ad",
  settings: "settings",
  "user-kv-data": "database",
  login: "login",
  "auth-callback": "verified",
  "old-login": "login",
  "user-formula-discussions": "discussion",
  "user-comments": "message",
  "user-notifications": "bell",
  "user-formula-replies": "reply",
  "user-profile": "user",
  "admin-organizers": "organizer",
  "admin-organizers-comps": "competitions",
  "admin-organizers-create": "create-event",
  "admin-organizers-details": "competition",
  "admin-organizers-group": "group-admin",
  "admin-organizers-result": "stopwatch-list",
  "admin-organizers-list": "team",
  "admin-organizers-comp-result": "result-entry",
  "admin-admins": "dashboard",
  "admin-competition-approvals": "approval",
  "admin-competition-manage": "manage",
  "admin-formula-comments": "moderate",
  "admin-users": "user-admin",
  "admin-manage-organizers": "organizer",
  "admin-manage-groups": "group-admin",
  "admin-diy-ranking": "ranking-custom",
  "admin-acknowledgments": "heart",
  "admin-site-announcement": "megaphone",
  "admin-advertisements": "ad",
  "admin-server-monitor": "monitor",
  "admin-other-links": "link",
  "admin-sports": "runner",
  "admin-sports-events": "ball",
  "algs-list": "book",
  "algs-custom": "bookmarked",
  "algs-shared": "shared-book",
  "algs-detail": "formula",
  "tool-bld-d": "blind",
  "tool-bld-pingyin": "pinyin",
  "tool-associative-words": "associate",
  "tool-mbld-d": "multi-blind",
  "tool-team-match": "team-match",
  "draw-player-card": "player-card",
  "draw-sq1": "event-sq1",
  "draw-minx": "event-minx",
  "draw-sk": "event-skewb",
  "draw-py": "event-pyram",
  "draw-fto": "event-fto",
  "tool-fr": "fr",
  "tool-csp-practice": "csp",
  "tool-pbl-practice": "event-sq1",
  "tool-video-review": "film",
  "tool-two-solver": "two-solver",
  "tool-two-one-look": "one-look",
  "tool-f2l-solver": "f2l",
  test: "lab",
  "wca-comps": "calendar",
  "wca-player": "player",
  "wca-summary": "recap",
  "wca-players": "user-search",
  "wca-proportion-estimation": "fit",
  "wca-statistics": "stats",
  "wca-custom-ranking": "best",
  "wca-rating-ranking": "podium",
  "wca-diy-ranking": "ranking-custom",
  "competition-detail": "competition",
  "player-detail": "player",
  "gc-static": "podium",
  "gc-records": "record",
  "gc-events": "flag",
  "gc-competitions": "competitions",
  "gc-players": "people",
  "gc-pktimer": "pk",
});
const nav = {
  welcome: "home",
  algs: "book",
  "group-competitions": "trophy",
  wca: "stats",
  tools: "tools",
  more: "apps",
  "nav.tools.draw": "puzzle-draw",
};
const glyphs = {
  "↗": "external",
  "✅": "success",
  "❌": "error",
  "🥇": "gold",
  "🥈": "silver",
  "🥉": "bronze",
  "⚙": "settings",
  "❤": "heart",
  "🖼": "image",
  "🔗": "link",
  "📊": "bar-chart",
  "🤖": "bot",
  "📢": "megaphone",
  "💬": "message",
  "🏷": "tag",
  "📝": "write",
  "⏱": "timer",
  "🏃": "runner",
  "👥": "people",
  "📋": "tasks",
  "🏢": "organizer",
  "👨‍👩‍👧‍👦": "team",
  "📁": "folder",
  "🏆": "trophy",
  "📈": "trend",
  "➕": "plus",
  "✎": "pencil",
  "▶": "play",
  "🚩": "flag",
  "⚡": "record",
  "👈": "arrow-left",
  "👇": "arrow-down",
  "↔": "swap",
};
Object.assign(custom, {
  "views/Welcome/HomeIllustration.tsx": {
    "variant=cube": "event-333",
    "variant=draw": "puzzle-draw",
    "variant=competition": "trophy",
  },
  "views/Algs/utils/randomPickIcon.ts": { RANDOM_PICK_ICON_SVG: "wheel" },
  "views/Welcome/WelcomeInfoCards.tsx": { LuPencilRuler: "puzzle-draw" },
  "components/layout/ToolIcon.tsx": {
    LuUsers: "team-match",
    LuShuffle: "fr",
    LuAperture: "csp",
    LuLayers: "event-sq1",
    LuEye: "one-look",
    LuIdCard: "player-card",
  },
  "views/Competition/CompetitionComponents/CompetitionResults.tsx": {
    ProductOutlined: "record",
    SiCodeforces: "podium",
    SiBytedance: "event-results",
  },
  "views/Competition/CompetitionView.tsx": { ProductOutlined: "competition" },
  "views/Algs/components/AlgsModal.tsx": { close: "close", copied: "check", copy: "copy" },
  "views/Algs/components/FormulaPracticeModal.tsx": { close: "close" },
  "components/ui/color-mode.tsx": { sun: "sun", moon: "moon" },
  "views/DrawTools/components/DrawPalette.tsx": { DownloadIcon: "download" },
  "views/DrawTools/components/ColorPalette.tsx": { isSelected: "check" },
});
export { nav, glyphs };
