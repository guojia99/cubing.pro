# OpenCV.js 4.11.0

This single-file build of [OpenCV 4.11.0](https://github.com/opencv/opencv/tree/4.11.0) includes embedded WASM. The [binding configuration](../../../../scripts/player-card-opencv.config.py) selects the functions needed by the site. The runtime, licenses and provenance are served from the same origin.

- [Player cards](../../../../docs/player-card-grabcut.md) load the runtime in a worker for the experimental GrabCut tool. The implementation notes include rebuild instructions.
- [Video review](../../../../docs/features/detail/video-review.md) loads the runtime on demand for RGB to HSV conversion during local video analysis.
