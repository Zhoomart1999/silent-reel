# Design Document: Silent Reel Core

## Overview

Silent Reel Core is the foundational browser application that transforms a creator's talking vertical video (9:16, up to ~90 seconds) into a silent-film-aesthetic short. The entire pipeline runs client-side: audio is decoded and resampled in-browser, speech is transcribed by a Whisper model running in a Web Worker, the transcript is segmented into Art Deco intertitle cards by pure TypeScript logic, and a WebGL2 fragment shader applies a silent-era film look to the video frames. The composed timeline is previewed inside a "Haunted Picture Palace" UI with inline card editing.

This document covers the architecture, shared types, algorithm design, component interfaces, shader design, state machine, property-based test strategy, and build configuration. No implementation code is produced here; this is the design specification that tasks.md will reference.

---

## Architecture

### Component Diagram

```mermaid
flowchart TD
    subgraph Browser Main Thread
        A[DropScreen\n React UI] -->|File object| B[AudioDecoder\n src/audio/decode.ts]
        B -->|Float32Array 16kHz| C[TranscribeScreen\n React UI]
        C -->|progress messages| C
        D[Segmenter\n src/core/segmentation.ts] -->|IntertitleCard\[\]| E[TimelineBuilder\n src/core/timeline.ts]
        E -->|TimelineSegment\[\]| F[EditCardsScreen\n React UI]
        F -->|edited cards| G[PreviewScreen\n React UI]
        G -->|VideoFrame| H[FilmShader\n src/render/filmShader.ts]
        G -->|IntertitleCard| I[IntertitleRenderer\n src/render/intertitleRenderer.ts]
        H -->|WebGL2 canvas| G
        I -->|2D canvas| G
    end

    subgraph Web Worker
        W[TranscribeWorker\n src/workers/transcribe.worker.ts]
    end

    C <-->|postMessage\n TranscribeWorkerMessage| W
    W -->|Transcript| D
```

### Data Flow Summary

1. **Drop → AudioDecoder**: The user supplies a `File` object via drag-and-drop or file input. `AudioDecoder` calls `AudioContext.decodeAudioData`, down-mixes to mono, and resamples to 16 kHz via `OfflineAudioContext`, yielding a `Float32Array`.
2. **Main thread → Worker**: The `Float32Array` is transferred (zero-copy via `Transferable`) to `TranscribeWorker` alongside a `transcribe` command message.
3. **Worker → Segmenter**: On inference completion the worker posts a `Transcript` (array of `TranscriptWord`) back to the main thread. `segmentTranscript()` converts it to `IntertitleCard[]`.
4. **Segmenter → TimelineBuilder**: `buildTimeline()` receives the card array and total video duration, interleaving `CardSegment` and `VideoSegment` objects into a sorted, non-overlapping `TimelineSegment[]`.
5. **Edit → Preview**: The `EditCardsScreen` lets the user mutate card text; each mutation re-runs `buildTimeline` and updates the React state atom.
6. **Preview**: `PreviewScreen` steps through the `Timeline` frame by frame. `VideoSegment` frames are piped through `FilmShader` (WebGL2 canvas); `CardSegment` frames are painted by `IntertitleRenderer` (2D canvas). Both canvases are composited onto the preview canvas.

### Screen Navigation State Machine

```
DropScreen
    ↓ (valid file accepted)
TranscribeScreen  ←→  (progress updates from worker)
    ↓ (transcript ready)
EditCardsScreen
    ↓ (user confirms cards)
PreviewScreen
    ↑ (back button at any step returns to EditCardsScreen)
```

---

## Components and Interfaces

### File and Module Map

```
src/
  core/
    types.ts            — all shared TypeScript types and interfaces
    segmentation.ts     — segmentTranscript() pure function
    timeline.ts         — buildTimeline() pure function
    filmLookPresets.ts  — named FilmLook preset constants
  workers/
    transcribe.worker.ts — Whisper inference, progress, error messages
  audio/
    decode.ts           — AudioDecoder: decodeAudioData → 16 kHz Float32Array
  render/
    intertitleRenderer.ts — renderIntertitle() canvas drawing
    filmShader.ts         — WebGL2 program setup and per-frame draw call
    filmShader.vert.glsl  — vertex shader source (inline string in filmShader.ts)
    filmShader.frag.glsl  — fragment shader source (inline string in filmShader.ts)
  ui/
    App.tsx             — root component, AppScreen state machine
    DropScreen.tsx
    TranscribeScreen.tsx
    EditCardsScreen.tsx
    PreviewScreen.tsx
  styles/
    tokens.css          — CSS custom properties for the design system
tests/
  segmentation.prop.test.ts
  timeline.prop.test.ts
  segmentation.test.ts
  timeline.test.ts
  audioDecoder.test.ts
  filmLook.test.ts
```

### Worker Communication Protocol

The main thread and `TranscribeWorker` communicate exclusively via `postMessage`. All messages carry a discriminated `type` field.

**Main → Worker messages:**

| `type`       | Payload                                           | Description                                      |
|--------------|---------------------------------------------------|--------------------------------------------------|
| `load`       | `{}`                                              | Trigger model download and cache                 |
| `transcribe` | `{ audio: Float32Array }` (Transferable)          | Begin inference on the given PCM samples         |

**Worker → Main messages:**

| `type`       | Payload                                                     | Description                                         |
|--------------|-------------------------------------------------------------|-----------------------------------------------------|
| `progress`   | `{ loaded: number; total: number; label: string }`          | Model download progress                             |
| `ready`      | `{}`                                                        | Model fully loaded and ready                        |
| `result`     | `{ transcript: TranscriptWord[] }`                          | Inference complete; words with timestamps           |
| `error`      | `{ message: string; code: TranscriptionErrorCode }`         | Inference or model-load failure                     |

---

## Data Models

All shared types live in `src/core/types.ts`.

### Core Types

```typescript
// A single word returned by Whisper with its time window
interface TranscriptWord {
  text: string;        // the word, e.g. "Hello"
  startTime: number;   // seconds from audio start, >= 0
  endTime: number;     // seconds from audio start, > startTime
}

// An intertitle card produced by segmentTranscript()
interface IntertitleCard {
  id: string;             // stable unique identifier (crypto.randomUUID or nanoid)
  words: TranscriptWord[];// the words this card carries; 1–12 items
  text: string;           // words joined by spaces; user-editable
  startTime: number;      // start time of the first word
  durationSeconds: number;// max(words.length / 2.5, 1.5)
}

// Discriminated union for a segment in the composed timeline
type TimelineSegment = VideoSegment | CardSegment;

interface VideoSegment {
  kind: "video";
  startTime: number;   // seconds
  endTime: number;     // seconds, > startTime
}

interface CardSegment {
  kind: "card";
  startTime: number;
  endTime: number;
  card: IntertitleCard;
}

// Parameters for the WebGL2 film-look shader
interface FilmLook {
  name: string;              // human-readable preset label
  colorMode: "sepia" | "bw"; // sepia toning vs. desaturated black-and-white
  grainIntensity: number;    // 0.0–1.0
  scratchDensity: number;    // 0.0–1.0
  gateWeaveAmplitude: number;// 0.0–1.0 horizontal displacement
  flickerStrength: number;   // 0.0–1.0 luminance variation
  vignetteRadius: number;    // 0.0–1.0 (0 = no vignette, 1 = strong)
}

// Application screen enum for the top-level state machine
type AppScreen = "drop" | "transcribe" | "edit" | "preview";

// Top-level application state shape
interface AppState {
  screen: AppScreen;
  videoFile: File | null;
  videoDurationSeconds: number;
  transcript: TranscriptWord[];
  cards: IntertitleCard[];
  timeline: TimelineSegment[];
  filmLook: FilmLook;
  transcribeProgress: { loaded: number; total: number } | null;
  error: string | null;
}

// Discriminated union for messages the main thread sends TO the worker
type MainToWorkerMessage =
  | { type: "load" }
  | { type: "transcribe"; audio: Float32Array };

// Discriminated union for messages the worker sends TO the main thread
type WorkerToMainMessage =
  | { type: "progress"; loaded: number; total: number; label: string }
  | { type: "ready" }
  | { type: "result"; transcript: TranscriptWord[] }
  | { type: "error"; message: string; code: TranscriptionErrorCode };

type TranscriptionErrorCode =
  | "MODEL_LOAD_FAILED"
  | "INFERENCE_FAILED"
  | "WEBGPU_INIT_FAILED";

// Typed error for the AudioDecoder pipeline
class AudioDecodeError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown
  ) {
    super(message);
    this.name = "AudioDecodeError";
  }
}
```

---

## Card Segmentation Algorithm (`src/core/segmentation.ts`)

### Signature

```
segmentTranscript(words: TranscriptWord[]): IntertitleCard[]
```

### Invariants

- Pure function: no DOM access, no I/O, no side effects.
- Output preserves word order: `flatten(cards.map(c => c.words))` === `words`.
- Every card contains 1–12 words.
- Every card's `durationSeconds` satisfies `max(words.length / 2.5, 1.5)`.
- Every card's `startTime` equals `card.words[0].startTime`.
- Empty input returns `[]`.

### Algorithm (pseudocode)

```
function segmentTranscript(words):
  if words is empty:
    return []

  cards = []
  currentBatch = []

  for each word in words:
    currentBatch.push(word)

    if currentBatch.length === 12:
      cards.push(makeCard(currentBatch))
      currentBatch = []

  if currentBatch.length > 0:
    cards.push(makeCard(currentBatch))

  return cards

function makeCard(words):
  wordCount = words.length
  duration = max(wordCount / 2.5, 1.5)
  return {
    id: generateId(),
    words: words,
    text: words.map(w => w.text).join(" "),
    startTime: words[0].startTime,
    durationSeconds: duration
  }
```

**Rationale for greedy 12-word packing:** Silent film intertitles are punchy. Twelve words at 2.5 words/second equals 4.8 seconds — the upper bound of comfortable reading time for a vertical-format card. The minimum 1.5 seconds prevents very short cards from flashing too briefly. The greedy strategy (fill to 12, then start a new card) is deterministic, easy to reason about, and directly maps to the testable invariants in Requirement 6.

---

## Timeline Builder (`src/core/timeline.ts`)

### Signature

```
buildTimeline(cards: IntertitleCard[], videoDurationSeconds: number): TimelineSegment[]
```

### Interleaving Strategy

The timeline interleaves `CardSegment` and `VideoSegment` objects by inserting each card at its natural `startTime` as derived from the transcript word timestamps. Video fills every gap.

**Pseudocode:**

```
function buildTimeline(cards, videoDuration):
  if cards is empty:
    return [{ kind: "video", startTime: 0, endTime: videoDuration }]

  segments = []
  cursor = 0.0

  for each card in cards (sorted by startTime):
    cardStart = card.startTime
    cardEnd   = cardStart + card.durationSeconds

    // Fill gap before this card with video
    if cursor < cardStart:
      segments.push({ kind: "video", startTime: cursor, endTime: cardStart })

    // Insert the card segment
    segments.push({ kind: "card", startTime: cardStart, endTime: cardEnd, card })
    cursor = cardEnd

  // Fill remaining video after last card
  if cursor < videoDuration:
    segments.push({ kind: "video", startTime: cursor, endTime: videoDuration })

  return segments
```

### Invariants

1. **Non-overlap**: For all adjacent segment pairs, `segments[i].endTime <= segments[i+1].startTime`.
2. **Sorted**: `segments[i].startTime < segments[i+1].startTime` for all `i`.
3. **Total duration**: `sum(segment.endTime - segment.startTime) === videoDuration` within ±0.001 s tolerance.
4. **Card coverage**: Every `IntertitleCard` in the input appears as exactly one `CardSegment` in the output.

**Edge cases:**
- Overlapping cards (card `endTime` > next card `startTime`): `buildTimeline` treats each card's `startTime` as authoritative and advances `cursor` to the max of `cursor` and `cardEnd`, preventing negative-length video gaps.
- Cards extending beyond `videoDuration`: the final video-fill segment is omitted if `cursor >= videoDuration`.

---

## Whisper Web Worker (`src/workers/transcribe.worker.ts`)

### Responsibilities

1. Receive a `load` message → download and cache the Whisper model.
2. Receive a `transcribe` message with a `Float32Array` → run inference → post back `result`.
3. Emit `progress` messages during model download.
4. Emit `error` messages on failure.

### Backend Selection

```
async function detectBackend():
  if navigator.gpu is defined:
    try:
      adapter = await navigator.gpu.requestAdapter()
      if adapter is not null:
        return "webgpu"
    catch:
      pass
  return "wasm"
```

The `@huggingface/transformers` pipeline is initialised with `device: backend`. For WebGPU, the library selects fp16 weights when the adapter reports `shader-f16` support; otherwise it falls back to fp32. For WASM, 8-bit quantised weights are used to reduce load time.

### Model Loading

```typescript
const pipeline = await pipeline(
  "automatic-speech-recognition",
  "onnx-community/whisper-base",
  {
    device: await detectBackend(),
    progress_callback: (progress) => {
      self.postMessage({
        type: "progress",
        loaded: progress.loaded,
        total: progress.total,
        label: progress.file ?? "model",
      });
    },
  }
);
self.postMessage({ type: "ready" });
```

### Transferable Float32Array

The main thread transfers (not copies) the `Float32Array` to the worker:

```typescript
worker.postMessage({ type: "transcribe", audio: float32Array }, [float32Array.buffer]);
```

Inside the worker, the array is received by reference — zero extra allocation.

### Word Timestamp Extraction

Whisper is invoked with `return_timestamps: "word"` to obtain word-level timing:

```typescript
const output = await pipeline(audio, {
  return_timestamps: "word",
  chunk_length_s: 30,
  stride_length_s: 5,
});
```

The output `chunks` array contains objects with `text` and `timestamp: [start, end]`. The worker maps these to `TranscriptWord[]`:

```typescript
const transcript: TranscriptWord[] = output.chunks
  .filter(c => c.timestamp[0] != null && c.timestamp[1] != null)
  .map(c => ({
    text: c.text.trim(),
    startTime: c.timestamp[0],
    endTime: c.timestamp[1],
  }));
self.postMessage({ type: "result", transcript });
```

---

## Intertitle Canvas Renderer (`src/render/intertitleRenderer.ts`)

### Signature

```
renderIntertitle(
  ctx: CanvasRenderingContext2D,
  card: IntertitleCard,
  width: number,
  height: number
): void
```

### Drawing Steps

**1. Background**
- `ctx.fillStyle = "#000000"`
- `ctx.fillRect(0, 0, width, height)`

**2. Art Deco Frame — outer border**
- Inset: 24 px from each edge.
- `ctx.strokeStyle = "#b8913f"` (tarnished gold)
- `ctx.lineWidth = 3`
- Draw outer rectangle at `(24, 24, width-48, height-48)`.

**3. Art Deco Frame — inner border**
- Second stroke at `(32, 32, width-64, height-64)`, `lineWidth = 1`.

**4. Corner ornaments**
- At each corner (top-left, top-right, bottom-left, bottom-right), draw a small diamond (rhombus) 10×10 px centred on the corner of the outer border. Fill `#b8913f`.
- Diamond path: move to top vertex, line to right, line to bottom, line to left, close.

**5. Font loading**
- Fonts are loaded once per page via `document.fonts.load("1em 'Cormorant Garamond'")` before the first render call. The renderer is called only after the promise resolves.
- Google Fonts `<link>` tags for `Limelight`, `Poiret One`, and `Cormorant Garamond` are injected in `index.html`.

**6. Text rendering**
- Font: `Cormorant Garamond`, size computed to fit within the inner border region.
- Initial size: `Math.min(width, height) * 0.07` (approx 75 px on 1080 px wide canvas).
- Wrap lines: split `card.text` into lines such that no line exceeds the inner frame width (`width - 80` px). Use `ctx.measureText` to test line width; break at word boundaries.
- Measure total text block height; centre vertically within inner frame.
- `ctx.fillStyle = "#efe6d2"` (nitrate cream)
- `ctx.textAlign = "center"`, `ctx.textBaseline = "middle"`
- Render each line.

**7. Empty card guard**
- If `card.text.trim() === ""`, skip steps 5–6 (render frame only).

---

## WebGL2 Film-Look Shader (`src/render/filmShader.ts`)

### Architecture

A `FilmShaderPipeline` class owns the WebGL2 context. It is constructed once per canvas and exposes a `draw(videoFrame: VideoFrame | HTMLVideoElement, look: FilmLook, timeSeconds: number)` method called on each preview animation frame.

### Vertex Shader

A minimal pass-through vertex shader draws a full-screen quad using two triangles (clip-space positions, no projection needed):

```glsl
// filmShader.vert (inline in filmShader.ts)
#version 300 es
in vec2 a_position;      // [-1, 1] clip space
in vec2 a_texCoord;      // [0, 1] UV
out vec2 v_texCoord;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_texCoord  = a_texCoord;
}
```

### Fragment Shader Uniform Layout

```glsl
// filmShader.frag (inline in filmShader.ts)
#version 300 es
precision highp float;

uniform sampler2D u_texture;      // the video frame
uniform vec2      u_resolution;   // canvas size in pixels
uniform float     u_time;         // seconds since playback started (drives animated grain)
uniform float     u_sepia;        // 0.0 (B&W) → 1.0 (full sepia)
uniform float     u_grain;        // 0.0–1.0 grain intensity
uniform float     u_scratches;    // 0.0–1.0 scratch line density
uniform float     u_gateWeave;    // 0.0–1.0 horizontal displacement amplitude
uniform float     u_flicker;      // 0.0–1.0 luminance variation per-frame
uniform float     u_vignette;     // 0.0–1.0 corner darkening radius

in  vec2 v_texCoord;
out vec4 fragColor;
```

### Effect Pipeline (in fragment shader execution order)

1. **Gate weave**: Offset the sample UV horizontally by `u_gateWeave * 0.005 * sin(u_time * 7.3 + v_texCoord.y * 50.0)`.
2. **Sample texture**: `vec4 color = texture(u_texture, weavedUV)`.
3. **Luminance**: `float lum = dot(color.rgb, vec3(0.299, 0.587, 0.114))`.
4. **Sepia / B&W blend**:
   - B&W: `vec3 bw = vec3(lum)`.
   - Sepia tint: `vec3 sepia = vec3(lum * 1.08, lum * 0.9, lum * 0.62)`.
   - Final: `mix(bw, sepia, u_sepia)`.
5. **Grain**: Add `u_grain * (rand(v_texCoord + u_time) - 0.5) * 0.15` to luminance. `rand` uses `fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5453)`.
6. **Scratches**: At `u_scratches`-controlled probability, darken a narrow vertical strip by 0.3. Use `rand(floor(v_texCoord.x * u_resolution.x * (1.0 - u_scratches + 0.01)) + u_time * 13.0)` to place scratches deterministically per frame.
7. **Flicker**: Multiply final luminance by `1.0 + u_flicker * (rand(vec2(u_time * 31.7, 0.0)) - 0.5) * 0.15`. Value is constant across all fragments in a frame (uniform in practice, computed once per `draw` call and passed as a `u_flicker_value` uniform).
8. **Vignette**: `float dist = length((v_texCoord - 0.5) * 2.0)`. Multiply by `1.0 - u_vignette * smoothstep(0.3, 1.5, dist)`.
9. **Output**: `fragColor = vec4(result, 1.0)`.

### Named Presets (`src/core/filmLookPresets.ts`)

```
FILM_LOOK_PRESETS["Classic Sepia"] = {
  name: "Classic Sepia",
  colorMode: "sepia",
  grainIntensity: 0.65,
  scratchDensity: 0.4,
  gateWeaveAmplitude: 0.3,
  flickerStrength: 0.4,
  vignetteRadius: 0.7,
}

FILM_LOOK_PRESETS["Nitrate BW"] = {
  name: "Nitrate BW",
  colorMode: "bw",
  grainIntensity: 0.5,
  scratchDensity: 0.15,
  gateWeaveAmplitude: 0.15,
  flickerStrength: 0.25,
  vignetteRadius: 0.6,
}
```

### Per-Frame Draw Call

On each animation frame:
1. `gl.bindTexture` → upload the current `VideoFrame`/`HTMLVideoElement` via `texImage2D`.
2. Set all uniforms from the active `FilmLook` preset plus the current `u_time`.
3. For `prefers-reduced-motion`: before setting uniforms, override `flickerStrength = 0` and `gateWeaveAmplitude = 0`.
4. `gl.drawArrays(gl.TRIANGLES, 0, 6)`.

### WebGL2 Unavailability Fallback

The `FilmShaderPipeline` constructor calls `canvas.getContext("webgl2")`. If `null` is returned, it sets an `unsupported = true` flag. `PreviewScreen` checks this flag and displays: *"Your browser does not support WebGL2. The film-look effect is unavailable, but playback continues."*

---

## React UI Screens and State Machine

### AppScreen Enum and Top-Level State

```typescript
// In src/ui/App.tsx
type AppScreen = "drop" | "transcribe" | "edit" | "preview";
```

Top-level state is held in a single `useReducer` with the `AppState` shape defined in `types.ts`. The reducer handles actions:

| Action                | Description                                                      |
|-----------------------|------------------------------------------------------------------|
| `FILE_ACCEPTED`       | File + duration → transition to `transcribe`                     |
| `FILE_ERROR`          | Validation error → stay on `drop`, set `error`                   |
| `TRANSCRIBE_PROGRESS` | Update `transcribeProgress`                                      |
| `TRANSCRIBE_COMPLETE` | Transcript ready → run segmenter → transition to `edit`          |
| `TRANSCRIBE_ERROR`    | Worker error → show error on `transcribe` screen                 |
| `CARD_TEXT_CHANGED`   | Update card text → re-run `buildTimeline`                        |
| `CARD_DELETED`        | Remove card → re-run `buildTimeline`                             |
| `CARDS_REORDERED`     | Reorder cards → re-run `buildTimeline`                           |
| `FILM_LOOK_CHANGED`   | Switch preset                                                     |
| `GO_PREVIEW`          | Transition to `preview`                                          |
| `GO_BACK`             | Step back one screen                                             |

### DropScreen

- Renders a drag-and-drop zone and a `<input type="file" accept="video/mp4,video/webm,video/quicktime">`.
- On file selection: reads `file.type` for MIME validation; calls `VideoElement.duration` for the 90-second check.
- Displays file name and duration if valid; inline error if invalid.
- CSS class `drop-zone--active` applied during drag-over.

### TranscribeScreen

- Shows a `<progress>` element bound to `transcribeProgress.loaded / transcribeProgress.total`.
- Shows the backend in use ("Processing with WebGPU" / "Processing with WASM").
- Spinner animation during inference phase (after model load, before result).
- Error state: red inline message with retry button (dispatches `GO_BACK`).

### EditCardsScreen

- Renders an ordered list of card editors.
- Each card editor: `<textarea>` (or `<input>`) with the card text; word count badge; duration badge (updates on `input` event using the duration formula).
- 12-word cap: on each keystroke, count words in the new value; if > 12, show inline validation message, do not dispatch `CARD_TEXT_CHANGED`.
- Drag-and-drop reorder: uses HTML5 `draggable` or a lightweight helper (no heavy DnD library).
- Delete button on each card: dispatches `CARD_DELETED`.
- "Preview" button at the bottom → dispatches `GO_PREVIEW`.

### PreviewScreen

- Proscenium chrome: two CSS `div` panels styled as `#6e1414` curtains frame the central canvas.
- Central `<canvas>` is 9:16 aspect ratio, max height fills the viewport.
- Playback controls: play/pause (`<button>`), seek (`<input type="range">`).
- Animation loop: `requestAnimationFrame` steps through `TimelineSegment[]` by comparing `performance.now()` to segment time boundaries.
- Film look preset selector: `<select>` bound to `state.filmLook`, dispatching `FILM_LOOK_CHANGED`.

### Design Tokens (CSS Custom Properties in `src/styles/tokens.css`)

```css
:root {
  --color-velvet:    #0d0b0a;
  --color-cream:     #efe6d2;
  --color-gold:      #b8913f;
  --color-crimson:   #6e1414;
  --color-silver:    #c9c9c9;

  --font-display:  "Limelight", serif;
  --font-heading:  "Poiret One", serif;
  --font-body:     "Cormorant Garamond", serif;

  --spacing-base:  8px;
  --radius-card:   4px;
}
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The following properties apply to pure functions in `src/core/` (segmenter and timeline builder). PBT is appropriate here because these are pure functions over structured inputs where input variation (word count, timings, card count, duration) directly exercises edge cases. The testing library is **fast-check** with a minimum of 100 iterations per property.

### Property 1: Word Coverage Round-Trip

*For any* non-empty array of `TranscriptWord` objects with valid, non-negative timestamps, calling `segmentTranscript` and then flattening all card word arrays must produce a sequence equal to the original input words in the same order.

**Validates: Requirements 5.1, 5.6, 6.2**

### Property 2: Card Size Invariant

*For any* array of `TranscriptWord` objects (including the empty array), every `IntertitleCard` returned by `segmentTranscript` must contain at most 12 words.

**Validates: Requirements 5.2, 6.3**

### Property 3: Card Duration Formula

*For any* `IntertitleCard` produced by `segmentTranscript`, the card's `durationSeconds` must equal `Math.max(card.words.length / 2.5, 1.5)`, and must always be strictly greater than zero.

**Validates: Requirements 5.3, 6.4**

### Property 4: Segmenter Start Time Assignment

*For any* array of `TranscriptWord` objects with monotonically increasing timestamps, every `IntertitleCard` returned by `segmentTranscript` must have a `startTime` equal to the `startTime` of its first word.

**Validates: Requirements 5.4**

### Property 5: Timeline Non-Overlap Invariant

*For any* valid array of `IntertitleCard` objects and a positive `videoDurationSeconds` value at least as large as the last card's `startTime + durationSeconds`, no two adjacent segments in the `Timeline` returned by `buildTimeline` may have overlapping time ranges (i.e., `segments[i].endTime <= segments[i+1].startTime` for all `i`).

**Validates: Requirements 7.5, 8.2**

### Property 6: Timeline Sort Order Invariant

*For any* valid card array and video duration, all segments in the `Timeline` returned by `buildTimeline` must be sorted in strictly ascending order by `startTime`.

**Validates: Requirements 7.4, 8.3**

### Property 7: Timeline Total Duration Invariant

*For any* valid card array and video duration, the sum of all segment durations in the `Timeline` returned by `buildTimeline` must equal `videoDurationSeconds` within a tolerance of 0.001 seconds.

**Validates: Requirements 7.3, 8.4**

### Property 8: Timeline Card Coverage

*For any* valid card array and video duration, every `IntertitleCard` in the input must appear as exactly one `CardSegment` in the returned `Timeline`, and no `CardSegment` may appear without a corresponding input card.

**Validates: Requirements 7.2, 8.5**

### Property 9: FilmLook Uniform Range

*For any* `FilmLook` object where all numeric fields are in [0.0, 1.0], all numeric fields that are passed to the WebGL2 uniform-setter must remain in [0.0, 1.0] without clamping or mutation.

**Validates: Requirements 10.2, 10.4, 10.5, 10.6, 10.7, 10.8**

### Property 10: Audio Channel Down-Mix

*For any* multi-channel audio buffer (1–8 channels, arbitrary length), the mono down-mix produced by the `AudioDecoder` channel-averaging function must have each sample equal to the arithmetic mean of the corresponding samples across all input channels.

**Validates: Requirements 3.2**

---

## Error Handling

| Error Condition                      | Location                | Typed Error                | UI Response                                        |
|--------------------------------------|-------------------------|----------------------------|----------------------------------------------------|
| Unsupported MIME type                | DropScreen              | inline validation          | Inline message; stay on DropScreen                 |
| Duration > 90 s                      | DropScreen              | inline validation          | Inline message; stay on DropScreen                 |
| `decodeAudioData` failure            | `audio/decode.ts`       | `AudioDecodeError`         | TranscribeScreen error state; show message + retry |
| Worker model load failure            | `transcribe.worker.ts`  | `TranscriptionError`       | TranscribeScreen error state; show message + retry |
| Worker inference failure             | `transcribe.worker.ts`  | `TranscriptionError`       | TranscribeScreen error state; show message + retry |
| WebGL2 not supported                 | `render/filmShader.ts`  | `unsupported` flag         | PreviewScreen fallback message; playback continues |
| Google Fonts CDN blocked             | `index.html` / renderer | CSS fallback               | Fallback to system serif; function unimpaired       |
| `VideoEncoder`/`AudioEncoder` absent | `export/`               | capability check           | "Export requires a modern browser" message         |

All errors from async operations are caught at the nearest `try/catch` boundary and dispatched as `AppState.error` strings, surfaced in the relevant screen's error section. No unhandled promise rejections.

---

## Testing Strategy

### Dual Testing Approach

**Unit tests** (`tests/*.test.ts`): specific examples, edge cases, error paths.
**Property tests** (`tests/*.prop.test.ts`): universal invariants across generated inputs.

### fast-check Generators

**`TranscriptWord[]` generator:**
```
fc.array(
  fc.record({
    text: fc.stringMatching(/^[a-zA-Z']+$/),  // realistic word tokens
    startTime: fc.float({ min: 0, max: 300, noNaN: true }),
    endTime:   fc.float({ min: 0, max: 300, noNaN: true }),
  }),
  { minLength: 0, maxLength: 500 }
).map(words =>
  // Sort and ensure startTime < endTime per word, monotonically increasing
  words
    .sort((a, b) => a.startTime - b.startTime)
    .map((w, i, arr) => ({
      ...w,
      startTime: i === 0 ? 0 : arr[i-1].endTime + 0.01,
      endTime: (i === 0 ? 0 : arr[i-1].endTime + 0.01) + 0.1 + Math.abs(w.endTime - w.startTime),
    }))
)
```

**`IntertitleCard[]` generator (for timeline tests):**
```
fc.array(
  fc.record({
    words: fc.array(wordArbitrary, { minLength: 1, maxLength: 12 }),
    durationSeconds: fc.float({ min: 1.5, max: 10, noNaN: true }),
  }),
  { minLength: 0, maxLength: 50 }
).map(cards =>
  // Assign monotonically increasing, non-overlapping start times
  cards.reduce((acc, card, i) => {
    const prev = acc[i - 1];
    const startTime = prev ? prev.startTime + prev.durationSeconds + 0.1 : 0;
    return [...acc, { ...card, startTime, id: String(i), text: card.words.map(w => w.text).join(" ") }];
  }, [])
)
```

**Video duration generator:**
```
fc.float({ min: 0.1, max: 90, noNaN: true }).map(extraTime =>
  cards.length > 0
    ? cards[cards.length-1].startTime + cards[cards.length-1].durationSeconds + extraTime
    : extraTime
)
```

### Property Test Configuration

Each property test uses `fc.assert(fc.property(...), { numRuns: 100 })`. The `@fast-check/vitest` integration package is used so failures reproduce with the same seed in `--run` mode.

Tag format in comments: `Feature: silent-reel-core, Property N: <property text>`.

### Unit Test Coverage

| File                         | Coverage focus                                                                 |
|------------------------------|--------------------------------------------------------------------------------|
| `segmentation.test.ts`       | Empty transcript, single word, exactly 12 words, 13 words (new card), timing edge cases |
| `timeline.test.ts`           | Empty cards, single card, card at t=0, card at exact videoDuration, overlapping cards |
| `audioDecoder.test.ts`       | Mono passthrough, 2-channel average, `decodeAudioData` rejection               |
| `filmLook.test.ts`           | FILM_LOOK_PRESETS shape validation; both presets present and have valid ranges  |
| `intertitleRenderer.test.ts` | Empty card renders no text; non-empty card calls fillText; fillStyle = cream   |

---

## Build and Deployment

### `vite.config.ts` Settings

```
base:        "/silent-reel/"       // GitHub Pages sub-path
plugins:     [react()]
worker.format: "es"                // native ES module workers; avoids bundling issues
                                   // with @huggingface/transformers WASM loader
resolve.alias:
  "@core":   "./src/core"
  "@render": "./src/render"
  "@audio":  "./src/audio"
  "@ui":     "./src/ui"
test:
  environment: "jsdom"
  globals: true
  coverage:
    provider: "v8"
    thresholds: { lines: 80, branches: 75 }
```

### TypeScript `tsconfig.json` Key Settings

```json
{
  "compilerOptions": {
    "strict": true,
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true
  }
}
```

### ESLint Config (`eslint.config.ts`)

- Parser: `@typescript-eslint/parser`
- Extends: `plugin:@typescript-eslint/strict-type-checked`, `plugin:react-hooks/recommended`
- Rules: `@typescript-eslint/no-explicit-any: error`, `@typescript-eslint/no-floating-promises: error`

### Vitest Config

```
test:
  include: ["tests/**/*.test.ts", "tests/**/*.prop.test.ts"]
  environment: "jsdom"
  setupFiles: ["tests/setup.ts"]   // loads @testing-library/jest-dom matchers
  globals: true
```

Run for CI: `npx vitest --run` (single pass, no watch mode).

### Quality Gates

All four gates must pass before merge:

| Gate              | Command                  |
|-------------------|--------------------------|
| Lint              | `npm run lint`           |
| Type check        | `npm run typecheck`      |
| Tests             | `npm test`               |
| Production build  | `npm run build`          |

### GitHub Pages Deployment

A GitHub Actions workflow (`deploy.yml`) runs the four quality gates, then `npm run build`, and deploys the `dist/` directory to the `gh-pages` branch using `actions/deploy-pages`. The `base` path in `vite.config.ts` ensures all asset URLs resolve correctly when served from `https://<org>.github.io/silent-reel/`.
