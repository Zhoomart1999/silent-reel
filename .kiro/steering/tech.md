---
inclusion: always
---

# Tech stack and rules

- **Build:** Vite + React 18 + TypeScript (strict). Package manager: npm. Node 22.
- **Speech-to-text:** `@huggingface/transformers` running Whisper (`onnx-community/whisper-base` or `whisper-tiny`) with word/segment timestamps, inside a **Web Worker**. Show model download progress. Prefer WebGPU, fall back to WASM.
- **Audio extraction:** decode the input file with `AudioContext.decodeAudioData`, resample to 16 kHz mono for Whisper.
- **Film look:** a single WebGL2 fragment shader on a canvas (sepia/BW, grain, scratches, gate weave, flicker, vignette). Parameters come from a typed `FilmLook` preset object.
- **Intertitles:** rendered on canvas with an Art Deco frame; fonts are open-licensed Google Fonts (e.g. "Limelight", "Poiret One", "Cormorant").
- **Music:** procedural ragtime/stride piano generated with WebAudio (`OfflineAudioContext` for export). No samples or recordings with unclear licenses.
- **Export:** WebCodecs (`VideoEncoder`/`AudioEncoder`) + `mp4-muxer`, H.264 + AAC, 1080x1920, 30 fps. Fallback message if WebCodecs is unavailable.
- **Testing:** Vitest for unit tests, **fast-check** for property-based tests of pure logic (segmenting transcript into cards, card timing, timeline building, music scheduling).
- **Hosting:** static build deployed to GitHub Pages (`base` set in `vite.config.ts`).
- **Quality gates:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` must all pass.

## Code rules
- Keep pure logic (timeline, segmentation, music theory) in `src/core/` with no DOM access, so it is unit- and property-testable.
- Heavy work (Whisper, encoding) never blocks the main thread.
- No backend, no analytics, no tracking.
- Every dependency must be open source with a permissive license.
