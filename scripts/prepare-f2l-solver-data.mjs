import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.resolve(root, "../cubing-pro/build/Algs/algs/3x3");
const output = path.join(root, "public/f2l-solver/data");
const categories = {
  f2l: ["f2l", "F2L"],
  advancedF2l: ["adv-f2l", "Advanced F2L"],
  pseudoslotting: ["psf2l", "Pseudoslotting"],
  zbls: ["zbls", "ZBLS"],
  wv: ["wv", "WV"],
  sv: ["sv", "SV"],
};
await mkdir(output, { recursive: true });
const manifest = { source: "../cubing-pro/build/Algs/algs/3x3", categories: {} };
for (const [key, [directory, classId]] of Object.entries(categories)) {
  const raw = JSON.parse(await readFile(path.join(sourceRoot, directory, "algs_info.json"), "utf8"));
  const records = Object.values(raw).map((item) => ({
    name: item.name,
    group: item.group,
    set: item.algset,
    algs: item.a,
  }));
  const text = `${JSON.stringify({ key, classId, records })}\n`;
  await writeFile(path.join(output, `${key}.json`), text);
  manifest.categories[key] = { classId, cases: records.length, algorithms: records.reduce((sum, row) => sum + row.algs.length, 0) };
}
await writeFile(path.join(output, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Prepared ${Object.keys(categories).length} F2L libraries in public/f2l-solver/data.`);
