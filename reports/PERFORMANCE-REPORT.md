# VibeCam v2 — Audit and performance report

## Scope

Audited the actual original `VibeCam-source.zip` (v1.0.0) before changes. Original project and classifier remain preserved. The v2 code was built from that ZIP. No new app framework or runtime npm dependencies were introduced.

## Findings and changes

| Finding in original source | Action in v2 |
|---|---|
| `app.js::tick` called `recognizer.sample` immediately before `effects.frame`; the synchronous `recognizeForVideo` could block the UI thread. | Independent timer schedules inference; classic Worker does the synchronous inference off the UI thread. Single in-flight resized ImageBitmap; no frame backlog. Main-thread fallback is rate-limited but still synchronous. |
| `camera.js` used a fixed 640px inference bound and preferred GPU without measurement. | 320/416/512px long-edge caps, 15/18/20 FPS targets; worker CPU-first and conditional GPU speed trial with runtime recovery. |
| `effects.js` replaced rain/heart objects on respawn, created splash objects, generated gradients every frame, and stroked/drew each individual rain line. | Fixed-capacity dense particle pools; recycling, rain path batching, cached gradients/sprites and pre-rotated heart atlas. |
| Canvas resolution and particle density were not tied to frame time. | Pixel and density budgets, adaptive hysteresis, reduced-motion support; idle effect rendering stops. |
| `setMode` reset state and immediately cleared previous effects; gesture-loss timeout was 420ms. | Approximately 340ms crossfade, activation burst, 650ms loss hold; original classifier and entry/switch gate unchanged. |
| Live camera badges used backdrop blur; repeated synthesized noise allocation. | Removed backdrop blur from live camera chips/dialog; cached noise buffers. |
| Stop reset the recognizer but retained its instance. | Stop terminates Worker, closes fallback task, clears timers and video tracks; releases transient frame references. |
| No runtime FPS/inference diagnostics. | Collapsible diagnostics panel with actual measured values and hardware hints, not fabricated CPU/GPU percentages. |

## Benchmark methodology

Linux headless Chromium 144.0.7559.96, 1280x960 viewport, DPR 1; 390px mobile layout check. Chromium DevTools Protocol reported software Canvas/compositing/rasterization; WebGL and GPU hardware unavailable. The original and new standalone HTML ran in the same browser environment using `set_content` because local URL access and external CDN DNS were blocked. Preview measurements used 1.6-second windows following a 450ms warmup. Simulated live Rain used a 960x720 Canvas capture stream at approximately 30FPS, a synthetic 25ms busy-wait recognizer returning two valid thumbs-down landmarks/categories, and 2-second rendering measurement windows. v2 used an actual native Web Worker and transferred ImageBitmaps; the actual MediaPipe implementation was NOT loaded. Adaptive quality was disabled in comparative desktop tests to fix the Balanced preset. Single short runs are indicative, not statistically robust.

### Final rendering benchmark

| Mode (manual preview; no inference) | v1 FPS | v2 Balanced FPS | v1 / v2 active particles at end | v1 / v2 mean JS render ms |
|---|---:|---:|---:|---:|
| Rain | 59.99 | 59.99 | 226 / 429 | 1.135 / 0.319 |
| Love | 60.00 | 60.11 | 52 / 228 | 0.397 / 1.080 |
| Disco | 59.99 | 58.92 | 32 / 72 | 0.201 / 0.482 |

The upgraded effects are not a like-for-like particle workload; visual complexity increased. Love preview initially measured 56.55 FPS with individual transforms; after pre-rotating sprite atlases and tuning Balanced density, the final measured run was 60.11 FPS. Timer jitter may produce readings slightly over nominal 60 FPS.

| Simulated live Rain | v1 | v2 Balanced |
|---|---:|---:|
| rAF rendering FPS | 47.42 | 59.99 |
| p95 frame gap, ms | 33.40 | 16.70 |
| Mean render JS time, ms | 0.780 | 0.426 |
| Particles at end | 243 | 434 |
| Camera FPS | not instrumented | 30.01 |
| Gesture result FPS | not instrumented | 17.01 |
| Synthetic inference mean, ms | fixed 25ms workload | 25.04 |
| Result latency mean, ms | not instrumented | 36.47 |

This measures scheduling and rendering behavior with a controlled workload; it does not measure MediaPipe inference latency on Windows. The 26.5% rendering FPS increase in this run is not a claim of universal improvement.

### CPU / memory profile (separate 3-second runs)

CDP process CPU time sums browser, renderer and auxiliary process CPU seconds; totals can exceed wall time on multiple cores. GPU process CPU time is **not** hardware GPU utilization. Main-thread task time and JS heap are page metrics, not total WASM, Canvas or Worker memory. These short samples may vary with process scheduling and garbage collection.

| Metric | v1 | v2 Balanced | v2 Performance |
|---|---:|---:|---:|
| Elapsed wall seconds | 3.032 | 3.027 | 3.023 |
| Aggregate browser process CPU seconds | 3.34 | 5.16 | 5.39 |
| Page main-thread task seconds | 1.824 | 1.752 | 1.597 |
| Mean JS effects render ms | 0.595 | 0.275 | 0.193 |
| Rendering FPS | 52.76 | 59.83 | 59.95 |
| p95 frame gap ms | 33.3 | 16.7 | 16.8 |
| Main JS heap before -> after (bytes) | 2,764,620 -> 5,287,208 | 3,978,280 -> 4,762,532 | 3,425,720 -> 3,354,112 |

In this environment total browser CPU consumption increased in both presets despite more stable frame pacing, lower JS render time and lower page main-thread task time. V2 runs more inference work, frame transfers and richer effects. The two v2 CPU samples do not establish that Performance reduces aggregate CPU on all devices; it demonstrably reduces render canvas resolution (646x403 vs 771x481 here), active particle count (227 vs 431 here) and page task/render time. Profiling on the real Windows device is necessary to confirm lower total resource utilization. No claim of GPU speedup or long-duration leak testing is made. The pool/sprite design deliberately exchanges bounded up-front memory for fewer repeated allocations.

## Regression checks

- 11/11 Node unit tests passed (six original gesture tests plus pool, preset and gate tests).
- All 3 modes render without JS errors, desktop 1280px and mobile 390px responsive layout.
- Real native Worker with injected synthetic recognizer activated Rain from mock dual-hand output; PNG capture included live mock video and overlay.
- Rapid transitions, audio toggle, Stop release of camera tracks, native Worker and active particles passed.
- Worker main-thread fallback, real MediaPipe/WASM/model, GPU delegate comparison and physical camera permissions require target-browser validation; CDN unreachable here. No long-duration soak test or actual Windows benchmark performed.

## Files changed

Modified: `index.html`, `styles.css`, `src/app.js`, `src/camera.js`, `src/effects.js`, `src/audio.js`, `build-single.js`, `package.json`, `README.md`.

Added: `src/inference-worker.js`, `src/quality.js`, `src/diagnostics.js`, `tests/performance.test.js`, `tests/browser/benchmark.py`, `tests/browser/profile.py`, raw JSON and this report.

Unchanged: `src/gestures.js`, `src/snapshot.js`, `tests/gestures.test.js`, `server.js`, `favicon.svg`.

## Next verification on Windows

Use Chrome or Edge with hardware acceleration enabled if stable. Start with Performance + Adaptive. Measure 30-60 seconds per mode using real webcam and two hands, compare CPU/GPU in Windows Task Manager and frame/inference timings in DevTools, observe Worker/Delegate in Diagnostics, repeat Balanced/Ultra. If inference Worker cannot load the pinned build, app falls back to the original 0.10.21 main-thread package. If GPU is unavailable, CPU mode is valid. Use Light pulses off if sensitive to flashes.

References: MediaPipe Gesture Recognizer synchronous API: https://developers.google.com/edge/api/mediapipe/js/tasks-vision.gesturerecognizer ; worker packaging compatibility discussion: https://github.com/google-ai-edge/mediapipe/issues/5479 .
