import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import navigation from "../../src/lib/navigation.ts";
import pixel from "../../src/components/PixelIcon/index.tsx";

const { PixelIcon, EventIcon, eventIcon, eventIds, routeIds } = pixel;
const read = (file) => readFileSync(new URL("../../" + file, import.meta.url), "utf8");
const html = read("public/icons/index.html");
const data = JSON.parse(
  html.match(/<script id="icon-data" type="application\/json">([\s\S]+?)<\/script>/)[1],
);
const render = (component, props) => renderToStaticMarkup(createElement(component, props));

test("v1 原稿保持不变，维护版无需加载外部资源", () => {
  const original = read("docs/design/icons/archive/v1/index.html");
  assert.equal(
    createHash("sha256").update(original).digest("hex"),
    "458266d3237d80c2ce275c1cb69528bdaac7fa420a89d5c6ce8d4d918e916f43",
  );
  assert.doesNotMatch(html, /<(script|img|iframe)\b[^>]*\bsrc=|<link[^>]+href="(?!data:)|\/Users\//i);
  assert.doesNotMatch(html, /FAVICON_DATA|ICON_DATA|\/\*(GALLERY|STYLES)\*\/|<!--BRAND-->/);
  for (const letter of "Cubing") assert.equal(html.split(`data-letter="${letter}"`).length - 1, 2);
});

test("每个图标的 React 输出与网页的像素路径、色板和小尺寸稿一致", () => {
  for (const icon of data.list)
    for (const mode of ["light", "dark", "mono"])
      for (const size of [16, 24, 32, 48, 72]) {
        const svg = render(PixelIcon, { name: icon.id, size, mode });
        const small = icon.compact && [16, 32].includes(size);
        const grid = small ? 16 : 24;
        assert(svg.includes(`width="${size}" height="${size}" viewBox="0 0 ${grid} ${grid}"`), icon.id);
        const paths = Object.entries(small ? icon.compact : icon.data);
        assert.equal((svg.match(/<path /g) ?? []).length, paths.length);
        for (const [key, d] of paths) {
          const fill =
            mode === "mono"
              ? `currentColor" fill-opacity="${data.opacity[key]}`
              : (mode === "dark" ? data.night : data.colors)[key];
          assert(svg.includes(`d="${d}" fill="${fill}"`), `${icon.id} / ${mode} / ${size}`);
        }
      }
});

test("事件编号、兼容别名和路由均指向图库中的图标", () => {
  const ids = new Set(data.list.map((i) => i.id));
  assert.deepEqual(eventIds, data.events);
  for (const [code, id] of Object.entries(data.events)) {
    assert(ids.has(id));
    assert.equal(eventIcon(code), id);
    assert.match(render(EventIcon, { event: code }), /role="img" aria-label=".+?"/);
  }
  assert.equal(eventIcon(" 333BF "), "event-333bf");
  assert.equal(eventIcon("unknown"), "cube");
  assert.equal(eventIcon("constructor"), "cube");
  for (const { id, icon } of data.routes) assert.equal(routeIds[id], icon);
});

test("工具菜单中的练习和绘图入口均保留翻译键并使用对应路由图标", () => {
  const links = data.menuLinks.filter(({ path }) => /^\/(tools|draw-tools)\//.test(path));
  assert.deepEqual(
    links,
    [...navigation.PRACTICE_TOOLS, ...navigation.DRAW_TOOLS].map(({ labelKey, href, toolId }) => ({
      key: labelKey,
      path: href,
      icon: routeIds[toolId],
    })),
  );
});

test("装饰、可访问名称和手动网格选项", () => {
  assert.match(render(PixelIcon, { name: "home" }), /aria-hidden="true"/);
  const message = render(PixelIcon, { name: "message" });
  assert.match(message, /aria-hidden="true"/);
  assert.doesNotMatch(message, /我的评论/);
  assert.match(render(PixelIcon, { name: "message", label: "Mes commentaires" }), /aria-label="Mes commentaires"/);
  assert.match(
    render(PixelIcon, { name: "home", label: "首页", compact: true }),
    /viewBox="0 0 16 16".*role="img" aria-label="首页"/,
  );
  assert.match(render(PixelIcon, { name: "home", size: 16, compact: false }), /viewBox="0 0 24 24"/);
  assert.match(render(EventIcon, { event: "333bf", label: "Blindfolded" }), /aria-label="Blindfolded"/);
});
