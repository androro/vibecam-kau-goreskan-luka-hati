# VibeCam v2.1 soundtrack QA

Base: actual VibeCam-v2-Vercel-ready.zip, preserving camera, gesture, inference, snapshot, quality, diagnostics and all AR mode code except the Disco pulse input.

Source asset: original developer MP3, 261687 bytes, stereo, 44100 Hz, 16.352625 s (ffprobe). SHA-256 matches both source and dist asset: 68857d62b623eba62e1ff4df51b3bcaa0fcbe5d0736e4e9e30b794aee5432486. Detected short silence at the beginning and end. Real Chromium decoded loop duration after seam preparation: 16.21065759637188 s, stereo, 44100 Hz. The source file was not transcoded or edited.

Results:
- Node unit tests: 14/14 passed (11 original, 3 audio regressions).
- Real headless Chromium Web Audio playback and simulated camera/inference regression: passed.
- No playback before Start Experience, including manual preview; one source through mode switches, pause/resume, volume changes and stop/restart camera.
- Audio remained active after one natural loop boundary (post-loop analyser RMS 0.06413). This checks actual audio processing but not a subjective listening test on speakers or perfect musical phrase alignment.
- Simulated camera/Worker cleanup and PNG capture passed.
- Injected audio HTTP 404: camera, automatic gesture and manual visual mode remained functional; mobile 390px layout had no horizontal overflow.
- Standalone and Vercel static builds passed; dist contains the exact original MP3.

Limits: Linux headless Chromium, simulated camera and synthetic recognizer. No live Vercel account deployment, real MediaPipe inference, physical webcam, Windows GPU, physical audio hardware or mobile Safari validation. Historical v2 FPS numbers are not v2.1 measurements.
