// Store only the usage index, so the archived library can rebuild without the application.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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
  const config = read("config/routes.ts");
  const routes = Array.from(
    config.matchAll(/\bid:\s*['"]([^'"]+)['"],\s*name:\s*['"]([^'"]+)['"],\s*pattern:\s*['"]([^'"]+)['"]/g),
    ([, id, name, path]) => ({ id, name, path }),
  );
  assert.equal(routes.length, config.match(/\bid:\s*['"]/g)?.length, "请检查 routes.ts 路由格式");
  const menuLinks = Array.from(
    read("lib/navigation.ts").matchAll(/labelKey:\s*['"]([^'"]+)['"],\s*href:\s*['"]([^'"]+)['"]/g),
    ([, key, path]) => ({ key, path }),
  );
  const css = read("components/CubeIcon/cube_icon_map.css").replace(/\/\*.*?\*\//gs, "");
  const codes = Array.from(css.matchAll(/\.cubing-icon\.cubing-icon-([^:\s]+):before/g), (m) => m[1]);
  const eventSource = read("views/Wca/utils/events.ts");
  const excluded = new Set(stringList(eventSource, "EXCLUDED_EVENTS"));
  const wca = stringList(eventSource, "eventOrder").filter((code) => !excluded.has(code));
  for (const [name, items] of Object.entries({ routes, menuLinks, codes, wca, imports }))
    assert(items.length, `扫描结果为空 ${name}`);
  return { routes, menuLinks, codes, wca, imports };
}
