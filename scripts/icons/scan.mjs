// Store only the usage index, so the archived library can rebuild without the application.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../../src/", import.meta.url));
const read = (file) => readFileSync(join(src, file), "utf8");

function stringList(text, name) {
  const list = text.match(new RegExp(`const ${name}\\s*=\\s*\\[([^\\]]+)\\]`));
  assert(list, `未找到 ${name}`);
  return Array.from(list[1].matchAll(/['"]([^'"]+)['"]/g), (m) => m[1]);
}

export function scan() {
  const imports = [];
  const files = readdirSync(src, { recursive: true })
    .map((file) => file.split(sep).join("/"))
    .sort();
  for (const file of files) {
    if (!/\.tsx?$/.test(file) || /^(vendor|components\/PixelIcon)\/|\.test\./.test(file)) continue;
    const namedImport = /import\s*\{([^{}]+)\}\s*from\s*['"](react-icons\/[^'"]+|@ant-design\/icons)['"]/g;
    for (const [, raw, lib] of read(file).matchAll(namedImport)) {
      const names = raw
        .split(",")
        .map((part) => part.trim().split(/\s+as\s+/)[0])
        .filter(Boolean);
      imports.push({ file, lib, names });
    }
  }
  // Only --sync needs the application and tsx. Archived builds use usage.json without dependencies.
  const { require: loadTS } = createRequire(import.meta.url)("tsx/cjs/api");
  const { APP_ROUTES } = loadTS("../../src/config/routes.ts", import.meta.url);
  const { MAIN_NAV } = loadTS("../../src/lib/navigation.ts", import.meta.url);
  const routes = APP_ROUTES.map(({ id, name, pattern }) => ({ id, name, path: pattern }));
  const menuLinks = [];
  function collectLinks(items) {
    for (const { labelKey, href, children } of items) {
      if (href) menuLinks.push({ key: labelKey, path: href });
      if (children) collectLinks(children);
    }
  }
  collectLinks(MAIN_NAV);
  const css = read("components/CubeIcon/cube_icon_map.css").replace(/\/\*.*?\*\//gs, "");
  const codes = Array.from(css.matchAll(/\.cubing-icon\.cubing-icon-([^:\s]+):before/g), (m) => m[1]);
  const eventSource = read("views/Wca/utils/events.ts");
  const excluded = new Set(stringList(eventSource, "EXCLUDED_EVENTS"));
  const wca = stringList(eventSource, "eventOrder").filter((code) => !excluded.has(code));
  for (const [name, items] of Object.entries({ routes, menuLinks, codes, wca, imports }))
    assert(items.length, `扫描结果为空 ${name}`);
  return { routes, menuLinks, codes, wca, imports };
}
