"""Offline checks: no competition media, pretrained weights or GPU needed."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import cv2 as cv
import numpy as np

from data import Sample, manifest
from diagnostics import crop_quality
from evaluate import FROZEN_HIGH, score_frame
from locator import BASE, HEIGHT, STRIDE, WIDTH, decode, frame_gap, peaks, prepare, rank, select
from video import locate, proposals, supported, windows


class ManifestTests(unittest.TestCase):
    def test_holdouts(self):
        clips, samples = manifest()
        self.assertEqual({clips[k]['split'] for k in FROZEN_HIGH}, {'test'})
        self.assertEqual({s.event[0] for s in samples if s.split == 'test'}, set('234567'))
        audit = {(s.clip, s.frame) for s in samples if s.source == 'audit'}
        self.assertTrue(audit)
        self.assertTrue(audit.isdisjoint((s.clip, s.frame) for s in samples if s.source != 'audit'))

    def test_reject_leaks_and_bad_labels(self):
        clips = ('id,competition,event,split,sha256,width,height,frames,fps\n'
                 f'a,Open,333,train,{"a"*64},640,360,10,30\n'
                 f'b,Winter,444,test,{"b"*64},640,360,10,30\n')
        labels = ('id,frame,source,x1,y1,x2,y2\n'
                  'a,0,new,,,,\nb,9,audit,1,2,640,360\n')
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for old, new, error in [('Winter', 'Open', 'crosses splits'),
                                    ('b'*64, 'a'*64, 'Duplicate'),
                                    ('444', 'pyram', 'Unexpected event'),
                                    ('640,360\n', '641,360\n', 'Invalid box'),
                                    ('9,audit', '10,audit', 'Invalid or duplicate frame')]:
                with self.subTest(old=old):
                    (root / 'clips.csv').write_text(clips.replace(old, new))
                    (root / 'boxes.csv').write_text(labels.replace(old, new))
                    with self.assertRaisesRegex(ValueError, error):
                        manifest(root)


class LocatorTests(unittest.TestCase):
    def test_letterbox_mirror_and_padding(self):
        image = np.full((360, 640, 4), (0, 0, 255, 255), np.uint8)
        inp, geo = prepare(image)
        self.assertEqual(inp.shape, (4, HEIGHT, WIDTH))
        np.testing.assert_allclose(inp[:, 120, 100], (1, -1, -1, 2), atol=1e-6)
        self.assertEqual(inp[3, 0, 0], 0)
        output = np.full((5, HEIGHT//STRIDE, WIDTH//STRIDE), -10, np.float32)
        # Pixel (150, 110) maps to network (90, 78), including 12px above the image.
        output[:, 19, 22] = [4, 0, 0, np.log(24 / BASE), np.log(36 / BASE)]
        np.testing.assert_allclose(decode(output, geo)[1], (130, 80, 170, 140), atol=1e-4)
        np.testing.assert_allclose(peaks(output, geo, mirrored=True)[0][1],
                                   (470, 80, 510, 140), atol=1e-4)
        output[:, 0, 12] = [6, 0, 0, 0, 0]
        self.assertIsNone(decode(output, geo)[1])
        self.assertEqual(len(peaks(output, geo)), 1)

    def test_static_subject_is_valid_but_low_scores_are_not(self):
        image = np.zeros((50, 60, 4), np.uint8)
        box = (10, 15, 30, 35)
        self.assertEqual(select(rank(image, [(.95, box)], [(.9, box)]))[1], box)
        self.assertIsNone(select([(.44, box)])[1])
        self.assertIsNone(select([])[1])

    def test_background_and_spare_do_not_count_as_hits(self):
        gt, spare = (10, 10, 40, 40), (130, 10, 155, 35)
        for truth, pred, outcome in [(None, spare, 'fp'), (None, None, 'empty'),
                                     (gt, spare, 'disjoint'), (gt, None, 'miss'),
                                     (gt, (10, 10, 20, 20), 'partial'), (gt, gt, 'hit')]:
            s = Sample('a', 0, 'new', truth, 'test', '222', (640, 360))
            self.assertEqual(score_frame(s, 'check', pred)['result'], outcome)
        self.assertEqual(crop_quality(gt, None), (0., 0.))
        self.assertEqual(crop_quality(gt, spare)[0], 0.)
        covered, scale = crop_quality(gt, (0, 0, 160, 160))
        self.assertEqual(covered, 1.)
        self.assertLess(scale, .25)


class StubDetector:
    motion = ranked = True

    def candidates(self, image):
        # Make incorrect temporal padding visible in the returned score.
        return [(.7 + float(image[0, 0, 3]) / 1000, (80, 40, 120, 80))]


class VideoTests(unittest.TestCase):
    def test_motion_window_boundaries(self):
        self.assertEqual(frame_gap(60), 6)
        self.assertEqual(list(windows([], 2)), [])
        self.assertEqual(list(windows([1], 2)), [(None, None, 1, None, None)])
        frames = [np.full((10, 10, 3), value, np.uint8) for value in [0, 40, 120]]
        scores = [r[0][0] for r in proposals(frames, 1, StubDetector())]
        np.testing.assert_allclose(scores, [.72, .76, .74])

    def test_votes_cannot_fill_a_missing_box(self):
        stable = [(.8, (10, 10, 30, 30))]
        spare = [(.95, (90, 10, 110, 30))]
        for rejected in ([], spare, [(.4, stable[0][1])]):
            self.assertIsNone(supported((stable, rejected, stable), 1)[1])
        self.assertEqual(supported((None, spare + stable, stable), 1), stable[0])
        self.assertIsNone(supported((None, stable, None), 1)[1])

    def test_clipped_video_matches_full_pass_in_original_coordinates(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'input.avi'
            writer = cv.VideoWriter(str(path), cv.VideoWriter_fourcc(*'MJPG'), 10, (160, 90))
            self.assertTrue(writer.isOpened())
            try:
                for i in range(54):
                    writer.write(np.full((90, 160, 3), i * 4, np.uint8))
            finally:
                writer.release()
            for check in (False, True):
                full = list(locate(path, StubDetector(), consistent=check))
                self.assertEqual(len(full), 54)
                self.assertEqual(full[25][2], (20, 10, 30, 20))
                self.assertEqual(list(locate(path, StubDetector(), 23, 29, check)), full[23:29])
            with self.assertRaisesRegex(ValueError, 'ended before'):
                list(locate(path, StubDetector(), 51, 55))


if __name__ == '__main__':
    unittest.main()
