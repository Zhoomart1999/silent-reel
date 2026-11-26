---
inclusion: always
---

# Project structure

```
src/
  core/          pure TypeScript: timeline, card segmentation, timing, music theory (no DOM)
  workers/       transcribe.worker.ts (Whisper)
  render/        WebGL film shader, intertitle canvas renderer, frame compositor
  audio/         WebAudio piano synth, offline render for export
  export/        WebCodecs + mp4-muxer pipeline
  ui/            React components (screens: Drop, Transcribe, Edit cards, Preview, Export)
  styles/        CSS tokens for the 1920s design system
tests/           Vitest unit tests and fast-check property tests (*.test.ts, *.prop.test.ts)
public/          static assets (logo, sample clip)
```

- One concern per file; components stay under ~200 lines.
- Shared types live in `src/core/types.ts`.
- `README.md` explains what it is, how to run it, how Kiro was used, and the license (MIT).
