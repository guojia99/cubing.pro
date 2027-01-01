"""Replay the local WCA test videos. Score only verified annotated frames."""
import argparse
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2 as cv
import numpy as np

from data import manifest
from evaluate import format_box, score_frame, summarize, write_csv
from extract import match_files
from locator import Detector, frame_gap
from video import context, detections, scaled_frames


def same_frame(frame, sample, folder):
    # Random seeks and sequential playback can give different pixels on VFR clips.
    # Reproduce the exact JPEG encoding of the annotation before comparing it.
    if sample.filename.endswith('.jpg'):
        ok, encoded = cv.imencode('.jpg', frame, [cv.IMWRITE_JPEG_QUALITY, 96])
        return ok and encoded.tobytes() == (folder / sample.filename).read_bytes()
    return np.array_equal(frame, sample.read(folder))


def replay(model, folder, out, path, key, samples):
    cv.setNumThreads(1)
    detector = Detector(model, ranked=True)
    labels = defaultdict(list)
    for s in samples:
        labels[s.frame].append(s)
    verified = set()
    cap = cv.VideoCapture(str(path), cv.CAP_FFMPEG, [cv.CAP_PROP_N_THREADS, 2])
    fps = cap.get(cv.CAP_PROP_FPS)

    def frames():
        for i, frame in enumerate(scaled_frames(cap, 0, None, samples[0].size)):
            for label in labels.get(i, ()):
                if same_frame(frame, label, folder):
                    verified.add(label)
            yield frame

    methods = ('ranked', 'consistent')
    records, scores = [], []
    try:
        if not cap.isOpened() or not 0 < fps < float('inf'):
            raise ValueError(f'Invalid video: {key}')
        for i, pair in enumerate(detections(frames(), detector, frame_gap(fps), *context(fps, True))):
            row = dict(frame=i)
            for name, (confidence, box) in zip(methods, pair):
                row[name] = format_box(box)
                row[name + '_score'] = round(confidence, 6)
                for s in labels.get(i, ()):
                    if s in verified:
                        scores.append(score_frame(s, name, box, confidence))
            records.append(row)
    finally:
        cap.release()
    if not records:
        raise ValueError(f'No frames: {key}')
    write_csv(out / f'{key}.csv', records)
    summary = dict(id=key, frames=len(records), labels=len(samples), verified=len(verified),
                   skipped=' '.join(s.filename for s in samples if s not in verified))
    for name in methods:
        summary[name] = sum(bool(row[name]) for row in records)
    print(summary, flush=True)
    return summary, scores


def run(args):
    clips, samples = manifest()
    test = {k: c for k, c in clips.items() if c['split'] == 'test'}
    paths = match_files(args.videos, test)
    args.out.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(max_workers=args.jobs) as pool:
        jobs = {k: pool.submit(replay, args.model, args.frames, args.out, paths[k], k,
                               [s for s in samples if s.clip == k])
                for k in sorted(test, key=lambda k: -int(test[k]['frames']))}
        results = [jobs[k].result() for k in sorted(test)]
    rows = [r for _, scores in results for r in scores]
    write_csv(args.out / 'videos.csv', [r for r, _ in results])
    write_csv(args.out / 'checkpoints.csv', rows)
    write_csv(args.out / 'summary.csv', list(summarize(rows)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model', type=Path)
    parser.add_argument('frames', type=Path, help='previously extracted annotated frames')
    parser.add_argument('out', type=Path, help='directory for 640-long-edge frame and checkpoint CSVs')
    parser.add_argument('videos', type=Path, nargs='+')
    parser.add_argument('--jobs', type=int, default=1)
    run(parser.parse_args())
