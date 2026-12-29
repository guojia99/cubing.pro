import type { Pixels } from "./vision";

// Only bind the subset shipped with the site's same-origin OpenCV.js build.
type Mat = { data: Uint8Array; delete(): void };
type OpenCV = {
  Mat: new (rows?: number, cols?: number, type?: number) => Mat;
  CV_8UC4: number;
  COLOR_RGB2HSV: number;
  cvtColor(src: Mat, dst: Mat, code: number): void;
};
let loading: Promise<OpenCV> | undefined;
function loadOpenCV() {
  if (!loading) {
    const script = document.createElement("script");
    script.src = "/vendor/opencv/4.11.0/opencv.js";
    let timer: ReturnType<typeof setTimeout>;
    loading = new Promise<OpenCV>((resolve, reject) => {
      timer = setTimeout(() => reject(Error("OpenCV timeout")), 15000);
      script.onerror = () => reject(Error("OpenCV unavailable"));
      script.onload = () => {
        const { cv } = window as Window & { cv?: Promise<OpenCV> };
        Promise.resolve(cv).then((module) => {
          if (module?.cvtColor && module.COLOR_RGB2HSV != null) resolve(module);
          else reject(Error("HSV conversion unavailable"));
        }, reject);
      };
      document.head.appendChild(script);
    })
      .finally(() => {
        clearTimeout(timer);
        script.remove();
      })
      .catch((error) => {
        // A failed load is retryable when the user rescans.
        loading = undefined;
        throw error;
      });
  }
  return loading;
}

// Allocate once per scan. The returned HSV view is valid until the next
// conversion, so consumers must finish reading it before advancing a frame.
export async function createConverter(width: number, height: number) {
  const cv = await loadOpenCV();
  const rgba = new cv.Mat(height, width, cv.CV_8UC4);
  try {
    const out = new cv.Mat();
    return {
      hsv(pixels: Pixels) {
        rgba.data.set(pixels.data);
        cv.cvtColor(rgba, out, cv.COLOR_RGB2HSV);
        return out.data;
      },
      dispose() {
        out.delete();
        rgba.delete();
      },
    };
  } catch (error) {
    rgba.delete();
    throw error;
  }
}
