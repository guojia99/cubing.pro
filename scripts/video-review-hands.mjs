// Explicit opt-in for local dev and footage tests. Never run as part of install/build.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const target = new URL("../public/vendor/mediapipe/1.5.0/hand_landmarker.task", import.meta.url);
const source = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const expected = "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1";
const local = await readFile(target).catch((error) => {
  if (error.code !== "ENOENT") throw error;
});
async function getModel() {
  const response = await fetch(source, { redirect: "error", signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw Error(`Hand model download failed (${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}
const model = local ?? (await getModel());
if (createHash("sha256").update(model).digest("hex") !== expected)
  throw Error(`Unexpected model SHA-256. Check ${target.pathname} and the upstream release.`);
if (!local) await writeFile(target, model, { flag: "wx" });
console.log(`Verified MediaPipe Hand Landmarker (float16/1): ${target.pathname}`);
