"""Export local camera evidence for 3x3 footage. No scramble, solution or BLE input.

Usage: python video-review-alignment.py CUBED_CORE_SOURCE RUNTIME MOVIE [--camera] [--region X Y W H] > evidence.json
Requires cubed-core v1.1.0 source, camera-tracker-v1-runtime, OpenCV, NumPy and ONNX Runtime.
"""

import argparse
import hashlib
import json
import math
from pathlib import Path
import sys

import cv2
import onnxruntime as ort


def main(source, runtime, movie, region, camera=False):
    if region:
        x, y, w, h = region
        if not (0 <= x < x+w <= 1 and 0 <= y < y+h <= 1):
            raise ValueError('Expected normalized X Y W H inside the video')
    model = runtime / 'artifacts/alignment-classifier.onnx'
    digest = hashlib.sha256(model.read_bytes()).hexdigest()
    if digest != 'e314ed3e89f5535634618a0b40b0c2fe733dd2fd188d3daa2ab9206726dacf96':
        raise ValueError('Expected the official camera-tracker-v1 alignment classifier (v7)')
    sys.path[:0] = [str(source), str(source / 'src')]
    from detect.onnx_runtime import preprocess_classify, postprocess_classification

    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    session = ort.InferenceSession(str(model), options, providers=['CPUExecutionProvider'])
    name = session.get_inputs()[0].name
    if camera:
        from detect.onnx_runtime import preprocess_segment, postprocess_pose
        from video_review_camera import camera_faces
        pose = runtime / 'artifacts/face-pose.onnx'
        if hashlib.sha256(pose.read_bytes()).hexdigest() != '4e72d686ed0389405695d87f6b7dbccdb3496e87142bd0a7269b0fa3efaea75c':
            raise ValueError('Expected the official camera-tracker-v1 face pose model')
        detector = ort.InferenceSession(str(pose), options, providers=['CPUExecutionProvider'])
        key = detector.get_inputs()[0].name
    video = cv2.VideoCapture(str(movie))
    frames = []
    try:
        while True:
            ok, pixels = video.read()
            if not ok:
                break
            pts = video.get(cv2.CAP_PROP_POS_MSEC)
            if not frames:
                start = pts
            time = round((pts - start) / 1000, 6)
            if not math.isfinite(time) or (frames and time <= frames[-1][0]):
                raise ValueError('Missing or non-monotonic presentation timestamps')
            if region:
                height, width = pixels.shape[:2]
                # Same normalized edges and rounding as sourceBox in the player.
                left, top = int(x*width + .5), int(y*height + .5)
                pixels = pixels[top:int((y+h)*height + .5), left:int((x+w)*width + .5)]
                if min(pixels.shape[:2]) < 24:
                    raise ValueError('Detection region too small')
            output = session.run(None, {name: preprocess_classify(pixels)})[0]
            frames.append([time, round(float(postprocess_classification(output)[0]), 5)])
            if camera:
                if len(frames) == 1:
                    rows, cols = pixels.shape[:2]
                elif pixels.shape[:2] != (rows, cols):
                    raise ValueError('Video resolution changed')
                tensor, meta = preprocess_segment(pixels, 1024)
                detections = postprocess_pose(detector.run(None, {key: tensor})[0], meta)
                frames[-1].append(camera_faces(pixels, ((q['confidence'], q['corners']) for q in detections)))
    finally:
        video.release()
    if len(frames) < 2:
        raise ValueError('No readable video')
    with movie.open('rb') as handle:
        fingerprint = hashlib.file_digest(handle, 'sha256').hexdigest()
    data = dict(schema='cube-alignment/1', sha256=fingerprint, frames=frames, region=region)
    if camera:
        data.update(schema='cube-camera/1', width=cols, height=rows)
    print(json.dumps(data, allow_nan=False, separators=(',', ':')))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ('source', 'runtime', 'movie'):
        parser.add_argument(key, type=Path)
    parser.add_argument('--region', nargs=4, type=float, metavar=('X', 'Y', 'W', 'H'))
    parser.add_argument('--camera', action='store_true', help='Include 3x3 face corners and observed stickers')
    main(**vars(parser.parse_args()))
