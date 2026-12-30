"""Read a 3x3 face from measured camera-tracker corners, never from a puzzle state."""

import cv2
import numpy as np


def stickers(image, quad):
    # Sample the interior, not the rim or the grid. A thumb covering half of
    # a sticker should leave a hole in the reading, not a skin-coloured tile.
    dst = np.float32([[0, 0], [120, 0], [120, 120], [0, 120]])
    warp = cv2.getPerspectiveTransform(quad, dst)
    face = cv2.warpPerspective(image, warp, (120, 120))
    h, s, v = cv2.split(cv2.cvtColor(face, cv2.COLOR_BGR2HSV))
    bright = v >= 70
    vivid = (s >= 115) & bright
    colors = [
        ((h >= 161) | (h <= 4)) & vivid & (s >= 148),
        (s <= 56) & (v >= 120),
        (h >= 45) & (h <= 90) & vivid,
        (h >= 6) & (h <= 20) & (s >= 185) & bright,
        (h >= 22) & (h <= 39) & vivid,
        (h >= 94) & (h <= 131) & vivid,
    ]
    votes = np.stack(colors).reshape(6, 3, 40, 3, 40)[:, :, 8:32, :, 8:32].mean(axis=(2, 4)).reshape(6, 9)
    cells = np.where(votes.max(axis=0) >= .54, votes.argmax(axis=0), -1)
    # Relative to a normalized sticker width so that size and contrast are
    # independent measurements. Take edges in the colour channels too.
    gradient = cv2.morphologyEx(face, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
    sharpness = int(np.percentile(gradient.max(axis=2), 97))
    return cells.tolist(), sharpness


def camera_faces(pixels, detections):
    faces = []
    for confidence, corners in detections:
        quad = np.float32(corners)
        if not cv2.isContourConvex(quad) or abs(cv2.contourArea(quad)) < 144:
            continue
        if cv2.contourArea(quad, oriented=True) < 0:
            quad = quad[::-1].copy()
        cells, sharpness = stickers(pixels, quad)
        corners = np.rint(quad).clip(0, [pixels.shape[1], pixels.shape[0]]).astype(int)
        faces.append([round(float(confidence), 4), sharpness, cells, corners.flatten().tolist()])
    return faces
