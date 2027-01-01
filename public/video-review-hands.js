// One classic worker per scan: the WASM graph owns temporal state.
const base = `${self.location.origin}/vendor/mediapipe/1.5.0`;
// Keep this dedicated worker offline apart from its four static assets.
// The task framework also contains optional network/metrics transports.
const resources = new Set(
  ["vision_bundle.js", "vision_wasm_internal.js", "vision_wasm_internal.wasm", "hand_landmarker.task"].map(
    (file) => `${base}/${file}`,
  ),
);
const load = self.fetch.bind(self);
const scripts = self.importScripts.bind(self);
function local(url) {
  const path = new URL(url, self.location.href).href;
  if (!resources.has(path)) throw Error("Unexpected hand model resource");
  return path;
}
self.fetch = async (url) =>
  load(local(url instanceof Request ? url.url : url), { mode: "same-origin", redirect: "error" });
self.importScripts = (...urls) => scripts(...urls.map(local));
self.XMLHttpRequest = self.WebSocket = self.EventSource = undefined;
importScripts(`${base}/vision_bundle.js`);

let detector;
self.onmessage = async ({ data }) => {
  try {
    if ("model" in data) {
      const model = data.model
        ? { modelAssetBuffer: data.model }
        : { modelAssetPath: `${base}/hand_landmarker.task` };
      detector = await self.Vision.HandLandmarker.createFromOptions(
        await self.Vision.FilesetResolver.forVisionTasks(base),
        {
          baseOptions: { ...model, delegate: "CPU" },
          runningMode: "VIDEO",
          numHands: data.numHands === 3 ? 3 : 2,
          minHandDetectionConfidence: 0.35,
          minHandPresenceConfidence: 0.4,
        },
      );
      self.postMessage([]);
      return;
    }
    const { landmarks } = detector.detectForVideo(data.pixels, data.time * 1000);
    self.postMessage(landmarks);
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
