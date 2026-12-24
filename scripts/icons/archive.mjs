// Package the checked-in site and its authoring files. Keep the bulk SVG export out of public/.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import pixel from "../../src/components/PixelIcon/index.tsx";

const root = fileURLToPath(new URL("../../", import.meta.url));
const html = readFileSync(join(root, "public/icons/index.html"), "utf8");
const {
  list,
  groups,
  summ,
  nav,
  menuLinks,
  events,
  routes,
  imports,
  custom,
  refs: sourceFiles,
  glyphs: symbols,
} = JSON.parse(html.match(/<script id="icon-data" type="application\/json">([\s\S]+?)<\/script>/)[1]);
const parent = join(root, "build");
mkdirSync(parent, { recursive: true });
const folder = mkdtempSync(join(parent, `cubingpro-icons-${new Date().toISOString().slice(0, 10)}-`));
function target(path) {
  const file = join(folder, path);
  mkdirSync(dirname(file), { recursive: true });
  return file;
}
function saveJson(file, value) {
  writeFileSync(target(file), JSON.stringify(value, null, 2) + "\n");
}
const files = [
  "public/icons/index.html",
  "src/components/PixelIcon/index.tsx",
  "src/components/PixelIcon/pixel-data.ts",
  "docs/design/icons/README.md",
  "docs/design/icons/archive/v1/index.html",
  ...readdirSync(join(root, "scripts/icons"))
    .filter((name) => /\.(mjs|js|html|css|json)$/.test(name))
    .map((name) => "scripts/icons/" + name),
  ...["cubingpro.svg", "cubingpro-dark.svg", "favicon.ico"].map((name) => "scripts/icons/brand/" + name),
];
for (const path of files) copyFileSync(join(root, path), target(path));
writeFileSync(
  target("README.md"),
  `# CubingPro 像素图标库\n\n用浏览器打开 [图标库](public/icons/index.html)。[原始设计稿](docs/design/icons/archive/v1/index.html) 与维护版均可离线使用。\n\n[维护指南](docs/design/icons/README.md) 包含独立重建方法。展开 assets 目录可直接取用 ${summ.icons} 枚图标、各主题 SVG 集合和页面对照表。\n`,
);
saveJson(
  "assets/catalog.json",
  list.map(({ id, label, group, keywords, compact }) => ({
    id,
    label,
    category: groups[group],
    keywords,
    grid: 24,
    small: !!compact,
  })),
);
saveJson("assets/mapping.json", { routes, nav, menuLinks, events, imports, custom, sourceFiles, symbols });
for (const mode of ["light", "dark", "mono"]) {
  const sprite = [];
  for (const { id, label, compact } of list) {
    for (const size of compact ? [24, 16] : [24]) {
      const svg = renderToStaticMarkup(createElement(pixel.PixelIcon, { name: id, label, mode, size }));
      writeFileSync(target(`assets/${size === 16 ? "compact/" : ""}${mode}/${id}.svg`), svg);
      const body = svg.slice(svg.indexOf(">") + 1, -6);
      sprite.push(
        `<symbol id="cp-${id}${size === 16 ? "-16" : ""}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${body}</symbol>`,
      );
    }
  }
  writeFileSync(
    target(`assets/sprites/${mode}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg">\n${sprite.join("\n")}\n</svg>`,
  );
}
console.log(`已导出 ${folder}`);
try {
  execFileSync("zip", ["-q", "-X", "-r", basename(folder) + ".zip", basename(folder)], { cwd: parent });
  console.log(`已存档 ${folder}.zip`);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  console.log("未找到 zip 命令，可直接使用上面的完整目录。");
}
