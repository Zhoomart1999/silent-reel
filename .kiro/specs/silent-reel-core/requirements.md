# Requirements Document

## Introduction

Silent Reel Core is the foundational layer of the Silent Reel browser application. It transforms a creator's talking vertical video (9:16, up to ~90 seconds) into a silent-film aesthetic: speech is transcribed locally in the browser and segmented into Art Deco intertitle cards, the picture receives an authentic film-look effect via a WebGL2 shader, and the composed timeline is previewed in a "Haunted Picture Palace" UI with inline card editing. No data leaves the browser at any point. The spec covers the project scaffold, audio decode pipeline, Whisper transcription worker, pure core logic, intertitle renderer, film-look shader, and the live preview/edit UI.

## Glossary

- **App**: The Silent Reel single-page application running entirely in the browser.
- **Drop_Screen**: The initial React UI screen where the user supplies a video file.
- **Transcribe_Screen**: The React UI screen shown while Whisper processes the audio.
- **Edit_Screen**: The React UI screen where the user reviews and edits intertitle cards.
- **Preview_Screen**: The React UI screen showing the composed timeline with film look applied.
- **Transcription_Worker**: The Web Worker (`src/workers/transcribe.worker.ts`) that runs Whisper inference off the main thread.
- **Whisper**: The `onnx-community/whisper-base` (or `whisper-tiny`) model loaded via `@huggingface/transformers`.
- **AudioDecoder**: The browser `AudioContext.decodeAudioData` pipeline that extracts and resamples audio.
- **Segmenter**: The pure TypeScript function in `src/core/` that splits a word-timestamped transcript into intertitle cards.
- **TimelineBuilder**: The pure TypeScript function in `src/core/` that interleaves video shot segments with intertitle card segments to produce a `Timeline`.
- **Timeline**: An ordered array of non-overlapping `Segment` objects, each typed as either `VideoSegment` or `CardSegment`.
- **VideoSegment**: A `Segment` spanning a continuous run of original video frames.
- **CardSegment**: A `Segment` during which a single intertitle card is displayed.
- **IntertitleRenderer**: The canvas-based renderer in `src/render/` that draws Art Deco intertitle cards.
- **FilmShader**: The WebGL2 fragment shader pipeline in `src/render/` that applies film-look effects to a video frame canvas.
- **FilmLook**: A typed TypeScript object whose fields parameterise the FilmShader (sepia/BW level, grain intensity, scratch density, gate-weave amplitude, flicker strength, vignette radius).
- **Card**: A single intertitle card object with text, start time, and display duration.
- **Transcript**: The ordered array of word objects (text, start time, end time) produced by Whisper.
- **WordsPerSecond**: The reading-speed constant used to calculate a card's minimum display duration (default: 2.5 words per second, minimum 1.5 seconds).
- **Art_Deco_Frame**: The ornamental double-gold border with corner ornaments drawn by the IntertitleRenderer.
- **Proscenium**: The theatre-frame UI chrome (red curtains, projector beam) surrounding the Preview_Screen canvas.
- **WCAG_AA**: The Web Content Accessibility Guidelines 2.1 Level AA contrast ratio standard (≥ 4.5:1 for normal text, ≥ 3:1 for large text).

---

## Requirements

### Requirement 1: Project Scaffold

**User Story:** As a developer, I want a fully configured Vite + React 18 + TypeScript strict project with linting, testing, and GitHub Pages deployment, so that all quality gates pass from the first commit.

#### Acceptance Criteria

1. THE App SHALL be scaffolded with Vite, React 18, and TypeScript configured in strict mode (`strict: true` in `tsconfig.json`).
2. THE App SHALL use npm as the package manager and require Node 22 or later.
3. THE App SHALL include ESLint configured to enforce the TypeScript strict ruleset, runnable via `npm run lint`.
4. THE App SHALL include Vitest and fast-check configured for unit and property-based tests, runnable via `npm test`.
5. THE App SHALL include a `vite.config.ts` with the `base` option set to the GitHub Pages repository sub-path so that static assets resolve correctly on GitHub Pages.
6. WHEN `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` are each executed on the unmodified scaffold, THE App SHALL exit with code 0 for every command.

---

### Requirement 2: Video File Ingestion

**User Story:** As a creator, I want to drop or select a vertical video file, so that the app can process it without sending anything to a server.

#### Acceptance Criteria

1. WHEN the user drops a video file onto the Drop_Screen or selects one via a file-input control, THE Drop_Screen SHALL accept the file and transition to the Transcribe_Screen.
2. THE Drop_Screen SHALL accept files with MIME types `video/mp4`, `video/webm`, and `video/quicktime`.
3. THE Drop_Screen SHALL display the accepted file's name and duration (in seconds, rounded to one decimal place) after the file is loaded.
4. IF a user drops a file whose MIME type is not in the accepted list, THEN THE Drop_Screen SHALL display an inline error message stating the file type is not supported, and SHALL remain on the Drop_Screen.
5. IF a user drops a file whose decoded audio duration exceeds 90 seconds, THEN THE Drop_Screen SHALL display an inline error message stating the 90-second limit, and SHALL remain on the Drop_Screen.
6. THE App SHALL process the video file entirely within the browser and SHALL NOT transmit the file or any derived data to any external server.

---

### Requirement 3: Audio Decode and Resampling

**User Story:** As a developer, I want the audio track extracted and resampled to 16 kHz mono, so that Whisper receives the exact input format it requires.

#### Acceptance Criteria

1. WHEN a video file is accepted, THE AudioDecoder SHALL decode the file's audio track using `AudioContext.decodeAudioData`.
2. THE AudioDecoder SHALL down-mix all audio channels to mono by averaging channel samples.
3. THE AudioDecoder SHALL resample the mono audio to exactly 16,000 Hz using the `OfflineAudioContext` resampling pipeline.
4. THE AudioDecoder SHALL produce a `Float32Array` of 32-bit floating-point PCM samples normalised to the range [−1.0, 1.0].
5. IF `AudioContext.decodeAudioData` throws an error, THEN THE AudioDecoder SHALL propagate a typed `AudioDecodeError` to the calling UI layer with a human-readable message.
6. THE AudioDecoder SHALL complete decoding and resampling without blocking the main browser thread (processing is performed asynchronously).

---

### Requirement 4: In-Browser Whisper Transcription

**User Story:** As a creator, I want my speech transcribed privately in the browser, so that no audio is ever sent to a server and I see accurate word-level timestamps.

#### Acceptance Criteria

1. WHEN the AudioDecoder produces a `Float32Array`, THE Transcription_Worker SHALL load the `onnx-community/whisper-base` model via `@huggingface/transformers` and run inference on that array.
2. THE Transcription_Worker SHALL run entirely inside a Web Worker so that Whisper inference never blocks the main browser thread.
3. THE Transcription_Worker SHALL prefer the WebGPU backend and SHALL fall back to the WASM backend when WebGPU is unavailable in the current browser.
4. WHILE the Whisper model is being downloaded, THE Transcription_Worker SHALL send progress messages to the main thread containing the downloaded byte count and total byte count.
5. THE Transcribe_Screen SHALL display a progress indicator updated by the model-download progress messages from the Transcription_Worker.
6. WHEN inference is complete, THE Transcription_Worker SHALL return a `Transcript` to the main thread: an ordered array of word objects each containing the word text, start time in seconds, and end time in seconds.
7. IF the Transcription_Worker encounters an inference error, THEN THE Transcription_Worker SHALL send a typed `TranscriptionError` message to the main thread with a human-readable description, and THE Transcribe_Screen SHALL display that error.
8. THE App SHALL NOT transmit audio samples, transcripts, or any derived data to any external server.

---

### Requirement 5: Card Segmentation (Pure Core Logic)

**User Story:** As a creator, I want my transcript automatically broken into short intertitle cards, so that each card is readable within its display window.

#### Acceptance Criteria

1. THE Segmenter SHALL accept a `Transcript` and return an ordered array of `Card` objects.
2. THE Segmenter SHALL group consecutive words into cards such that no single `Card` contains more than 12 words.
3. THE Segmenter SHALL calculate each card's display duration as `max(wordCount / WordsPerSecond, 1.5)` seconds.
4. THE Segmenter SHALL assign each card a start time equal to the start time of its first word in the `Transcript`.
5. THE Segmenter SHALL contain no DOM access and no browser-API calls, residing entirely in `src/core/`.
6. THE Segmenter SHALL preserve word order: the concatenation of all card texts SHALL equal the original transcript text when words are joined in sequence.

---

### Requirement 6: Card Segmentation Property-Based Tests

**User Story:** As a developer, I want property-based tests for the Segmenter, so that invariants hold for any valid transcript, not just hand-crafted examples.

#### Acceptance Criteria

1. THE Segmenter_PropertyTests SHALL use fast-check to generate transcripts of arbitrary length (0 to 500 words) with monotonically increasing word timestamps.
2. FOR ALL generated transcripts, THE Segmenter_PropertyTests SHALL assert that every word from the input transcript appears exactly once across all output cards, in the original order (word-coverage invariant).
3. FOR ALL generated transcripts, THE Segmenter_PropertyTests SHALL assert that no output card contains more than 12 words (card-size invariant).
4. FOR ALL generated transcripts, THE Segmenter_PropertyTests SHALL assert that every output card has a positive display duration greater than 0 seconds (duration-positivity invariant).
5. FOR ALL generated transcripts, THE Segmenter_PropertyTests SHALL assert that the sum of all card durations is greater than or equal to the duration of the original transcript (total-duration invariant).
6. THE Segmenter_PropertyTests SHALL reside in `tests/` with the filename suffix `.prop.test.ts` and SHALL be executed by `npm test`.

---

### Requirement 7: Timeline Builder (Pure Core Logic)

**User Story:** As a developer, I want a timeline builder that interleaves video and card segments, so that the composed sequence has no overlaps and correct total duration.

#### Acceptance Criteria

1. THE TimelineBuilder SHALL accept an array of `Card` objects and the total video duration in seconds, and return a `Timeline`.
2. THE TimelineBuilder SHALL produce a `Timeline` in which each `CardSegment`'s time range corresponds exactly to the card's computed start time and display duration.
3. THE TimelineBuilder SHALL fill the time between card segments with `VideoSegment` objects that cover the original video frames for those intervals.
4. THE TimelineBuilder SHALL ensure all segments in the returned `Timeline` are sorted in ascending order by start time.
5. THE TimelineBuilder SHALL ensure no two segments in the returned `Timeline` have overlapping time ranges.
6. THE TimelineBuilder SHALL contain no DOM access and no browser-API calls, residing entirely in `src/core/`.

---

### Requirement 8: Timeline Builder Property-Based Tests

**User Story:** As a developer, I want property-based tests for the TimelineBuilder, so that timeline invariants hold for any valid card array.

#### Acceptance Criteria

1. THE Timeline_PropertyTests SHALL use fast-check to generate arrays of cards with non-overlapping, non-negative start times and positive durations, paired with a video duration that is at least as long as the last card's end time.
2. FOR ALL generated inputs, THE Timeline_PropertyTests SHALL assert that no two segments in the output `Timeline` have overlapping time ranges (non-overlap invariant).
3. FOR ALL generated inputs, THE Timeline_PropertyTests SHALL assert that segments in the output `Timeline` are sorted by ascending start time (order invariant).
4. FOR ALL generated inputs, THE Timeline_PropertyTests SHALL assert that the sum of all segment durations in the output `Timeline` equals the input video duration, within a tolerance of 0.001 seconds (total-duration invariant).
5. FOR ALL generated inputs, THE Timeline_PropertyTests SHALL assert that every word appearing in an input `Card` appears in exactly one `CardSegment` in the output `Timeline` (word-coverage invariant).
6. THE Timeline_PropertyTests SHALL reside in `tests/` with the filename suffix `.prop.test.ts` and SHALL be executed by `npm test`.

---

### Requirement 9: Intertitle Canvas Renderer

**User Story:** As a creator, I want intertitle cards rendered with an Art Deco style, so that the output looks authentically silent-era.

#### Acceptance Criteria

1. WHEN the IntertitleRenderer is called with a `Card` object and a canvas context, THE IntertitleRenderer SHALL render a black background filling the entire canvas.
2. THE IntertitleRenderer SHALL draw an Art_Deco_Frame: a double-rule gold border in colour `#b8913f` with decorative corner ornaments, inset 24 px from each canvas edge.
3. THE IntertitleRenderer SHALL render the card text centred horizontally and vertically within the Art_Deco_Frame using the Google Font "Cormorant Garamond" at a size that fits the text within the frame.
4. THE IntertitleRenderer SHALL render the card text in nitrate cream `#efe6d2`.
5. THE IntertitleRenderer SHALL load fonts from Google Fonts using the open-licensed versions of "Limelight", "Poiret One", and "Cormorant Garamond".
6. THE IntertitleRenderer SHALL contain no network calls to servers other than the Google Fonts CDN.
7. IF a card's text is empty, THEN THE IntertitleRenderer SHALL render only the Art_Deco_Frame with no text.

---

### Requirement 10: WebGL2 Film-Look Shader

**User Story:** As a creator, I want to apply an authentic silent-film look to my video frames, so that the output is visually distinctive and matches the 1920s aesthetic.

#### Acceptance Criteria

1. THE FilmShader SHALL be implemented as a single WebGL2 fragment shader applied to a full-screen canvas quad.
2. THE FilmShader SHALL accept a `FilmLook` preset object and use its fields as shader uniforms.
3. THE FilmShader SHALL implement sepia toning and black-and-white conversion controlled by the `FilmLook.colorMode` field (`"sepia"` or `"bw"`).
4. THE FilmShader SHALL add film grain whose intensity is controlled by `FilmLook.grainIntensity` (range 0.0–1.0).
5. THE FilmShader SHALL add vertical film-scratch lines whose density is controlled by `FilmLook.scratchDensity` (range 0.0–1.0).
6. THE FilmShader SHALL apply gate-weave horizontal displacement whose amplitude is controlled by `FilmLook.gateWeaveAmplitude` (range 0.0–1.0).
7. THE FilmShader SHALL apply frame flicker (luminance variation) whose strength is controlled by `FilmLook.flickerStrength` (range 0.0–1.0).
8. THE FilmShader SHALL apply a vignette (darkened corners) whose radius is controlled by `FilmLook.vignetteRadius` (range 0.0–1.0).
9. THE App SHALL ship at least 2 named `FilmLook` presets: `"Classic Sepia"` and `"Nitrate BW"`.
10. WHERE the user's browser does not support WebGL2, THE App SHALL display a fallback message stating that the film-look effect is unavailable and SHALL continue without the shader.

---

### Requirement 11: Live Preview Player

**User Story:** As a creator, I want to preview the composed timeline inside a theatre-themed UI, so that I can verify the result before exporting.

#### Acceptance Criteria

1. THE Preview_Screen SHALL display a Proscenium chrome: red curtains (`#6e1414`) framing the preview canvas, styled to evoke a 1920s theatre.
2. THE Preview_Screen SHALL provide playback controls (play, pause, seek) for the composed `Timeline`.
3. WHILE playback is active, THE Preview_Screen SHALL display the current segment: a `VideoSegment` shows the film-look-processed video frame; a `CardSegment` shows the IntertitleRenderer output for the corresponding `Card`.
4. WHEN the user edits a card's text in the Edit_Screen, THE Preview_Screen SHALL reflect the updated text without requiring a page reload.
5. THE Preview_Screen SHALL apply the FilmShader to all `VideoSegment` frames during playback.
6. WHILE `prefers-reduced-motion` is active, THE App SHALL disable FilmShader flicker, gate-weave, and all CSS animation effects.

---

### Requirement 12: Intertitle Card Editing

**User Story:** As a creator, I want to edit any intertitle card's text before export, so that the output faithfully represents what I actually said.

#### Acceptance Criteria

1. THE Edit_Screen SHALL display all `Card` objects from the segmented transcript as an editable list.
2. WHEN the user modifies a card's text in the Edit_Screen, THE Edit_Screen SHALL update the corresponding `Card` object in the application state immediately (no save button required).
3. THE Edit_Screen SHALL constrain each card's text to a maximum of 12 words; IF the user enters more than 12 words, THEN THE Edit_Screen SHALL display an inline validation message and SHALL NOT update the card state with the over-limit text.
4. THE Edit_Screen SHALL display the card's computed display duration in seconds alongside the editable text field, updating in real time as the word count changes.
5. THE Edit_Screen SHALL allow the user to reorder cards via drag-and-drop or up/down controls.
6. THE Edit_Screen SHALL allow the user to delete a card; WHEN a card is deleted, THE TimelineBuilder SHALL be re-invoked and the `Timeline` updated.

---

### Requirement 13: Accessibility and Design System

**User Story:** As a user, I want the app to be usable at the keyboard and to meet contrast standards, so that it is accessible regardless of ability or input device.

#### Acceptance Criteria

1. THE App SHALL meet WCAG_AA contrast requirements (≥ 4.5:1 for normal text, ≥ 3:1 for large text) for all interactive and informational UI elements.
2. THE App SHALL be fully operable via keyboard navigation; every interactive control SHALL have a visible focus ring.
3. WHILE `prefers-reduced-motion` is enabled, THE App SHALL remove all CSS animation, film flicker, and gate-weave motion effects from the UI chrome.
4. THE App SHALL use the design-system colour palette: near-black velvet `#0d0b0a`, nitrate cream `#efe6d2`, tarnished gold `#b8913f`, curtain crimson `#6e1414`, ghost silver `#c9c9c9`.
5. THE App SHALL load display text using "Limelight", heading text using "Poiret One", and body text using "Cormorant Garamond" from Google Fonts.
6. THE App SHALL include ARIA labels for all icon-only controls and all canvas elements that convey meaning.

---

### Requirement 14: Privacy and No-Backend Constraint

**User Story:** As a creator, I want complete confidence that my video and transcript never leave my device, so that I can process sensitive or personal content safely.

#### Acceptance Criteria

1. THE App SHALL perform all processing — file reading, audio decoding, transcription, rendering, and export — entirely within the browser, using no network requests except loading static application assets and fonts.
2. THE App SHALL include no analytics, tracking pixels, or telemetry of any kind.
3. THE App SHALL include no authentication, sign-in, or account creation flow.
4. IF the browser's Content Security Policy blocks the Google Fonts CDN, THEN THE App SHALL fall back to system serif fonts and SHALL continue to function without error.

---

### Requirement 15: Static Build and GitHub Pages Deployment

**User Story:** As a developer, I want the app to build to a static bundle deployable on GitHub Pages, so that there is no server infrastructure to maintain.

#### Acceptance Criteria

1. WHEN `npm run build` is executed, THE App SHALL produce a static bundle in the `dist/` directory containing only HTML, CSS, JavaScript, and static asset files.
2. THE App SHALL set the Vite `base` configuration option to the GitHub Pages repository path so that all asset URLs resolve correctly when served from a sub-path.
3. THE App SHALL include a `README.md` describing the product, how to run it locally, how Kiro was used in development, and the MIT license.
4. WHEN deployed to GitHub Pages, THE App SHALL load and function without a backend server.
