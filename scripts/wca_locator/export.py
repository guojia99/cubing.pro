"""Export the validation-selected checkpoint; refuse to publish a mismatched graph."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2 as cv
import numpy as np
import onnx
import torch

from data import manifest
from locator import Detector, HEIGHT, WIDTH, THRESHOLD, decode, prepare
from train import Locator


@torch.no_grad()
def export(folder, samples):
    checkpoint = torch.load(folder / 'best.pt', map_location='cpu', weights_only=True)
    motion = checkpoint.get('motion', False)
    net = Locator(motion).eval()
    net.load_state_dict(checkpoint['state'])
    x = torch.zeros((1, 4 if motion else 3, HEIGHT, WIDTH))
    max_error = 0.
    with TemporaryDirectory(dir=folder) as tmp:
        model = Path(tmp) / 'locator.onnx'
        torch.onnx.export(net, x, str(model), input_names=['image'], output_names=['centers'],
                          opset_version=17, dynamo=False)
        onnx.checker.check_model(str(model))
        detector = Detector(model)
        for image in samples:
            chw, geom = prepare(image if motion else image[:, :, :3])
            expected = net(torch.from_numpy(chw[None])).numpy()[0]
            output = detector.predict(chw)
            np.testing.assert_allclose(output, expected, atol=5e-5, rtol=1e-5)
            max_error = max(max_error, float(np.max(np.abs(output - expected))))
            a, box = decode(expected, geom)
            b, actual = decode(output, geom)
            if (a >= THRESHOLD) != (b >= THRESHOLD):
                raise ValueError('ONNX changed a detection decision')
            if a >= THRESHOLD:
                np.testing.assert_allclose(actual, box, atol=.001, rtol=0)
        model.replace(folder / model.name)
    report = dict(step=checkpoint['step'], motion=motion, seed=checkpoint['seed'],
                  bytes=(folder / model.name).stat().st_size, validation_frames=len(samples),
                  max_abs_error=max_error, parameters=sum(p.numel() for p in net.parameters()))
    (folder / 'export.json').write_text(json.dumps(report, indent=2) + '\n')
    print(folder, report)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('frames', type=Path)
    parser.add_argument('folders', nargs='+', type=Path)
    args = parser.parse_args()
    cv.setNumThreads(1)
    torch.set_num_threads(2)
    val = [s.read(args.frames, True) for s in manifest()[1] if s.split == 'val']
    for directory in args.folders:
        export(directory, val)
