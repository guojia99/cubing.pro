"""Locate the active cube in a local video, one row per decoded frame (zero based)."""
import argparse
from collections import deque
import csv
from itertools import chain, repeat
import math
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2 as cv

from locator import Detector, THRESHOLD, frame_gap, motion_map, select


def windows(frames, gap):
    """Yield a rolling window, padded with None only at video boundaries."""
    length = 2 * gap + 1
    buffer = deque(repeat(None, gap), maxlen=length)
    for frame in chain(frames, repeat(None, gap)):
        buffer.append(frame)
        if len(buffer) == length:
            yield tuple(buffer)


def proposals(frames, gap, detector):
    for window in windows(frames, gap):
        image = window[gap]
        if gap:
            before = image if window[0] is None else window[0]
            after = image if window[-1] is None else window[-1]
            image = cv.merge([image, motion_map(before, image, after)])
        yield detector.candidates(image)


def supported(window, near):
    """Select only current-frame evidence backed by both short and longer context.

    Vote with the *unfiltered* winners; a mistaken decision never feeds back into
    future votes. The center cannot vote for itself. None means outside the clip,
    whereas a rejected detection inside the clip counts against consensus.
    """
    mid = len(window) // 2
    votes = [(abs(i-mid), select(items)[1]) for i, items in enumerate(window)
             if i != mid and items is not None]
    near_count = sum(dt <= near for dt, _ in votes)
    if not near_count:
        return 0., None
    best = (0., 0., None)
    for score, box in window[mid]:
        if score < THRESHOLD or box is None:
            break
        x1, y1, x2, y2 = box
        side = max(x2-x1, y2-y1)
        short = long = 0
        for dt, ref in votes:
            if ref is None:
                continue
            a, b, c, d = ref
            other = max(c-a, d-b)
            if max(side, other) > 1.8 * min(side, other):
                continue
            # Center distance in cube widths, allowing larger movements over time.
            dist2 = ((x1+x2-a-c)**2 + (y1+y2-b-d)**2) / (4 * side * other)
            long += dist2 <= 2.5**2
            short += dt <= near and dist2 <= 1.25**2
        local, context = short / near_count, long / len(votes)
        if local >= .25 and context >= .20:
            quality = score + .25 * (local + context)
            if quality > best[0]:
                best = quality, score, box
    return best[1:]


def scaled_frames(cap, first, end, size):
    # Count actual decoded frames. Timestamp-based seeks can drift on VFR footage.
    for _ in range(first):
        if not cap.grab():
            return
    index = first
    while end is None or index < end:
        ok, image = cap.read()
        if not ok:
            return
        yield cv.resize(image, size, interpolation=cv.INTER_AREA)
        index += 1


def context(fps, consistent):
    if not consistent:
        return 0, 0
    return max(1, round(2 * fps)), max(1, round(.2 * fps))


def detections(frames, detector, gap, radius, near):
    """Return raw and checked decisions on exactly the same video pixels."""
    predictions = proposals(frames, gap, detector)
    for window in windows(predictions, radius):
        raw = select(window[radius])
        yield raw, supported(window, near) if radius else raw


def locate(path, detector, start=0, stop=None, consistent=False):
    if not path.is_file():
        raise FileNotFoundError(path)
    if start < 0 or (stop is not None and stop <= start):
        raise ValueError('Expected 0 <= start < stop')
    if consistent and not detector.ranked:
        raise ValueError('Consistency checking requires ranked detections')
    cap = cv.VideoCapture(str(path), cv.CAP_FFMPEG, [cv.CAP_PROP_N_THREADS, 2])
    try:
        w, h = (int(cap.get(k)) for k in (cv.CAP_PROP_FRAME_WIDTH, cv.CAP_PROP_FRAME_HEIGHT))
        fps = cap.get(cv.CAP_PROP_FPS)
        if not cap.isOpened() or min(w, h) <= 0 or (detector.motion and not 0 < fps < math.inf):
            raise ValueError(f'Invalid video dimensions or frame rate: {path}')
        size = tuple(max(1, round(v * 640 / max(w, h))) for v in (w, h))
        factors = (w / size[0], h / size[1]) * 2
        gap = frame_gap(fps) if detector.motion else 0
        radius, near = context(fps, consistent)
        first = max(0, start - gap - radius)
        frames = scaled_frames(cap, first, None if stop is None else stop + gap + radius, size)
        count = 0
        predictions = detections(frames, detector, gap, radius, near)
        for i, (_, (score, box)) in enumerate(predictions, first):
            if i < start:
                continue
            if stop is not None and i >= stop:
                break
            if box is not None:
                box = tuple(v * factor for v, factor in zip(box, factors))
            yield i, score, box
            count += 1
        if not count or (stop is not None and start + count != stop):
            raise ValueError(f'Video ended before requested range: decoded {count} requested frames')
    finally:
        cap.release()


def run(args):
    cv.setNumThreads(1)
    out = args.csv
    if out.suffix.lower() != '.csv' or out.resolve() in (args.model.resolve(), args.video.resolve()):
        raise ValueError('Supply a separate .csv output path')
    detector = Detector(args.model, args.ranked or args.consistent)
    out.parent.mkdir(parents=True, exist_ok=True)
    count = found = missing = longest = 0
    with TemporaryDirectory(dir=out.parent) as tmp:
        temp = Path(tmp) / 'frames.csv'
        with temp.open('w', encoding='utf-8', newline='') as stream:
            writer = csv.writer(stream, lineterminator='\n')
            writer.writerow(['frame', 'score', 'x1', 'y1', 'x2', 'y2'])
            for i, score, box in locate(args.video, detector, args.start, args.stop, args.consistent):
                count += 1
                found += int(box is not None)
                missing = 0 if box else missing + 1
                longest = max(longest, missing)
                coords = [f'{v:.4f}' for v in box] if box else [''] * 4
                writer.writerow([i, f'{score:.6f}', *coords])
        temp.replace(out)
    print(f'{out}: {found}/{count} frames with boxes; longest gap: {longest} frames (not accuracy)')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model', type=Path)
    parser.add_argument('video', type=Path)
    parser.add_argument('csv', type=Path, help='xyxy in original video pixels; empty if rejected')
    parser.add_argument('--start', type=int, default=0, help='first frame, inclusive')
    parser.add_argument('--stop', type=int, help='end frame, exclusive')
    parser.add_argument('--ranked', action='store_true', help='use both views and local motion to select the subject')
    parser.add_argument('--consistent', action='store_true', help='also check +/-2s of ranked detections (offline)')
    run(parser.parse_args())
