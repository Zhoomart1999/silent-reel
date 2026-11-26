/**
 * Compile-time type-correctness test for the worker message protocol.
 *
 * This file verifies that all MainToWorkerMessage and WorkerToMainMessage
 * variants are exhaustively handled via discriminated-union narrowing.
 * There are no runtime assertions — the TypeScript compiler catches gaps.
 *
 * Task 17.1 — Requirements 4.6, 4.7
 */

import { describe, it } from "vitest";
import type {
  MainToWorkerMessage,
  WorkerToMainMessage,
} from "@core/types.js";

// ---------------------------------------------------------------------------
// Exhaustive switch helpers — these must compile without error.
// If a new variant is added to either union without updating these switches,
// TypeScript will report an error on the `_exhaustive: never` assignment.
// ---------------------------------------------------------------------------

function handleMainToWorker(msg: MainToWorkerMessage): string {
  switch (msg.type) {
    case "load":
      return "load";
    case "transcribe":
      return `transcribe:${String(msg.audio.length)}`;
    default: {
      const _exhaustive: never = msg;
      return `unknown:${String(_exhaustive)}`;
    }
  }
}

function handleWorkerToMain(msg: WorkerToMainMessage): string {
  switch (msg.type) {
    case "progress":
      return `progress:${String(msg.loaded)}/${String(msg.total)}:${msg.label}`;
    case "ready":
      return "ready";
    case "result":
      return `result:${String(msg.transcript.length)}`;
    case "error":
      return `error:${msg.code}:${msg.message}`;
    default: {
      const _exhaustive: never = msg;
      return `unknown:${String(_exhaustive)}`;
    }
  }
}

// ---------------------------------------------------------------------------
// Runtime smoke tests (verify the type-narrowing helpers run correctly)
// ---------------------------------------------------------------------------

describe("Worker message protocol — exhaustive type coverage", () => {
  it("17.1 handles all MainToWorkerMessage variants", () => {
    const load: MainToWorkerMessage = { type: "load" };
    const transcribe: MainToWorkerMessage = {
      type: "transcribe",
      audio: new Float32Array([0.1, 0.2]),
    };

    // These calls must not throw and must return the expected strings.
    const r1 = handleMainToWorker(load);
    const r2 = handleMainToWorker(transcribe);

    if (r1 !== "load") throw new Error(`Expected "load", got "${r1}"`);
    if (r2 !== "transcribe:2") throw new Error(`Expected "transcribe:2", got "${r2}"`);
  });

  it("17.1 handles all WorkerToMainMessage variants", () => {
    const progress: WorkerToMainMessage = {
      type: "progress",
      loaded: 50,
      total: 100,
      label: "model",
    };
    const ready: WorkerToMainMessage = { type: "ready" };
    const result: WorkerToMainMessage = {
      type: "result",
      transcript: [{ text: "hello", startTime: 0, endTime: 0.5 }],
    };
    const error: WorkerToMainMessage = {
      type: "error",
      message: "oops",
      code: "INFERENCE_FAILED",
    };

    const r1 = handleWorkerToMain(progress);
    const r2 = handleWorkerToMain(ready);
    const r3 = handleWorkerToMain(result);
    const r4 = handleWorkerToMain(error);

    if (r1 !== "progress:50/100:model")
      throw new Error(`Unexpected: "${r1}"`);
    if (r2 !== "ready") throw new Error(`Unexpected: "${r2}"`);
    if (r3 !== "result:1") throw new Error(`Unexpected: "${r3}"`);
    if (r4 !== "error:INFERENCE_FAILED:oops")
      throw new Error(`Unexpected: "${r4}"`);
  });
});
