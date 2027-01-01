"""Full-frame localization from pixels, with an optional temporal-change channel."""
import cv2 as cv
import numpy as np

WIDTH, HEIGHT = 384, 240
STRIDE, BASE = 4, 32
THRESHOLD = .45


def frame_gap(fps):
    return max(1, round(.1 * fps))


def iou(a, b):
    if a is None or b is None:
        return 0.
    w = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    h = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    union = (a[2]-a[0])*(a[3]-a[1]) + (b[2]-b[0])*(b[3]-b[1]) - w*h
    return w*h / union if union > 0 else 0.


def tensor(bgr):
    rgb = np.ascontiguousarray(bgr[..., 2::-1].transpose(2, 0, 1), dtype=np.float32)
    rgb = rgb * (1 / 127.5) - 1
    if bgr.shape[2] == 4:
        change = np.minimum(bgr[None, ..., 3].astype(np.float32) / 64., 2.)
        return np.concatenate((rgb, change))
    return rgb


def prepare(image, scale=1.):
    h, w = image.shape[:2]
    factor = min(WIDTH / w, HEIGHT / h) * scale
    nw, nh = max(1, round(w * factor)), max(1, round(h * factor))
    left, top = (WIDTH - nw) // 2, (HEIGHT - nh) // 2
    frame = np.empty((HEIGHT, WIDTH, image.shape[2]), np.uint8)
    frame[:] = (114, 114, 114, 0)[:image.shape[2]]
    frame[top:top+nh, left:left+nw] = cv.resize(image, (nw, nh), interpolation=cv.INTER_AREA)
    return tensor(frame), (w, h, left, top, nw, nh)


def decode(output, geometry):
    y, x = np.unravel_index(output[0].argmax(), output[0].shape)
    return decode_at(output, geometry, int(y), int(x))


def decode_at(output, geometry, y, x):
    w, h, left, top, nw, nh = geometry
    logit, dx, dy, lw, lh = map(float, output[:, y, x])
    cx = (x + .5) * STRIDE + dx * BASE - left
    cy = (y + .5) * STRIDE + dy * BASE - top
    if not (0 <= cx < nw and 0 <= cy < nh):
        return 0., None
    rx, ry = np.exp(np.clip([lw, lh], -3, 2)) * BASE * .5
    box = (max(0., cx-rx)*w/nw, max(0., cy-ry)*h/nh,
           min(nw, cx+rx)*w/nw, min(nh, cy+ry)*h/nh)
    return float(1 / (1 + np.exp(-max(-80., logit)))), tuple(map(float, box))


def motion_map(before, current, after):
    """One channel of local change; static cubes remain valid RGB targets."""
    a = cv.absdiff(current, before)
    b = cv.absdiff(current, after)
    delta = cv.addWeighted(a, .5, b, .5, 0.)
    return cv.transform(delta, np.full((1, 3), 1/3, np.float32))


def peaks(output, geometry, mirrored=False):
    """Independent local maxima. Do not discard runners-up before checking motion."""
    heat = output[0]
    ys, xs = np.where((heat == cv.dilate(heat, None)) & (heat >= -2.2))
    proposals = []
    for k in np.argsort(-heat[ys, xs])[:12]:
        score, box = decode_at(output, geometry, int(ys[k]), int(xs[k]))
        if box is None:
            continue
        if mirrored:
            left, top, right, bottom = box
            box = geometry[0]-right, top, geometry[0]-left, bottom
        if all(iou(box, other) < .5 for _, other in proposals):
            proposals.append((score, box))
    return proposals


def rank(image, first, second):
    """Rank both views together. Neither color nor motion is mandatory."""
    background = cv.mean(image)[3]
    candidates = []
    for view, opposite in ((first, second), (second, first)):
        for confidence, box in view:
            # Reward a second, spatially consistent opinion, not just a high logit.
            match, other = max(((s, b) for s, b in opposite if iou(box, b) >= .4),
                               default=(0., None))
            if match > confidence:
                continue
            if other:
                box = tuple((confidence*a + match*b) / (confidence+match) for a, b in zip(box, other))
            x1, y1, x2, y2 = map(round, box)
            patch = image[y1:y2, x1:x2]
            if not patch.size:
                continue
            # Chroma spread downweights light fixtures / faces / plain signs. Use
            # relative change so a moving camera does not boost the whole frame.
            color = cv.cvtColor(patch[:, :, :3], cv.COLOR_BGR2YCrCb)
            _, std = cv.meanStdDev(color)
            chroma = min(1., float(np.hypot(std[1, 0], std[2, 0])) / 24.)
            change = min(1., max(0., cv.mean(patch)[3] - background) / 32.)
            paired = .7 * confidence + .3 * match
            quality = paired * (.72 + .28 * chroma) + .18 * change * chroma
            candidates.append((quality, change, box))
    # A stationary solved cube can win outright; penalize it only if a plausible
    # active alternative exists. No previous box is copied into an empty frame.
    active = max((a for q, a, _ in candidates if q >= THRESHOLD), default=0.)
    ranked = sorted(((q - .12 * max(0., active-a), b) for q, a, b in candidates), reverse=True)
    return [(min(1., score), box) for score, box in ranked]


def select(candidates):
    score, box = candidates[0] if candidates else (0., None)
    return score, box if score >= THRESHOLD else None


class Detector:
    """Batch-one CPU runtime. Returned coordinates refer to the input image."""

    def __init__(self, path, ranked=False):
        import onnxruntime as ort

        options = ort.SessionOptions()
        options.intra_op_num_threads = options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(path), options, providers=['CPUExecutionProvider'])
        input_info, = self.session.get_inputs()
        self.name = input_info.name
        self.channels = input_info.shape[1]
        if (self.channels not in (3, 4) or input_info.shape != [1, self.channels, HEIGHT, WIDTH]
                or self.session.get_outputs()[0].shape != [1, 5, HEIGHT//STRIDE, WIDTH//STRIDE]):
            raise ValueError('Unexpected WCA locator model shape')
        self.motion = self.channels == 4
        if ranked and not self.motion:
            raise ValueError('Two-view ranking requires a motion model')
        self.ranked = ranked

    def predict(self, chw):
        return self.session.run(None, {self.name: chw[None]})[0][0]

    def candidates(self, image):
        if image.shape[2] != self.channels:
            raise ValueError(f'Expected {self.channels} input channels, got {image.shape[2]}')
        chw, geo = prepare(image)
        output = self.predict(chw)
        if self.ranked:
            flip, flip_geo = prepare(cv.flip(image, 1))
            return rank(image, peaks(output, geo), peaks(self.predict(flip), flip_geo, True))
        return [decode(output, geo)]

    def __call__(self, image):
        return select(self.candidates(image))
