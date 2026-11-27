# Silent Reel

**Silent Reel** turns a talking vertical video (9:16, up to 90 seconds) into a silent-era short film — right in your browser, with no upload and no account.

## What it does

1. **Drop a video** — MP4, WebM, or QuickTime.
2. **Transcribe** — Whisper (`onnx-community/whisper-base`) runs in a Web Worker, decoding audio locally at 16 kHz and producing word-level timestamps. It prefers WebGPU and falls back to quantised WASM.
3. **Edit intertitle cards** — the transcript is segmented into Art Deco title cards (≤ 12 words each). You can edit text, reorder, or delete cards before export.
4. **Preview** — a "Haunted Picture Palace" proscenium with red curtains frames the canvas. A WebGL2 fragment shader applies the silent-era film look (sepia or B&W, grain, scratches, gate weave, flicker, vignette). Intertitle cards are rendered on a 2D canvas with a gold Art Deco border.
5. **Export** *(coming soon)* — WebCodecs + mp4-muxer pipeline will produce a 1080 × 1920 H.264/AAC MP4.

Everything — speech recognition, video processing, rendering — runs locally. Your video never leaves your device.

## Running locally

```bash
node --version   # requires Node 22+
npm install
npm run dev      # Vite dev server at http://localhost:5173/silent-reel/
```

## Other commands

```bash
npm run build       # production build (outputs to dist/)
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint strict TypeScript + React hooks
npm test            # Vitest unit + fast-check property tests
npm run preview     # serve the production build locally
```

## How Kiro was used

Kiro (Kiroween 2026 — Resurrection category) drove the full implementation from a spec:

- Generated the project scaffold, tsconfig, ESLint config, and Vitest setup from task descriptions.
- Wrote all pure-logic modules (`segmentation.ts`, `timeline.ts`) and their unit + property-based tests in `fast-check`.
- Implemented the Whisper Web Worker message protocol, the WebGL2 film shader, and the Art Deco canvas intertitle renderer.
- Built all four React screens (`DropScreen`, `TranscribeScreen`, `EditCardsScreen`, `PreviewScreen`) and the `useReducer` state machine.
- Applied the "Haunted Picture Palace" design system (tokens, fonts, curtains, dust specks) across every component.
- Enforced WCAG AA accessibility (focus rings, aria labels, live regions, `prefers-reduced-motion`) at each file save via a post-save hook.
- Ran all quality gates (`lint`, `typecheck`, `test`, `build`) at the end to confirm zero failures.

The spec files live in `.kiro/specs/silent-reel-core/`.

## Project structure

```
src/
  core/        pure TypeScript — segmentation, timeline, film-look presets, types
  workers/     Whisper Web Worker (transcribe.worker.ts)
  render/      WebGL2 film shader, Art Deco intertitle canvas renderer
  audio/       AudioContext decode + 16 kHz resampler
  ui/          React screens + useReducer state machine
  styles/      CSS design-system tokens and screen layouts
tests/         Vitest unit tests and fast-check property tests
public/        static assets
```

## License

MIT © 2026
