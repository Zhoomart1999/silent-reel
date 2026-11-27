/**
 * transcribe.worker.ts — Whisper inference Web Worker
 *
 * Message protocol (see src/core/types.ts):
 *   Main → Worker : MainToWorkerMessage  ("load" | "transcribe")
 *   Worker → Main : WorkerToMainMessage  ("progress" | "ready" | "result" | "error")
 *
 * Backend priority: WebGPU → WASM (8-bit quantised).
 */

import type {
  MainToWorkerMessage,
  WorkerToMainMessage,
  TranscriptWord,
} from "@core/types.js";
import {
  interpolateWords,
  type SegmentTimestamp,
} from "@core/interpolateWords.js";

// ---------------------------------------------------------------------------
// Backend detection
// ---------------------------------------------------------------------------

type Backend = "webgpu" | "wasm";

async function detectBackend(): Promise<Backend> {
  if (typeof navigator !== "undefined" && "gpu" in navigator) {
    try {
      // navigator.gpu is WebGPU — defined in lib.dom but unknown to older TS
      const gpu = (navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } }).gpu;
      const adapter = await gpu.requestAdapter();
      if (adapter !== null) {
        return "webgpu";
      }
    } catch {
      // GPU adapter request failed — fall through to WASM
    }
  }
  return "wasm";
}

// ---------------------------------------------------------------------------
// Lazy pipeline reference
// ---------------------------------------------------------------------------

// We import the transformers pipeline lazily so the worker bundle tree-shakes
// correctly and the library is not loaded on the main thread.
type PipelineFunction = (
  task: string,
  model: string,
  options: Record<string, unknown>,
) => Promise<TranscribePipeline>;

type TranscribeOutput = {
  chunks?: Array<{ text: string; timestamp: [number | null, number | null] }>;
};

type TranscribePipeline = (
  audio: Float32Array,
  options: Record<string, unknown>,
) => Promise<TranscribeOutput>;

let createPipeline: PipelineFunction | null = null;

async function getPipelineFactory(): Promise<PipelineFunction> {
  if (createPipeline) return createPipeline;
  // Dynamic import keeps the main bundle lean.
  const mod = (await import("@huggingface/transformers")) as {
    pipeline: PipelineFunction;
  };
  createPipeline = mod.pipeline;
  return createPipeline;
}

// ---------------------------------------------------------------------------
// Worker state
// ---------------------------------------------------------------------------

let whisperPipeline: TranscribePipeline | null = null;
let currentBackend: Backend | null = null;

// ---------------------------------------------------------------------------
// Handler: "load"
// ---------------------------------------------------------------------------

async function handleLoad(): Promise<void> {
  try {
    const backend = await detectBackend();
    currentBackend = backend;

    const pipelineFactory = await getPipelineFactory();

    whisperPipeline = await pipelineFactory(
      "automatic-speech-recognition",
      // whisper-base_timestamped is exported with output_attentions=True,
      // which is required for word-level timestamps.
      "onnx-community/whisper-base_timestamped",
      {
        device: backend,
        // 8-bit quantisation on WASM to cut download size / memory
        ...(backend === "wasm" ? { dtype: "q8" } : {}),
        progress_callback: (progress: {
          loaded?: number;
          total?: number;
          file?: string;
          status?: string;
        }) => {
          const msg: WorkerToMainMessage = {
            type: "progress",
            loaded: progress.loaded ?? 0,
            total: progress.total ?? 0,
            label: progress.file ?? progress.status ?? "model",
          };
          self.postMessage(msg);
        },
      },
    );

    const readyMsg: WorkerToMainMessage = { type: "ready" };
    self.postMessage(readyMsg);
  } catch (err) {
    const errorMsg: WorkerToMainMessage = {
      type: "error",
      message: `Model load failed: ${String(err)}`,
      code: "MODEL_LOAD_FAILED",
    };
    self.postMessage(errorMsg);
  }
}

// ---------------------------------------------------------------------------
// Handler: "transcribe"
// ---------------------------------------------------------------------------

async function handleTranscribe(audio: Float32Array): Promise<void> {
  if (!whisperPipeline) {
    const errorMsg: WorkerToMainMessage = {
      type: "error",
      message: "Transcription requested before model was loaded.",
      code: "MODEL_LOAD_FAILED",
    };
    self.postMessage(errorMsg);
    return;
  }

  // --- Attempt 1: word-level timestamps ---
  try {
    const output = await whisperPipeline(audio, {
      return_timestamps: "word",
      chunk_length_s: 30,
      stride_length_s: 5,
    });

    const transcript: TranscriptWord[] = (output.chunks ?? [])
      .filter((c) => c.timestamp[0] !== null && c.timestamp[1] !== null)
      .map((c) => ({
        text: c.text.trim(),
        startTime: c.timestamp[0] as number,
        endTime: c.timestamp[1] as number,
      }));

    const resultMsg: WorkerToMainMessage = { type: "result", transcript };
    self.postMessage(resultMsg);
    return;
  } catch (wordErr) {
    // If word timestamps are unsupported (cross-attention not exported), fall
    // through to the segment-level fallback rather than surfacing an error.
    const msg = wordErr instanceof Error ? wordErr.message : String(wordErr);
    const isCrossAttentionError =
      msg.includes("cross attention") || msg.includes("output_attentions");
    if (!isCrossAttentionError) {
      // Unrelated error — report it immediately.
      const errorMsg: WorkerToMainMessage = {
        type: "error",
        message: `Inference failed: ${msg}`,
        code: "INFERENCE_FAILED",
      };
      self.postMessage(errorMsg);
      return;
    }
    console.warn(
      "[transcribe.worker] Word timestamps unavailable; retrying with segment timestamps.",
      msg,
    );
  }

  // --- Attempt 2: segment-level timestamps + linear interpolation ---
  try {
    const output = await whisperPipeline(audio, {
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
    });

    const segments: SegmentTimestamp[] = (output.chunks ?? [])
      .filter((c) => c.timestamp[0] !== null && c.timestamp[1] !== null)
      .map((c) => ({
        text: c.text,
        startTime: c.timestamp[0] as number,
        endTime: c.timestamp[1] as number,
      }));

    const transcript = interpolateWords(segments);

    const resultMsg: WorkerToMainMessage = { type: "result", transcript };
    self.postMessage(resultMsg);
  } catch (segErr) {
    const errorMsg: WorkerToMainMessage = {
      type: "error",
      message: `Inference failed: ${String(segErr)}`,
      code: "INFERENCE_FAILED",
    };
    self.postMessage(errorMsg);
  }
}

// ---------------------------------------------------------------------------
// Message router
// ---------------------------------------------------------------------------

self.addEventListener("message", (event: MessageEvent<MainToWorkerMessage>) => {
  const msg = event.data;
  switch (msg.type) {
    case "load":
      void handleLoad();
      break;
    case "transcribe":
      void handleTranscribe(msg.audio);
      break;
    default: {
      // Exhaustive check — TypeScript narrows `msg` to `never` here.
      const _exhaustive: never = msg;
      console.warn("Unknown worker message type:", _exhaustive);
    }
  }
});

// Export currentBackend so tests can inspect the detected backend if needed.
export { currentBackend };
