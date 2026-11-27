# Silent Reel: Devpost submission draft

> Draft text for the Kiroween 2026 Devpost page. Fill the bracketed links before submitting.

**Tagline:** Resurrecting 1920s silent cinema for a world that scrolls with the sound off.

**Category:** Resurrection

**Links:** App [GitHub Pages URL] · Code https://github.com/Zhoomart1999/silent-reel · Demo [YouTube URL]

## Inspiration
Most short-form video is watched on mute: on the bus, in class, in bed next to someone sleeping. Creators fight this with auto-captions that all look the same. But a hundred years ago, filmmakers solved the exact same problem with no sound at all. They used intertitles, expressive pictures and a live piano player. We asked: what if we brought that dead art form back as a tool?

## What it does
Drop in a talking vertical video. Silent Reel:
1. **Listens.** Whisper runs inside your browser and transcribes the speech with word-level timing.
2. **Writes intertitles.** The transcript is cut into Art Deco title cards (at most 12 words each), timed for comfortable reading. You can edit, reorder or delete any card.
3. **Ages the film.** A WebGL2 shader adds sepia, grain, scratches, gate weave, projector flicker and vignette.
4. **Plays the piano.** A procedural ragtime/stride score is generated with WebAudio, so there is no copyrighted music. *(in progress)*
5. **Exports.** A ready-to-post 1080×1920 MP4 is produced with WebCodecs. *(in progress)*

Nothing is uploaded. There is no server and no account. Your video never leaves your device.

**Who it helps:** creators who want sound-off viewers to get the whole message and a look that stops the scroll, and deaf and hard-of-hearing viewers, because every word lives on screen.

## How we built it
Vite + React 18 + strict TypeScript, `@huggingface/transformers` (Whisper in a Web Worker, WebGPU with WASM fallback), a hand-written WebGL2 film shader, a canvas intertitle renderer, Vitest and fast-check. It is a static site on GitHub Pages.

## How Kiro was used
All application code in this repository was written by Kiro. The `.kiro/` folder sits at the repo root and is fully committed.

- **Steering (`.kiro/steering/`).** `product.md`, `tech.md` and `structure.md` are always included. `design-system.md` only loads when Kiro touches UI, style or render files (`fileMatch`), which keeps the "Haunted Picture Palace" rules out of the context window for pure logic work.
- **Spec-driven development (`.kiro/specs/silent-reel-core/`).** Kiro turned a one-paragraph brief into 15 EARS-style requirements, a design document and 31 tasks, then executed them in order. Every commit message names the task range it implements.
- **Property-based testing.** Correctness properties from the design doc became fast-check tests. Examples: cards never exceed 12 words, the timeline has no overlapping segments, and every transcript word appears in exactly one card.
- **Hooks (`.kiro/hooks/`).**
  - `typecheck-on-save` (command): runs the type checker after every TypeScript save.
  - `core-tests-on-save` (command): runs the tests after every change to `src/core`.
  - `full-check-on-stop` (command): lint, tests and build must all pass before Kiro finishes a turn.
  - `a11y-review-ui` (agent): reviews each saved component against the design system for keyboard access, contrast and reduced motion.
  - `readme-sync` (agent): keeps this README in sync with finished tasks.
- **Kiro CLI, headless.** We drove Kiro from the terminal with `kiro-cli chat --no-interactive --mode spec`, so spec creation and task execution were scriptable and repeatable.
- **Debugging loop.** When Whisper crashed with "Model outputs must contain cross attentions", we gave Kiro the error. It switched to the timestamped ONNX export and added a segment-level fallback with word-time interpolation, covered by new tests.

Full disclosure: we used Claude Code as an orchestrator. It wrote the steering and hook files, launched Kiro runs, and checked results in a browser. The application code, specs and tests were produced by Kiro.

## Challenges
- Getting word-level timestamps from Whisper in the browser. The default ONNX export has no cross-attention outputs.
- Sharing one canvas between WebGL frames and 2D intertitle cards.
- Splitting a transcript into cards that are short enough to read but never cut a thought in half.

## Accomplishments
- A full speech-to-intertitle pipeline that runs offline in a browser tab.
- 60+ unit and property-based tests, with strict TypeScript and lint gates enforced by hooks.

## What we learned
Steering scoped with `fileMatch` keeps an agent focused. Hooks that block on failing gates make "done" mean done.

## What's next
Multiple piano moods, real 18 fps undercranking, hand-drawn title-card styles, and a mobile-friendly export.

## Built with
kiro, typescript, react, vite, webgl, webaudio, webcodecs, whisper, transformers.js, fast-check, vitest, github-pages
