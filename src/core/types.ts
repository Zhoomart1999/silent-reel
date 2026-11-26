/**
 * All shared TypeScript types for Silent Reel.
 * No DOM access, no I/O — pure data shapes only.
 */

// ---------------------------------------------------------------------------
// Transcript / speech recognition
// ---------------------------------------------------------------------------

/** A single word returned by Whisper with its time window. */
export interface TranscriptWord {
  text: string;
  /** Seconds from audio start, >= 0 */
  startTime: number;
  /** Seconds from audio start, > startTime */
  endTime: number;
}

// ---------------------------------------------------------------------------
// Intertitle cards
// ---------------------------------------------------------------------------

/** An intertitle card produced by segmentTranscript(). */
export interface IntertitleCard {
  /** Stable unique identifier */
  id: string;
  /** The words this card carries; 1–12 items */
  words: TranscriptWord[];
  /** words joined by spaces; user-editable */
  text: string;
  /** Start time of the first word (seconds) */
  startTime: number;
  /** max(words.length / 2.5, 1.5) */
  durationSeconds: number;
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

export interface VideoSegment {
  kind: "video";
  /** seconds */
  startTime: number;
  /** seconds, > startTime */
  endTime: number;
}

export interface CardSegment {
  kind: "card";
  startTime: number;
  endTime: number;
  card: IntertitleCard;
}

/** Discriminated union for a segment in the composed timeline. */
export type TimelineSegment = VideoSegment | CardSegment;

// ---------------------------------------------------------------------------
// Film look
// ---------------------------------------------------------------------------

/** Parameters for the WebGL2 film-look shader. */
export interface FilmLook {
  /** Human-readable preset label */
  name: string;
  colorMode: "sepia" | "bw";
  /** 0.0–1.0 */
  grainIntensity: number;
  /** 0.0–1.0 */
  scratchDensity: number;
  /** 0.0–1.0 horizontal displacement */
  gateWeaveAmplitude: number;
  /** 0.0–1.0 luminance variation */
  flickerStrength: number;
  /** 0.0–1.0 (0 = no vignette, 1 = strong) */
  vignetteRadius: number;
}

// ---------------------------------------------------------------------------
// App state machine
// ---------------------------------------------------------------------------

export type AppScreen = "drop" | "transcribe" | "edit" | "preview";

export interface AppState {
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

// ---------------------------------------------------------------------------
// Worker message protocol
// ---------------------------------------------------------------------------

/** Messages the main thread sends TO the worker. */
export type MainToWorkerMessage =
  | { type: "load" }
  | { type: "transcribe"; audio: Float32Array };

/** Messages the worker sends TO the main thread. */
export type WorkerToMainMessage =
  | { type: "progress"; loaded: number; total: number; label: string }
  | { type: "ready" }
  | { type: "result"; transcript: TranscriptWord[] }
  | { type: "error"; message: string; code: TranscriptionErrorCode };

export type TranscriptionErrorCode =
  | "MODEL_LOAD_FAILED"
  | "INFERENCE_FAILED"
  | "WEBGPU_INIT_FAILED";

// ---------------------------------------------------------------------------
// Typed errors
// ---------------------------------------------------------------------------

/** Typed error for the AudioDecoder pipeline. */
export class AudioDecodeError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "AudioDecodeError";
  }
}
