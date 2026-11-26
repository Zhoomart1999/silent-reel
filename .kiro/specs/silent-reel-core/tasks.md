# Implementation Plan: Silent Reel Core

## Overview

Build the Silent Reel browser application incrementally, starting from the project scaffold and shared types, then layering in pure-logic modules (segmentation, timeline, audio decode), the Whisper Web Worker, canvas and WebGL2 renderers, and finally the React UI screens. Each group produces runnable, testable artifacts before the next group depends on them. Property-based tests follow immediately after the pure functions they validate.

## Tasks

- [x] 1. Initialise Vite + React 18 + TypeScript strict project scaffold
  - Run `npm create vite@latest` with the React + TypeScript template, then set `"strict": true`, `"noUncheckedIndexedAccess": true`, and `"exactOptionalPropertyTypes": true` in `tsconfig.json`.
  - Set `target: "ES2022"`, `module: "ESNext"`, `moduleResolution: "bundler"`, and `lib: ["ES2022", "DOM", "DOM.Iterable"]`.
  - Add path aliases `@core`, `@render`, `@audio`, `@ui` in `vite.config.ts`.
  - Set `base: "/silent-reel/"` in `vite.config.ts` for GitHub Pages.
  - Set `worker.format: "es"` in `vite.config.ts` so ES-module workers load correctly.
  - _Requirements: 1.1, 1.2, 1.5, 15.2_

- [x] 2. Configure ESLint with TypeScript strict ruleset
  - Install `@typescript-eslint/parser`, `@typescript-eslint/eslint-plugin`, and `eslint-plugin-react-hooks`.
  - Create `eslint.config.ts` extending `plugin:@typescript-eslint/strict-type-checked` and `plugin:react-hooks/recommended`.
  - Enable `@typescript-eslint/no-explicit-any: error` and `@typescript-eslint/no-floating-promises: error`.
  - Add `"lint": "eslint src tests"` to `package.json` scripts.
  - _Requirements: 1.3_

- [x] 3. Configure Vitest and fast-check
  - Install `vitest`, `@vitest/coverage-v8`, `jsdom`, `@testing-library/jest-dom`, and `fast-check`.
  - Add `test` configuration to `vite.config.ts`: `environment: "jsdom"`, `globals: true`, `setupFiles: ["tests/setup.ts"]`, coverage thresholds `lines: 80, branches: 75`.
  - Create `tests/setup.ts` that imports `@testing-library/jest-dom/vitest`.
  - Add `"test": "vitest --run"` to `package.json` scripts.
  - _Requirements: 1.4, 6.6, 8.6_

- [x] 4. Add CSS design-system tokens and Google Fonts
  - Create `src/styles/tokens.css` with CSS custom properties: `--color-velvet`, `--color-cream`, `--color-gold`, `--color-crimson`, `--color-silver`, `--font-display`, `--font-heading`, `--font-body`, `--spacing-base`, `--radius-card`.
  - Inject Google Fonts `<link>` tags for Limelight, Poiret One, and Cormorant Garamond into `index.html`.
  - Import `tokens.css` in the root `main.tsx`.
  - _Requirements: 13.4, 13.5_

- [x] 5. Checkpoint — verify all quality gates pass on the empty scaffold
  - Ensure `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` each exit with code 0.
  - _Requirements: 1.6_

- [ ] 6. Define all shared TypeScript types in `src/core/types.ts`
  - Define `TranscriptWord`, `IntertitleCard`, `VideoSegment`, `CardSegment`, `TimelineSegment` (discriminated union), `FilmLook`, `AppScreen` enum, and `AppState`.
  - Define `MainToWorkerMessage` and `WorkerToMainMessage` discriminated unions with all message variants from the design's worker protocol table.
  - Define `TranscriptionErrorCode` union type and `AudioDecodeError` class.
  - _Requirements: 2.1, 3.4, 3.5, 4.6, 4.7, 5.1, 7.1, 10.2_

- [ ] 7. Implement `segmentTranscript()` in `src/core/segmentation.ts`
  - Implement the greedy 12-word packing algorithm: accumulate words up to 12, then emit a card and reset.
  - Compute `durationSeconds` as `Math.max(words.length / 2.5, 1.5)` for each card.
  - Set each card's `startTime` to the `startTime` of its first word; generate a stable `id` via `crypto.randomUUID()`.
  - Return `[]` for empty input; no DOM or browser API calls.
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

- [ ] 8. Write unit tests for `segmentTranscript()` in `tests/segmentation.test.ts`
  - [ ]* 8.1 Test empty transcript returns `[]`
    - _Requirements: 5.1_
  - [ ]* 8.2 Test a single-word transcript produces one card with text equal to the word
    - _Requirements: 5.1, 5.6_
  - [ ]* 8.3 Test exactly 12 words produce one card; 13 words produce two cards
    - _Requirements: 5.2_
  - [ ]* 8.4 Test duration formula: 1 word → 1.5 s, 5 words → 2.0 s, 12 words → 4.8 s
    - _Requirements: 5.3_

- [ ] 9. Write fast-check property tests for `segmentTranscript()` in `tests/segmentation.prop.test.ts`
  - [ ]* 9.1 **Property 1: Word Coverage Round-Trip** — for any generated transcript, flattening all card word arrays must equal the original input words in order
    - **Property 1: Word Coverage Round-Trip**
    - **Validates: Requirements 5.1, 5.6, 6.2**
  - [ ]* 9.2 **Property 2: Card Size Invariant** — for any generated transcript, every output card contains at most 12 words
    - **Property 2: Card Size Invariant**
    - **Validates: Requirements 5.2, 6.3**
  - [ ]* 9.3 **Property 3: Card Duration Formula** — for any generated transcript, every card's `durationSeconds` equals `Math.max(wordCount / 2.5, 1.5)` and is strictly greater than zero
    - **Property 3: Card Duration Formula**
    - **Validates: Requirements 5.3, 6.4**
  - [ ]* 9.4 **Property 4: Segmenter Start Time Assignment** — for any transcript with monotonically increasing timestamps, every card's `startTime` equals its first word's `startTime`
    - **Property 4: Segmenter Start Time Assignment**
    - **Validates: Requirements 5.4**

- [ ] 10. Implement `buildTimeline()` in `src/core/timeline.ts`
  - Sort cards by `startTime`; iterate with a floating `cursor` initialised to 0.
  - Before each card, if `cursor < card.startTime`, push a `VideoSegment` covering the gap.
  - Push a `CardSegment` for the card; advance `cursor` to `Math.max(cursor, card.startTime + card.durationSeconds)`.
  - After all cards, if `cursor < videoDurationSeconds`, push a final `VideoSegment`.
  - Return `[{ kind: "video", startTime: 0, endTime: videoDuration }]` for empty card arrays.
  - No DOM or browser API calls.
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

- [ ] 11. Write unit tests for `buildTimeline()` in `tests/timeline.test.ts`
  - [ ]* 11.1 Test empty card array returns a single `VideoSegment` spanning the full duration
    - _Requirements: 7.1, 7.3_
  - [ ]* 11.2 Test a single card at t=0 produces a `CardSegment` then a `VideoSegment` with no gap
    - _Requirements: 7.2, 7.5_
  - [ ]* 11.3 Test a card at an interior time produces a leading `VideoSegment`, then a `CardSegment`, then a trailing `VideoSegment`
    - _Requirements: 7.3, 7.4_
  - [ ]* 11.4 Test two overlapping cards (second starts before first ends) produces non-overlapping output
    - _Requirements: 7.5_

- [ ] 12. Write fast-check property tests for `buildTimeline()` in `tests/timeline.prop.test.ts`
  - [ ]* 12.1 **Property 5: Timeline Non-Overlap Invariant** — for any valid card array and video duration, no two adjacent segments overlap (`segments[i].endTime <= segments[i+1].startTime`)
    - **Property 5: Timeline Non-Overlap Invariant**
    - **Validates: Requirements 7.5, 8.2**
  - [ ]* 12.2 **Property 6: Timeline Sort Order Invariant** — for any valid inputs, all segments are sorted in strictly ascending order by `startTime`
    - **Property 6: Timeline Sort Order Invariant**
    - **Validates: Requirements 7.4, 8.3**
  - [ ]* 12.3 **Property 7: Timeline Total Duration Invariant** — for any valid inputs, the sum of all segment durations equals `videoDurationSeconds` within ±0.001 s
    - **Property 7: Timeline Total Duration Invariant**
    - **Validates: Requirements 7.3, 8.4**
  - [ ]* 12.4 **Property 8: Timeline Card Coverage** — for any valid inputs, every input `IntertitleCard` appears as exactly one `CardSegment` in the output
    - **Property 8: Timeline Card Coverage**
    - **Validates: Requirements 7.2, 8.5**

- [ ] 13. Checkpoint — ensure segmentation and timeline tests pass
  - Run `npm test` and confirm all tests in `tests/segmentation*.ts` and `tests/timeline*.ts` pass.

- [ ] 14. Implement `decodeAudio()` in `src/audio/decode.ts`
  - Accept a `File` and return a `Promise<Float32Array>` of 16 kHz mono PCM samples.
  - Decode the file with `AudioContext.decodeAudioData`; down-mix to mono by averaging all channel sample arrays.
  - Resample to 16,000 Hz using an `OfflineAudioContext` with the computed frame count.
  - Catch any rejection from `decodeAudioData` and re-throw a typed `AudioDecodeError` with a human-readable message.
  - Perform all work asynchronously; never block the main thread synchronously.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [ ] 15. Write unit tests for `decodeAudio()` in `tests/audioDecoder.test.ts`
  - [ ]* 15.1 Test that a single-channel buffer passes through unchanged (mono identity)
    - _Requirements: 3.2_
  - [ ]* 15.2 Test that a 2-channel buffer is averaged correctly per sample
    - **Property 10: Audio Channel Down-Mix**
    - **Validates: Requirements 3.2**
  - [ ]* 15.3 Test that a `decodeAudioData` rejection surfaces as an `AudioDecodeError`
    - _Requirements: 3.5_

- [ ] 16. Implement `transcribe.worker.ts` in `src/workers/`
  - Add a `detectBackend()` async function that checks `navigator.gpu`, requests an adapter, and returns `"webgpu"` or `"wasm"`.
  - Handle a `load` message: call `detectBackend()`, initialise the `@huggingface/transformers` pipeline with `progress_callback`, post `progress` messages during download, then post `ready`.
  - Handle a `transcribe` message: run inference with `return_timestamps: "word"`, `chunk_length_s: 30`, `stride_length_s: 5`; map `chunks` to `TranscriptWord[]`; post `result`.
  - Wrap both handlers in `try/catch`; on failure post a typed `error` message with a `TranscriptionErrorCode`.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6, 4.7, 4.8_

- [ ] 17. Write a compile-time type-correctness test for the worker message protocol in `tests/workerProtocol.test.ts`
  - [ ]* 17.1 Assert that all `MainToWorkerMessage` and `WorkerToMainMessage` variants from `types.ts` are exhaustively handled via discriminated-union narrowing (TypeScript compile check, no runtime assertion needed)
    - _Requirements: 4.6, 4.7_

- [ ] 18. Implement `renderIntertitle()` in `src/render/intertitleRenderer.ts`
  - Fill the canvas black; stroke a double-rule border in `#b8913f` inset 24 px and 32 px from each edge, with the outer stroke at `lineWidth: 3` and the inner at `lineWidth: 1`.
  - Draw a 10×10 px diamond ornament at each outer-border corner filled in `#b8913f`.
  - Compute initial font size as `Math.min(width, height) * 0.07`; word-wrap `card.text` using `ctx.measureText` so no line exceeds `width - 80` px; centre the text block vertically in the inner frame.
  - Render text in `#efe6d2` using Cormorant Garamond; guard against empty text (render frame only).
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.7_

- [ ] 19. Write unit tests for `renderIntertitle()` in `tests/intertitleRenderer.test.ts`
  - [ ]* 19.1 Test that `renderIntertitle()` calls `fillRect` with black before any stroke call (background painted first)
    - _Requirements: 9.1_
  - [ ]* 19.2 Test that `renderIntertitle()` calls `strokeRect` at least twice (double border)
    - _Requirements: 9.2_
  - [ ]* 19.3 Test that `renderIntertitle()` sets `fillStyle` to `#efe6d2` before calling `fillText` for a non-empty card
    - _Requirements: 9.4_
  - [ ]* 19.4 Test that `renderIntertitle()` does not call `fillText` when `card.text` is empty
    - _Requirements: 9.7_

- [ ] 20. Define named `FilmLook` presets in `src/core/filmLookPresets.ts`
  - Export `FILM_LOOK_PRESETS` as a `Record<string, FilmLook>` containing `"Classic Sepia"` and `"Nitrate BW"` with values matching the design specification.
  - _Requirements: 10.9_

- [ ] 21. Write unit tests for `FilmLook` presets in `tests/filmLook.test.ts`
  - [ ]* 21.1 Test that both `"Classic Sepia"` and `"Nitrate BW"` presets are present in `FILM_LOOK_PRESETS`
    - _Requirements: 10.9_
  - [ ]* 21.2 **Property 9: FilmLook Uniform Range** — for all numeric fields of both presets, values are within [0.0, 1.0]
    - **Property 9: FilmLook Uniform Range**
    - **Validates: Requirements 10.2, 10.4, 10.5, 10.6, 10.7, 10.8**

- [ ] 22. Implement `FilmShaderPipeline` in `src/render/filmShader.ts`
  - Compile the vertex shader (full-screen quad, pass-through UV) and fragment shader (gate weave → sample → luminance → sepia/BW → grain → scratches → flicker → vignette → output) as inline GLSL strings.
  - Expose a constructor that accepts a `<canvas>` and sets `unsupported = true` if `getContext("webgl2")` returns null.
  - Expose a `draw(source: VideoFrame | HTMLVideoElement, look: FilmLook, timeSeconds: number)` method that uploads the texture, sets all uniforms, and calls `gl.drawArrays`.
  - Before setting uniforms, override `flickerStrength` and `gateWeaveAmplitude` to `0` when `window.matchMedia("(prefers-reduced-motion: reduce)").matches`.
  - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.10, 11.6, 13.3_

- [ ] 23. Checkpoint — ensure all core-logic and renderer tests pass
  - Run `npm test` and confirm zero failures across all test files created so far.

- [ ] 24. Implement `DropScreen` component in `src/ui/DropScreen.tsx`
  - Render a drag-and-drop zone and an `<input type="file">` accepting `video/mp4,video/webm,video/quicktime`.
  - On file selection, validate MIME type; if invalid, display an inline error and stay on the screen.
  - Load a hidden `<video>` element to read `duration`; if duration > 90 s, display the 90-second limit error.
  - On valid file, dispatch `FILE_ACCEPTED` with the file and duration; display file name and duration (rounded to one decimal).
  - Apply `drop-zone--active` CSS class during drag-over.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

- [ ] 25. Implement the top-level `App` component with `useReducer` state machine in `src/ui/App.tsx`
  - Define the reducer handling all actions from the design's action table: `FILE_ACCEPTED`, `FILE_ERROR`, `TRANSCRIBE_PROGRESS`, `TRANSCRIBE_COMPLETE`, `TRANSCRIBE_ERROR`, `CARD_TEXT_CHANGED`, `CARD_DELETED`, `CARDS_REORDERED`, `FILM_LOOK_CHANGED`, `GO_PREVIEW`, `GO_BACK`.
  - Render the correct screen component based on `state.screen`.
  - On `TRANSCRIBE_COMPLETE`, call `segmentTranscript()` and `buildTimeline()` to populate `state.cards` and `state.timeline`.
  - On `CARD_TEXT_CHANGED`, `CARD_DELETED`, and `CARDS_REORDERED`, re-invoke `buildTimeline()` and update `state.timeline`.
  - _Requirements: 2.1, 4.6, 5.1, 7.1, 11.1, 12.2_

- [ ] 26. Implement `TranscribeScreen` component in `src/ui/TranscribeScreen.tsx`
  - On mount, call `decodeAudio()` with the accepted file, then transfer the resulting `Float32Array` to `TranscribeWorker` via `postMessage` with the buffer as a `Transferable`.
  - Display a `<progress>` element bound to `transcribeProgress.loaded / transcribeProgress.total`; update on `progress` worker messages.
  - Show the backend in use ("Processing with WebGPU" / "Processing with WASM") received from the worker's `ready` message payload.
  - On `result` message, dispatch `TRANSCRIBE_COMPLETE`; on `error` message, dispatch `TRANSCRIBE_ERROR` and show the error with a retry button that dispatches `GO_BACK`.
  - _Requirements: 4.2, 4.3, 4.4, 4.5, 4.7, 3.6_

- [ ] 27. Implement `EditCardsScreen` component in `src/ui/EditCardsScreen.tsx`
  - Render an ordered list of card editors, each with a `<textarea>` for card text, a word-count badge, and a duration badge that updates in real time using `Math.max(wordCount / 2.5, 1.5)`.
  - On each keystroke, count words; if > 12, show an inline validation message and do not dispatch `CARD_TEXT_CHANGED`.
  - Implement drag-and-drop reorder using the HTML5 `draggable` API; dispatch `CARDS_REORDERED` on drop.
  - Render a delete button per card that dispatches `CARD_DELETED`.
  - Render a "Preview" button that dispatches `GO_PREVIEW`.
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_

- [ ] 28. Implement `PreviewScreen` component in `src/ui/PreviewScreen.tsx`
  - Lay out proscenium chrome: two `<div>` panels styled as `#6e1414` curtains flanking a central `<canvas>` with a 9:16 aspect ratio capped to viewport height.
  - On each `requestAnimationFrame`, compare `performance.now()` to the active `TimelineSegment`'s time range; for a `VideoSegment`, call `FilmShaderPipeline.draw`; for a `CardSegment`, call `renderIntertitle()`.
  - Render play/pause `<button>` and a seek `<input type="range">` bound to the playback cursor.
  - Render a `<select>` for film look preset selection dispatching `FILM_LOOK_CHANGED`.
  - If `FilmShaderPipeline.unsupported` is true, display the WebGL2 fallback message and continue rendering without the shader.
  - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 10.10_

- [ ] 29. Add accessibility attributes and keyboard navigation
  - Add `aria-label` attributes to all icon-only controls (play/pause, delete, drag handle) and to all `<canvas>` elements.
  - Ensure all interactive controls receive visible focus rings via CSS (`:focus-visible` outline).
  - Verify that tab order follows logical DOM order on all four screens.
  - _Requirements: 13.1, 13.2, 13.6_

- [ ] 30. Add `README.md` to the repository root
  - Document: what Silent Reel is, how to run locally (`npm install && npm run dev`), how Kiro was used in development, and the MIT license.
  - _Requirements: 15.3_

- [ ] 31. Final checkpoint — all quality gates pass end-to-end
  - Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` and confirm all exit with code 0.
  - _Requirements: 1.6, 15.1, 15.2_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP, but each one validates a correctness property or covers a critical edge case.
- Property tests (tasks 9, 12, 15.2, 21.2) use `fc.assert(fc.property(...), { numRuns: 100 })` with `@fast-check/vitest` for reproducible seed-based failure reporting.
- Worker message protocol types are validated at compile time (task 17); no runtime mock of the worker is required at this stage.
- The `FilmShaderPipeline` constructor gracefully degrades when WebGL2 is unavailable, so `PreviewScreen` does not need separate fallback branching beyond checking `pipeline.unsupported`.
- Google Fonts are injected via `<link>` in `index.html`; the `IntertitleRenderer` calls `document.fonts.load()` and waits for the promise before its first render, with a system-serif fallback if the CDN is blocked (Requirement 14.4).
- All heavy work (Whisper inference, audio decode) runs off the main thread or asynchronously; the main thread is never blocked synchronously.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2", "3", "4"] },
    { "id": 1, "tasks": ["5"] },
    { "id": 2, "tasks": ["6"] },
    { "id": 3, "tasks": ["7"] },
    { "id": 4, "tasks": ["8.1", "8.2", "8.3", "8.4", "9.1", "9.2", "9.3", "9.4"] },
    { "id": 5, "tasks": ["10"] },
    { "id": 6, "tasks": ["11.1", "11.2", "11.3", "11.4", "12.1", "12.2", "12.3", "12.4"] },
    { "id": 7, "tasks": ["13"] },
    { "id": 8, "tasks": ["14", "16", "20"] },
    { "id": 9, "tasks": ["15.1", "15.2", "15.3", "17.1", "18", "21.1", "21.2"] },
    { "id": 10, "tasks": ["19.1", "19.2", "19.3", "19.4", "22"] },
    { "id": 11, "tasks": ["23"] },
    { "id": 12, "tasks": ["24", "25"] },
    { "id": 13, "tasks": ["26"] },
    { "id": 14, "tasks": ["27"] },
    { "id": 15, "tasks": ["28"] },
    { "id": 16, "tasks": ["29", "30"] },
    { "id": 17, "tasks": ["31"] }
  ]
}
```
