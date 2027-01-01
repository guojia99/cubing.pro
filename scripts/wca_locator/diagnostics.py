"""Post-hoc checks on saved predictions; never feed labels back to the locator."""
import argparse
from collections import defaultdict
from pathlib import Path

from data import ROOT, Sample, manifest, read_csv
from evaluate import groups, parse_box, score_frame, summarize, write_csv


def crop_quality(gt, box):
    """December archive convention: a square 1.75 times the predicted long edge."""
    if not box:
        return 0., 0.
    x, y, right, bottom = box
    cx, cy = (x + right) / 2, (y + bottom) / 2
    side = 1.75 * max(right - x, bottom - y)
    a, b, c, d = gt
    w = max(0., min(c, cx + side/2) - max(a, cx - side/2))
    h = max(0., min(d, cy + side/2) - max(b, cy - side/2))
    return w * h / ((c - a) * (d - b)), max(c - a, d - b) / side


def roi_summary(rows):
    bins = defaultdict(list)
    for row in rows:
        if not row['gt']:
            continue
        row['size'] = int(row['size'])
        quality = crop_quality(parse_box(row['gt']), parse_box(row['box']))
        for group in groups(row):
            bins[group, row['model']].append(quality)
    for (group, model), values in sorted(bins.items()):
        yield dict(group=group, model=model, positive=len(values),
                   covered=sum(c >= .9 for c, _ in values),
                   usable=sum(c >= .9 and s >= .25 for c, s in values))


def occlusion_scores(stream):
    # These intervals were annotated on sequentially decoded images, not JPEGs
    # obtained by seeking. They overlap the main evaluation; keep them separate.
    clips, _ = manifest()
    predictions, seen = {}, set()
    for label in read_csv(ROOT / 'occlusion.csv'):
        key, phase = label['id'], label['phase']
        clip = clips[key]
        start, stop = int(label['start']), int(label['stop'])
        gt = tuple(map(int, label['gt'].split())) if label['gt'] else None
        size = int(clip['width']), int(clip['height'])
        if (clip['split'] != 'test' or not 0 <= start < stop <= int(clip['frames'])
                or phase not in {'before', 'hidden', 'after'} or (phase == 'hidden') != (gt is None)
                or gt and (stop != start+1 or not (0 <= gt[0] < gt[2] <= size[0]
                                                   and 0 <= gt[1] < gt[3] <= size[1]))):
            raise ValueError(f'Invalid occlusion label: {label}')
        if key not in predictions:
            predictions[key] = read_csv(stream / f'{key}.csv')
        for frame in range(start, stop):
            pred = predictions[key][frame]
            if int(pred['frame']) != frame or (key, frame) in seen:
                raise ValueError(f'Mismatched or duplicate frame: {key} {frame}')
            seen.add((key, frame))
            s = Sample(key, frame, phase, gt, clip['split'], clip['event'], size)
            for method in ('ranked', 'consistent'):
                yield score_frame(s, method, parse_box(pred[method]), float(pred[method + '_score']))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path, help='results folder containing frames.csv and stream/')
    out = parser.parse_args().out
    write_csv(out / 'roi.csv', list(roi_summary(read_csv(out / 'frames.csv'))))
    rows = list(occlusion_scores(out / 'stream'))
    write_csv(out / 'stream' / 'occlusion.csv', rows)
    write_csv(out / 'stream' / 'occlusion_summary.csv', list(summarize(rows)))
