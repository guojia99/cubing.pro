"""One final box per held-out frame. Archive comparisons never run a teacher."""
import argparse
import csv
import json
from pathlib import Path
from time import perf_counter_ns

import cv2 as cv
import numpy as np

from data import manifest, read_csv
from locator import Detector, iou

# Original order >= 4, split=test subset from the December archive. 4a was dev.
FROZEN_HIGH = {'4b', '4c', '5a', '5b', '6a', '6b', '6c', '7b', '7c'}


def parse_box(text):
    return tuple(map(float, text.split())) if text else None


def format_box(box):
    return ' '.join(f'{v:.4f}' for v in box) if box else ''


def write_csv(path, rows):
    with path.open('w', encoding='utf-8', newline='') as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


def score_frame(s, name, box, score=None):
    gt = s.box
    overlap = iou(box, gt)
    if not gt:
        result = 'fp' if box else 'empty'
    elif not box:
        result = 'miss'
    elif overlap == 0:
        result = 'disjoint'
    else:
        result = 'hit' if overlap >= .5 else 'partial'
    return dict(id=s.clip, frame=s.frame, source=s.source, order=int(s.event[0]),
                gt=format_box(gt), size=max(gt[2]-gt[0], gt[3]-gt[1]) if gt else 0,
                model=name, score='' if score is None else round(score, 6),
                box=format_box(box), iou=round(overlap, 6) if gt else '', result=result)


def archive_predictions(folder, samples):
    for source, filename in [('archive', 'frames.csv'), ('sequence', 'sequence_checkpoints.csv')]:
        old = {(r['id'], int(r['frame'])): r for r in read_csv(folder/filename)}
        for s in samples:
            if s.source != source:
                continue
            row = old[s.clip, s.frame]
            if parse_box(row['gt']) != s.box or (source == 'archive' and (
                    (int(row['w']), int(row['h'])) != s.size or row['order'] != s.event[0]
                    or (row['split'] == 'test' and int(row['order']) >= 4) != (s.clip in FROZEN_HIGH))):
                raise ValueError(f'Archive mismatch: {s}')
            for name in ('project', 'color', 'aux'):
                if name + '_box' not in row:
                    continue
                scored = score_frame(s, name, parse_box(row[name + '_box']))
                if s.box and (scored['result'] == 'hit') != (row[name + '_hit'] == '1'):
                    raise ValueError(f'Archive score mismatch: {name} {s}')
                yield scored


def groups(row):
    yield row['source']
    yield f"{row['source']}/{row['id']}"
    if row['source'] == 'archive':
        yield f"archive/order{row['order']}"
        if row['id'] in FROZEN_HIGH:
            yield 'retained_high'
            if row['size']:
                yield 'retained_high/small' if row['size'] < 40 else 'retained_high/large'
    if row['source'] == 'audit':
        yield f"audit/order{row['order']}"
        if row['size']:
            yield 'audit/small' if row['size'] < 40 else 'audit/large'


def summarize(rows):
    bins = {}
    for row in rows:
        for group in groups(row):
            bins.setdefault((group, row['model']), []).append(row)
    for (group, model), batch in sorted(bins.items()):
        count = {k: sum(r['result'] == k for r in batch)
                 for k in ('hit', 'partial', 'disjoint', 'miss', 'fp')}
        overlaps = [r['iou'] for r in batch if r['gt']]
        yield dict(group=group, model=model, positive=len(overlaps),
                   negative=len(batch)-len(overlaps), **count,
                   hit70=sum(v >= .7 for v in overlaps),
                   mean_iou=round(float(np.mean(overlaps)), 4) if overlaps else '')


def evaluate(args):
    cv.setNumThreads(1)
    samples = [s for s in manifest()[1] if s.split == 'test']
    rows = list(archive_predictions(args.archive, samples)) if args.archive else []
    timings = {}
    variants = [(f, False) for f in args.folders] + [(f, True) for f in args.ranked]
    for folder, ranked in variants:
        name = folder.name + ('-ranked' if ranked else '')
        if name in timings or name in {'project', 'color', 'aux'}:
            raise ValueError(f'Non-unique model name: {name}')
        detector = Detector(folder / 'locator.onnx', ranked=ranked)
        images = [s.read(args.frames, detector.motion) for s in samples]
        for image in images[:10]:
            detector(image)
        elapsed = []
        for sample, image in zip(samples, images):
            start = perf_counter_ns()
            confidence, box = detector(image)
            elapsed.append((perf_counter_ns() - start) / 1e6)
            rows.append(score_frame(sample, name, box, confidence))
        timings[name] = dict(frames=len(elapsed), p50_ms=float(np.median(elapsed)),
                             p95_ms=float(np.percentile(elapsed, 95)))
    args.out.mkdir(parents=True, exist_ok=True)
    write_csv(args.out / 'frames.csv', rows)
    summary = list(summarize(rows))
    write_csv(args.out / 'summary.csv', summary)
    (args.out / 'timings.json').write_text(json.dumps(timings, indent=2) + '\n')
    for r in summary:
        if '/' not in r['group'] or r['group'].startswith(('sequence/', 'retained_high/')):
            print('{group:21} {model:15} {hit:2}/{positive:<2} FP {fp}/{negative} '
                  'partial {partial:2} disjoint {disjoint:2} miss {miss:2} mIoU {mean_iou}'.format(**r))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('frames', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('folders', type=Path, nargs='+', help='directories containing locator.onnx')
    parser.add_argument('--ranked', type=Path, nargs='+', default=[], help='also run two-view ranking')
    parser.add_argument('--archive', type=Path, help='optional prior human labels and predictions')
    evaluate(parser.parse_args())
