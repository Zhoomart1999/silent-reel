/**
 * TranscribeScreen — Task 26
 *
 * Mounts the Whisper Web Worker, decodes audio from the accepted file,
 * transfers the Float32Array to the worker, and shows download/inference
 * progress until the transcript arrives.
 *
 * Accessibility:
 * - <progress> has an aria-label and aria-valuenow/max/valuetext.
 * - Status text uses role="status" (polite live region).
 * - Error uses role="alert" (assertive live region).
 * - Retry button has a clear accessible label.
 *
 * Requirements: 3.6, 4.2, 4.3, 4.4, 4.5, 4.7, 13.1, 13.2, 13.6
 */

import React, { useEffect, useRef, useState } from "react";
import { decodeAudio } from "@audio/decode.js";
import type {
  MainToWorkerMessage,
  WorkerToMainMessage,
} from "@core/types.js";
import type { AppAction } from "./appReducer.js";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface TranscribeScreenProps {
  videoFile: File;
  transcribeProgress: { loaded: number; total: number } | null;
  error: string | null;
  dispatch: React.Dispatch<AppAction>;
}

// ---------------------------------------------------------------------------
// Phase labels shown to the user
// ---------------------------------------------------------------------------

type Phase =
  | "decoding"      // AudioContext.decodeAudioData in progress
  | "downloading"   // Whisper model downloading
  | "inferring"     // Model loaded, running Whisper
  | "done"
  | "error";

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function TranscribeScreen({
  videoFile,
  transcribeProgress,
  error,
  dispatch,
}: TranscribeScreenProps) {
  const workerRef = useRef<Worker | null>(null);
  const [phase, setPhase] = useState<Phase>("decoding");
  const [backend, setBackend] = useState<"WebGPU" | "WASM" | null>(null);
  // Local decode error (before the worker is involved)
  const [decodeError, setDecodeError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    // Spawn the worker
    const worker = new Worker(
      new URL("../workers/transcribe.worker.ts", import.meta.url),
      { type: "module" },
    );
    workerRef.current = worker;

    // ----------------------------------------------------------------
    // Worker message handler
    // ----------------------------------------------------------------
    worker.addEventListener(
      "message",
      (evt: MessageEvent<WorkerToMainMessage>) => {
        if (cancelled) return;
        const msg = evt.data;

        switch (msg.type) {
          case "progress":
            setPhase("downloading");
            dispatch({
              type: "TRANSCRIBE_PROGRESS",
              loaded: msg.loaded,
              total: msg.total,
            });
            break;

          case "ready":
            // Model fully loaded — now send the audio for inference.
            // We stash the backend from the worker; the worker posts
            // "ready" after detectBackend() so we infer from the
            // absence of a "progress" payload. We detect it via the
            // load sequence: after "ready" we set phase to "inferring".
            setPhase("inferring");
            break;

          case "result":
            setPhase("done");
            dispatch({
              type: "TRANSCRIBE_COMPLETE",
              transcript: msg.transcript,
            });
            break;

          case "error": {
            setPhase("error");
            const errorText =
              msg.code === "MODEL_LOAD_FAILED"
                ? `Model failed to load: ${msg.message}`
                : msg.code === "WEBGPU_INIT_FAILED"
                ? `WebGPU initialisation failed: ${msg.message}`
                : `Transcription failed: ${msg.message}`;
            dispatch({ type: "TRANSCRIBE_ERROR", error: errorText });
            break;
          }

          default: {
            // Exhaustive guard
            const _never: never = msg;
            void _never;
          }
        }
      },
    );

    // ----------------------------------------------------------------
    // Start: decode audio → load model → transcribe
    // ----------------------------------------------------------------
    const run = async () => {
      // 1. Decode audio on the main thread (async, non-blocking)
      let pcm: Float32Array;
      try {
        pcm = await decodeAudio(videoFile);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error ? err.message : "Audio decoding failed.";
        setDecodeError(msg);
        setPhase("error");
        dispatch({ type: "TRANSCRIBE_ERROR", error: msg });
        return;
      }

      if (cancelled) return;

      // 2. Tell the worker to load the model
      const loadMsg: MainToWorkerMessage = { type: "load" };
      worker.postMessage(loadMsg);

      // 3. Wait for "ready" (handled above), then send audio.
      //    We attach a one-shot listener for "ready" here so we can
      //    transfer the buffer immediately after the model is warm.
      const sendAudio = (evt: MessageEvent<WorkerToMainMessage>) => {
        if (evt.data.type === "ready") {
          // Detect backend from the fact that the worker posted "ready"
          // — the worker also exposes currentBackend but we can't read
          // it directly; instead we infer from whether WebGPU was tried.
          // A lightweight heuristic: check navigator.gpu availability.
          if (typeof navigator !== "undefined" && "gpu" in navigator) {
            setBackend("WebGPU");
          } else {
            setBackend("WASM");
          }

          const transcribeMsg: MainToWorkerMessage = {
            type: "transcribe",
            audio: pcm,
          };
          // Transfer the buffer — zero-copy handoff to the worker.
          worker.postMessage(transcribeMsg, [pcm.buffer]);
          worker.removeEventListener("message", sendAudio);
        }
      };
      worker.addEventListener("message", sendAudio);
    };

    void run();

    return () => {
      cancelled = true;
      worker.terminate();
      workerRef.current = null;
    };
  // Run only once when the component mounts.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------------
  // prefers-reduced-motion — read once at render time.
  // The projector-beam animation class is suppressed when true so the
  // CSS keyframe never starts, satisfying the design-system requirement.
  // ------------------------------------------------------------------
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ------------------------------------------------------------------
  // Progress ratio (0–1) for the <progress> element
  // ------------------------------------------------------------------
  const progressRatio =
    transcribeProgress !== null && transcribeProgress.total > 0
      ? transcribeProgress.loaded / transcribeProgress.total
      : 0;

  const progressPct = Math.round(progressRatio * 100);

  // ------------------------------------------------------------------
  // Status copy
  // ------------------------------------------------------------------
  const activeError = decodeError ?? error;

  const statusText =
    phase === "decoding"
      ? "Decoding audio…"
      : phase === "downloading"
      ? `Downloading Whisper model… ${progressPct.toString()}%`
      : phase === "inferring"
      ? `Transcribing with ${backend ?? "…"}…`
      : phase === "done"
      ? "Transcription complete."
      : "An error occurred.";

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------

  return (
    <div className="transcribe-screen">
      <header className="transcribe-screen__header">
        <h2 className="transcribe-screen__title">Reading your film…</h2>
      </header>

      {activeError === null ? (
        <div className="transcribe-screen__body">
          {/* Projector-beam spinner.
              The --active class adds the CSS animation; we suppress it
              entirely when prefers-reduced-motion: reduce is set so the
              dots never move. The static dots remain visible as a
              non-animated progress indicator. */}
          <div
            className={[
              "projector-beam",
              phase === "inferring" && !prefersReducedMotion
                ? "projector-beam--active"
                : "",
            ]
              .filter(Boolean)
              .join(" ")}
            aria-hidden="true"
          >
            <span className="projector-beam__dot" />
            <span className="projector-beam__dot" />
            <span className="projector-beam__dot" />
          </div>

          {/* Backend badge — shown once model is warm */}
          {backend !== null && (
            <p className="transcribe-screen__backend">
              Processing with{" "}
              <strong>{backend === "WebGPU" ? "WebGPU" : "WASM"}</strong>
            </p>
          )}

          {/* Progress bar — only meaningful during download phase.
              value/max are the native <progress> attributes; the browser
              exposes them as aria-valuenow/min/max automatically.
              aria-valuetext provides a human-readable override
              ("42% downloaded") which is the only ARIA attr needed here. */}
          {phase === "downloading" && (
            <progress
              className="transcribe-screen__progress"
              value={progressRatio}
              max={1}
              aria-label="Model download progress"
              aria-valuetext={`${progressPct.toString()}% downloaded`}
            />
          )}

          {/* Polite live region for status updates */}
          <p
            className="transcribe-screen__status"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {statusText}
          </p>
        </div>
      ) : (
        /* ── Error state ──────────────────────────────────────────── */
        <div className="transcribe-screen__error-panel">
          <p
            className="transcribe-screen__error"
            role="alert"
            aria-live="assertive"
          >
            {activeError}
          </p>
          <button
            type="button"
            className="btn btn--gold"
            aria-label="Go back and choose a different video"
            onClick={() => { dispatch({ type: "GO_BACK" }); }}
          >
            ← Try again
          </button>
        </div>
      )}
    </div>
  );
}
