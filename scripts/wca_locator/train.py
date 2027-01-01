"""Train an anchor-free center + box regressor from scratch on WCA frames."""
import argparse
import math
import random
import time
from pathlib import Path

import cv2 as cv
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from data import manifest
from locator import BASE, STRIDE, THRESHOLD, prepare, decode, iou, tensor

# Fully convolutional: train on random views, deploy over the entire image.
TW, TH = 240, 160


def conv(a, b, stride=1):
    return nn.Sequential(nn.Conv2d(a, b, 3, stride, 1, bias=False), nn.BatchNorm2d(b), nn.SiLU())


class Locator(nn.Module):
    def __init__(self, motion=False):
        super().__init__()
        self.fine = nn.Sequential(conv(4 if motion else 3, 16, 2), conv(16, 16), conv(16, 24, 2), conv(24, 24))
        self.context = nn.Sequential(conv(24, 32, 2), conv(32, 40), conv(40, 40), conv(40, 32))
        self.head = nn.Sequential(conv(56, 32), conv(32, 24), nn.Conv2d(24, 5, 1))
        nn.init.constant_(self.head[-1].bias[0], -3.)

    def forward(self, image):
        fine = self.fine(image)
        context = F.interpolate(self.context(fine), scale_factor=2, mode='nearest')
        return self.head(torch.cat([fine, context], dim=1))


def augment(image, box, multi_scale):
    u = random.uniform
    h, w = image.shape[:2]
    angle = u(-16, 16)
    if box:
        x, y, right, bottom = box
        a, b = right-x, bottom-y
        long = max(a, b)
        # Scale by *target* size, not the frame size: distant cubes must be common.
        if multi_scale and random.random() < .78:
            scale = min(1.65, math.exp(u(math.log(12), math.log(86))) / long)
        else:
            scale = u(.48, .76)
        center = ((x + right) / 2, (y + bottom) / 2)
        pad = min(TH * .42, long * scale * .6)
        tx, ty = u(pad, TW-pad), u(pad, TH-pad)
        label = [tx, ty, a*scale, b*scale]
    else:
        center = (u(.3, .7)*w, u(.3, .7)*h)
        scale, tx, ty = u(.32, .92), TW/2, TH/2
        label = [0, 0, 0, 0]
    matrix = cv.getRotationMatrix2D(center, angle, scale)
    if random.random() < .5:
        matrix[0, :2] *= -1
    matrix[:, 2] = [tx, ty] - matrix[:, :2] @ center
    if scale < .5 or random.random() < .25:
        image = cv.GaussianBlur(image, (5, 5), u(.4, 1.4))
    frame = cv.warpAffine(image, matrix, (TW, TH), borderValue=(114,)*3)
    gain, bias = u(.77, 1.23), u(-21, 21)
    sat = u(.46, 1.42)
    transform = np.full((3, 4), (1-sat)*gain/3, dtype=np.float32)
    for k in range(3):
        transform[k, k] += gain * sat * u(.91, 1.09)
        transform[k, 3] = bias + u(-7, 7)
    color = cv.transform(frame[:, :, :3], transform)
    if frame.shape[2] == 4:
        # Don't teach a stationary cube or a dropped frame to mean “absent”.
        weight = u(.55, 1.45) if random.random() > .15 else 0.
        color = cv.merge([color, cv.convertScaleAbs(frame[:, :, 3], alpha=weight)])
    return tensor(color), label


def loss_fn(pred, labels, grid):
    center, size = labels[:, :2, None, None], labels[:, 2:, None, None]
    delta = center - grid
    sigma = (size * .15).clamp(min=3.)
    heat = torch.exp(-.5 * (delta / sigma).square().sum(1)) * (size[:, 0] > 0)
    heat = heat / heat.amax((1, 2), keepdim=True).clamp(min=.1)
    logits = pred[:, 0]
    focal = (logits.sigmoid() - heat).square() + .25 * heat
    score_loss = F.binary_cross_entropy_with_logits(logits, heat, reduction='none') * focal
    offsets = (pred[:, 1:3] - delta / BASE) * BASE / size.clamp(min=8)
    log_wh = pred[:, 3:5] - (size.clamp(min=1) / BASE).log()
    regression = offsets.square().sum(1)*4 + log_wh.square().sum(1)
    normalizer = heat.sum((1, 2)).clamp(min=3.)
    return ((score_loss + heat*regression).sum((1, 2)) / normalizer).mean()


@torch.no_grad()
def validate(net, views, device):
    net.eval()
    results = []
    for start in range(0, len(views), 8):
        batch = views[start:start+8]
        x = torch.from_numpy(np.stack([v[0] for v in batch])).to(device)
        for pred, (_, geo, box) in zip(net(x).cpu().numpy(), batch):
            score, guess = decode(pred, geo)
            results.append((score, iou(guess, box), box is not None))
    net.train()
    # Fixed threshold, break ties using overlap rather than presence alone.
    hits = sum(s >= THRESHOLD and v >= .5 for s, v, p in results if p)
    fp = sum(s >= THRESHOLD for s, v, p in results if not p)
    mean = np.mean([v if s >= THRESHOLD else 0. for s, v, p in results if p])
    return hits, fp, float(mean)


def train(args):
    cv.setNumThreads(1)
    torch.set_num_threads(4)
    random.seed(args.seed)
    torch.manual_seed(args.seed)
    _, samples = manifest()
    train_set = [(s.read(args.frames, args.motion), s.box) for s in samples if s.split == 'train']
    # Distance stress test: deterministic zoom-outs of validation images only.
    val = [(*prepare(s.read(args.frames, args.motion), scale), s.box) for scale in (1., .55, .33)
           for s in samples if s.split == 'val']
    device = torch.device(args.device)
    net = Locator(args.motion).to(device)
    opt = torch.optim.AdamW(net.parameters(), lr=.003, weight_decay=.01)
    schedule = torch.optim.lr_scheduler.OneCycleLR(opt, .003, args.steps, pct_start=.1)
    y, x = torch.meshgrid(torch.arange(TH//STRIDE), torch.arange(TW//STRIDE), indexing='ij')
    grid = ((torch.stack((x, y)) + .5) * STRIDE).to(device)
    args.out.mkdir(exist_ok=True, parents=True)
    print(f'{args} train={len(train_set)} val_views={len(val)} params={sum(v.numel() for v in net.parameters())}')
    best, start = None, time.perf_counter()
    for step in range(1, args.steps+1):
        batch = [augment(*random.choice(train_set), not args.native) for _ in range(args.batch)]
        images, labels = zip(*batch)
        x = torch.from_numpy(np.stack(images)).to(device)
        target = torch.tensor(labels, dtype=torch.float32, device=device)
        opt.zero_grad(set_to_none=True)
        loss = loss_fn(net(x), target, grid)
        loss.backward()
        opt.step()
        schedule.step()
        if step % 100 == 0 or step == args.steps:
            hits, fp, mean = validate(net, val, device)
            quality = (hits - fp, mean)
            improved = best is None or quality > best
            if improved:
                best = quality
                torch.save({'state': net.state_dict(), 'step': step, 'seed': args.seed,
                            'motion': args.motion, 'native': args.native}, args.out/'best.pt')
            print(f'{step:4} {time.perf_counter()-start:.1f}s loss={loss.item():.3f} '
                  f'val_hit={hits} fp={fp} mean_iou={mean:.3f}', '*' if improved else '', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('frames', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--steps', type=int, default=1600)
    parser.add_argument('--batch', type=int, default=16)
    parser.add_argument('--seed', type=int, default=42)
    parser.add_argument('--native', action='store_true', help='ablation without object-scale sampling')
    parser.add_argument('--motion', action='store_true', help='add local temporal change to RGB')
    parser.add_argument('--device', default='mps' if torch.backends.mps.is_available() else 'cpu')
    train(parser.parse_args())
