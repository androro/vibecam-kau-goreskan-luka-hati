# VibeCam v2.0 — Performance & AR effects overhaul

VibeCam remains a local-first, vanilla HTML/CSS/JavaScript camera playground. The existing two-hand classifier, mirrored camera, manual preview, photo capture, sound toggle and camera lifecycle are preserved. This is an incremental upgrade of the original v1 project, not a new framework or a rewrite of gesture recognition.

## Run

Requires Node.js 18+ and a modern browser (Chrome or Edge recommended on Windows). No `npm install` is required for the runtime.

```sh
npm start
```

Open `http://localhost:8080` and allow camera permission. On mobile, host the project through HTTPS; an ordinary LAN HTTP address generally cannot request webcam permission. The local server binds to 127.0.0.1. The first camera start needs internet access to the pinned MediaPipe script, WASM and model assets. Offline manual effects still work. The app itself sends no camera frames or screenshots to any server. The external dependency downloads are network requests; consult MediaPipe's own privacy notice for any library telemetry.

- Double Thumbs Down -> Rain Apocalypse
- Heart Hands (two hands forming one heart) -> Love Explosion
- Rock On (both hands) -> Disco Overload

Click an effect card to preview without camera, or override the live effect. Click Auto to restore gesture recognition. Capture composites the mirrored video crop and Canvas overlay into a downloadable PNG. Stop closes camera tracks and terminates inference. Sound is optional and synthesized on-device.

## Quality settings

| Preset | Canvas pixel budget | Max DPR | Inference long edge | Target inference cadence | Base rain / heart budget |
|---|---:|---:|---:|---:|---:|
| Performance | 260,000 | 1 | 320 px | 15 FPS | 155 / 95 |
| Balanced | 550,000 | 1.25 | 416 px | 18 FPS | 300 / 175 |
| Ultra | 1,000,000 | 1.5 | 512 px | 20 FPS | 520 / 340 |

Counts scale with viewport and reduced-motion preference. Sparkles, bursts, splashes, droplets and transitions add particles. All pools have fixed caps. Camera preview still requests 960 x 720 at up to 30 FPS; effects aim for 60 FPS independently, not 60 FPS camera capture. Balanced is the desktop default, Performance is the small-screen default. Adaptive quality may lower the selected maximum after sustained slow frames or inference, and raises it slowly after stable recovery. Uncheck Adaptive to lock the selected preset. Light pulses controls flashes/beat brightness; reduced-motion preference reduces density and motion and suppresses flashes.

## Diagnostics and Windows troubleshooting

Open Performance Diagnostics for measured camera presentation FPS, animation callback FPS, inference result FPS, inference execution and end-to-end latency (ms), render JS time, particle count, effective quality, inference backend/delegate, Canvas/input dimensions, logical cores, approximate RAM (when supported) and WebGL renderer info. Rendering FPS measures callback cadence, not GPU presentation. Browser hardware hints are not utilization percentages.

Start with Performance + Adaptive on slower Windows systems; try Balanced after a sustained smooth session. Compare worker versus fallback in the panel. If model loading fails, check access to jsDelivr and Google model storage, camera permission, and whether the browser blocks Blob Workers. Chrome/Edge DevTools Performance and Windows Task Manager (CPU/GPU columns) can reveal actual hardware contention. Ensure browser hardware acceleration is enabled if it is stable on the device. Do not assume the GPU delegate is always faster.

## Architecture

- `src/app.js`: UI and session coordination; independent rAF rendering; diagnostics/quality integration; original classifier called on returned results only.
- `src/camera.js`: camera lifecycle plus independent inference scheduler; downscaled frames, one in-flight transferable bitmap, no FIFO, rate adaptation, cleanup and fallback.
- `src/inference-worker.js`: classic Worker, CPU-first; tries GPU only after sustained slow CPU inference, keeps it if materially faster, falls back when initialization/inference fails or GPU becomes persistently slow. The Worker bundle is pinned to `0.10.36-rc.20260613`, documented by upstream as supporting classic workers. Legacy main-thread fallback retains `0.10.21`. The model is unchanged. This Worker integration needs real-model verification on target systems.
- `src/quality.js`: preset definitions and hysteresis controller.
- `src/effects.js`: fixed-capacity object pools, batched rain paths, cached glow/fog/droplet/heart sprites, pre-rotated heart atlas and disco ball frames, alpha transitions, burst effects and beat timing.
- `src/diagnostics.js`: measured counters, hardware hints, video-frame callback lifecycle.
- `src/audio.js`: cached synthesized noise buffers; audio scheduling preserved.
- `src/gestures.js`, `src/snapshot.js`, `server.js`, `favicon.svg`: unchanged from v1. Gate configuration in `app.js` holds the mode for 650 ms on gesture loss (180 ms entry, 140 ms switch).

Worker mode keeps synchronous model inference off the UI thread. If the Worker is unavailable or fails, main-thread fallback uses a separate timer but **cannot** eliminate synchronous model blocking; it reduces the cadence under load. The Worker package choice is intentional because older MediaPipe builds are not reliably compatible with classic workers. The worker path has been tested with a synthetic recognizer, not with downloaded WASM/model.

## Test and build

```sh
npm test
npm run build
```

The standalone `VibeCam.html` produced by build contains the same code, including the Blob Worker. Serve it via localhost/HTTPS for camera permissions. It is not a fully offline MediaPipe bundle.

Browser QA is optional and uses Python Playwright with Chromium installed. Set `CHROMIUM` to the executable path if necessary. Pass the original and newly built standalone HTML files:

```sh
python tests/browser/benchmark.py /path/to/v1.html /path/to/v2.html qa-output
python tests/browser/profile.py /path/to/v1.html /path/to/v2.html qa-output
```

The browser tests inject a fake video stream and a fixed-cost synthetic recognizer into test copies in memory; production files have no mock code or test hooks. The automated tests are not proof of physical webcam, real model or Windows GPU compatibility. See [audit and benchmark report](reports/PERFORMANCE-REPORT.md) and the raw JSON in `reports/`.

## Deploy to Vercel (static hosting)

Import the Git repository containing this `package.json` and `vercel.json` at its root. If you keep the project inside a `VibeCam/` directory, set Vercel's Root Directory to `VibeCam` instead. Choose framework **Other**. The included configuration runs `npm run build:vercel`, publishes `dist`, and skips dependency installation. Do not use `npm start` as the deployment build command: `server.js` is only for local development.

To verify the build locally, run `npm run build:vercel` and check that `dist/index.html`, `dist/styles.css`, `dist/favicon.svg` and `dist/src/app.js` exist. The existing `npm run build` standalone workflow is unchanged. Push the files to Git and deploy the latest commit. HTTPS enables camera permission requests, but MediaPipe still requires access to its external model and library URLs. The app remains client-only; there is no camera upload endpoint. If a deployment still returns 404, inspect the selected root, build log, output directory and deployment URL.
