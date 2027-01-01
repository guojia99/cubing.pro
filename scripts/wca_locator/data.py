"""Local-only WCA videos. No download, model predictions or user-specific paths."""
import csv
import re
from dataclasses import dataclass
from pathlib import Path

import cv2 as cv

ROOT = Path(__file__).resolve().parent
EVENTS = {'222', '333', '333oh', '444', '555', '666', '777'}
Box = tuple[int, int, int, int]


@dataclass(frozen=True)
class Sample:
    clip: str
    frame: int
    source: str
    box: Box | None
    split: str
    event: str
    size: tuple[int, int]

    @property
    def filename(self):
        ext = 'png' if self.source == 'sequence' else 'jpg'
        return f'{self.clip}_{self.frame}.{ext}'

    @property
    def motion_file(self):
        return f'{self.clip}_{self.frame}_motion.png'

    def read(self, folder, motion=False):
        image = cv.imread(str(folder / self.filename))
        if image is None or image.shape[1::-1] != self.size:
            raise ValueError(f'Missing or wrong video frame: {self.filename}')
        if motion:
            delta = cv.imread(str(folder / self.motion_file), cv.IMREAD_GRAYSCALE)
            if delta is None or delta.shape != image.shape[:2]:
                raise ValueError(f'Missing or wrong motion map: {self.motion_file}')
            return cv.merge([image, delta])
        return image


def read_csv(path):
    with path.open(encoding='utf-8', newline='') as file:
        return list(csv.DictReader(file))


def manifest(root=ROOT):
    clips, splits, hashes = {}, {}, set()
    for c in read_csv(root / 'clips.csv'):
        key, comp, split = c['id'], c['competition'], c['split']
        if c['event'] not in EVENTS or split not in {'train', 'val', 'test'}:
            raise ValueError(f'Unexpected event or split: {key}')
        if (not key.isalnum() or key in clips or c['sha256'] in hashes
                or not re.fullmatch(r'[0-9a-f]{64}', c['sha256'])):
            raise ValueError(f'Duplicate or invalid clip: {key}')
        if (min(int(c[k]) for k in ('width', 'height', 'frames')) <= 0
                or not 0 < float(c['fps']) < float('inf')):
            raise ValueError(f'Invalid video geometry or fps: {key}')
        if not comp or splits.setdefault(comp, split) != split:
            raise ValueError(f'Competition crosses splits: {comp}')
        hashes.add(c['sha256'])
        clips[key] = c
    samples, seen = [], set()
    for row in read_csv(root / 'boxes.csv'):
        key, frame, src = row['id'], int(row['frame']), row['source']
        c = clips[key]
        size = int(c['width']), int(c['height'])
        coords = [row[k] for k in ('x1', 'y1', 'x2', 'y2')]
        box = tuple(map(int, coords)) if any(coords) else None
        if box and not (0 <= box[0] < box[2] <= size[0] and 0 <= box[1] < box[3] <= size[1]):
            raise ValueError(f'Invalid box: {key} frame {frame}')
        s = Sample(key, frame, src, box, c['split'], c['event'], size)
        if (src not in {'new', 'archive', 'sequence', 'audit'} or not 0 <= frame < int(c['frames'])
                or s.filename in seen or (src in {'sequence', 'audit'} and s.split != 'test')):
            raise ValueError(f'Invalid or duplicate frame: {s}')
        seen.add(s.filename)
        samples.append(s)
    if not clips or set(clips) != {s.clip for s in samples}:
        raise ValueError('Unlabelled video in manifest')
    return clips, samples
