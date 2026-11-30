# Local player cards

The generator reads the selected photo in the browser and exports a PNG directly from the composition canvas. No account, upload, backend or COS configuration is needed.

- **Classic (1080 × 1080):** `composition.ts` draws the square card. Crop, zoom, background replacement, cutout and brush repairs feed the preview and download.
- **Motion (1080 × 1440):** `motionComposition.ts` draws the portrait card. Drag the subject, nudge it with the arrow keys (Shift for a larger step), or adjust its scale independently of crop zoom. The repair workbench shows the full photo; its checkerboard and restore guide are not exported.
- **Playback:** `CardArtwork` lazily loads the Three.js scene for the motion preview. Pause freezes the pose while edits still update the texture. Reduced motion or a lost WebGL context shows the original canvas. Parallax, moving dust and glints are preview effects, not animations embedded in the PNG.

Run `node --test src/views/DrawTools/PlayerCard/cardExpansion.browser.test.mjs` under Node 22 for the offline editor and PNG download checks. Set `SITE_PLAYER_CARD_CHROMIUM_EXECUTABLE` to select an installed Chromium browser.
