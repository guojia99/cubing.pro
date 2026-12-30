import { spawnSync } from "node:child_process";
import { freemem } from "node:os";

function staticBuildEnv() {
  const env = { ...process.env, NEXT_OUTPUT_EXPORT: "1" };
  // Decide once so Next and its workers use the same config as memory fluctuates.
  const available = Math.min(
    process.availableMemory?.() ?? freemem(),
    process.constrainedMemory?.() || Infinity,
  );
  env.CUBE_BUILD_LOW_MEMORY ??= available <= 4 * 1024 ** 3 ? "1" : "0";
  if (env.CUBE_BUILD_LOW_MEMORY !== "1") return env;

  console.log("[build:static] Low-memory mode (CUBE_BUILD_LOW_MEMORY=1)");
  // SWC minification uses the libuv pool. Keep room for native allocations,
  // but give the TypeScript worker more than Node's default heap on a 2 GiB VM.
  env.UV_THREADPOOL_SIZE ??= "1";
  const options = env.NODE_OPTIONS ?? "";
  const defaults = [];
  if (!/--max[-_](?:old[-_]space|heap)[-_]size/.test(options)) {
    defaults.push("--max-old-space-size=1408");
  }
  if (!/--max[-_]semi[-_]space[-_]size/.test(options)) {
    defaults.push("--max-semi-space-size=8");
  }
  env.NODE_OPTIONS = [options, ...defaults].filter(Boolean).join(" ");
  return env;
}

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

let status = 1;
try {
  status = run(process.execPath, ["scripts/prepare-static-export.mjs"]);
  if (status === 0) {
    const env = staticBuildEnv();
    const args = ["node_modules/next/dist/bin/next", "build"];
    if (env.CUBE_BUILD_LOW_MEMORY === "1") {
      // Next normally runs ESLint and TypeScript workers in parallel.
      console.log("[build:static] Running ESLint separately before the Next.js build");
      status = run(process.execPath, ["node_modules/eslint/bin/eslint.js", "src"], env);
      if (status === 0) {
        console.log("[build:static] ESLint passed; skipping duplicate lint in Next.js");
        args.push("--no-lint");
      }
    }
    if (status === 0) status = run(process.execPath, args, env);
  }
  if (status === 0) status = run(process.execPath, ["scripts/post-static-export.mjs"]);
} catch (error) {
  console.error(error);
  status = 1;
} finally {
  // Restoration must not hide a failed compile, catalog request or export check.
  const restored = run(process.execPath, ["scripts/restore-static-export.mjs"]);
  if (status === 0) status = restored;
}
process.exitCode = status;
