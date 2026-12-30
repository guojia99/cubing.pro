declare module "jsfeat" {
  interface Matrix {
    cols: number;
    rows: number;
    data: Uint8Array;
  }
  class Pyramid {
    constructor(levels: number);
    data: Matrix[];
    allocate(w: number, h: number, type: number): void;
    build(first: Matrix): void;
  }
  const jsfeat: {
    U8C1_t: number;
    pyramid_t: typeof Pyramid;
    imgproc: { grayscale(data: Uint8ClampedArray, w: number, h: number, dst: Matrix): void };
    optical_flow_lk: {
      track(
        a: Pyramid,
        b: Pyramid,
        p: Float32Array,
        q: Float32Array,
        count: number,
        window: number,
        iterations: number,
        status: Uint8Array,
      ): void;
    };
  };
  export default jsfeat;
}
