"""Rebuild labelled frames by matching supplied local WCA videos by content."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
from pathlib import Path

import cv2 as cv

from data import manifest
from locator import frame_gap, motion_map


def match_files(paths, clips):
    wanted = {c['sha256']: key for key, c in clips.items()}
    matched = {}
    for root in paths:
        if not root.exists():
            raise FileNotFoundError(root)
        for video in root.rglob('*.[mM][pP]4') if root.is_dir() else [root]:
            if not video.is_file():
                continue
            with video.open('rb') as stream:
                digest = hashlib.file_digest(stream, 'sha256').hexdigest()
            if digest in wanted:
                matched[wanted.pop(digest)] = video
            if not wanted:
                return matched
    raise ValueError('Missing local videos: ' + ', '.join(sorted(wanted.values())))


def read_frames(path, indices, size):
    cap = cv.VideoCapture(str(path), cv.CAP_FFMPEG, [cv.CAP_PROP_N_THREADS, 2])
    last = -1
    try:
        for idx in sorted(set(indices)):
            if idx - last > 50:
                if not cap.set(cv.CAP_PROP_POS_FRAMES, idx):
                    raise ValueError(f'Cannot seek {path.name}: {idx}')
            else:
                for _ in range(idx-last-1):
                    if not cap.grab():
                        raise ValueError(f'Short video: {path.name}')
            ok, frame = cap.read()
            if not ok:
                raise ValueError(f'Cannot read {path.name}: {idx}')
            yield idx, cv.resize(frame, size, interpolation=cv.INTER_AREA)
            last = idx
    finally:
        cap.release()


def write_frame(path, frame):
    if not cv.imwrite(str(path), frame, [cv.IMWRITE_JPEG_QUALITY, 96] if path.suffix == '.jpg' else []):
        raise OSError(path)


def extract(video, info, samples, folder):
    gap = frame_gap(float(info['fps']))
    end = int(info['frames']) - 1
    # At a boundary use the center itself for the missing side. Some VFR
    # containers also count a final frame that cannot actually be decoded.
    needed = {s.frame: (s.frame-gap if s.frame >= gap else s.frame, s.frame,
                        s.frame+gap if s.frame+gap < end else s.frame) for s in samples}
    frames = dict(read_frames(video, [f for group in needed.values() for f in group], samples[0].size))
    for s in samples:
        write_frame(folder / s.filename, frames[s.frame])
        motion = motion_map(*(frames[t] for t in needed[s.frame]))
        write_frame(folder / s.motion_file, motion)
    print(samples[0].clip, len(samples), flush=True)


def main(args):
    cv.setNumThreads(1)
    clips, samples = manifest()
    clips = {k: v for k, v in clips.items() if v['split'] in args.split}
    files = match_files(args.videos, clips)
    args.frames.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = [pool.submit(extract, files[k], c, [s for s in samples if s.clip == k], args.frames)
                for k, c in clips.items()]
        for job in jobs:
            job.result()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('frames', type=Path)
    parser.add_argument('videos', type=Path, nargs='+', help='local files or folders; only matching hashes used')
    parser.add_argument('--split', nargs='+', choices=['train', 'val', 'test'], default=['train', 'val', 'test'])
    main(parser.parse_args())
