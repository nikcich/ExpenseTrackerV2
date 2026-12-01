# Demo video

A ~1 minute walkthrough of the app in mock data mode, rendered with Remotion.

```
npm install
npx playwright install chromium   # once
npm run video                     # capture + render → out/demo.mp4
```

- `npm run capture` builds the demo app (`npm run build:demo` in the repo root), serves it, and drives it with Playwright (`capture/record.mjs`). It records the screen through the Chrome DevTools screencast and writes `public/recording.mp4` plus `src/timeline.json`, which holds every cursor position, click, chapter caption and camera zoom with a timestamp. Pass `-- --skip-build` to reuse `dist-demo`.
- `npm run studio` opens Remotion Studio for previewing. `npm run render` renders `out/demo.mp4` from the last capture.
- The story lives in `capture/record.mjs`: `chapter(title, subtitle)` starts a caption, `focusOn(locator, zoom)` / `unfocus()` move the camera, `hover`/`click`/`scroll` drive the eased cursor. The look (intro, window frame, cursor, captions, outro) lives in `src/DemoVideo.tsx`.
- Headless Chrome draws no cursor, so the cursor and click ripples are drawn by Remotion from the timeline.
- Mock data is randomised on each capture, so the numbers change from run to run.
