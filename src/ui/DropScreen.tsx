/**
 * DropScreen — Task 24
 *
 * Drag-and-drop / file-picker entry point.
 * Validates MIME type and 90-second duration limit before dispatching
 * FILE_ACCEPTED.  Applies drop-zone--active during drag-over.
 *
 * Accessibility notes:
 * - The drop zone is a <label htmlFor> wired to the real file input.
 *   This gives native keyboard activation (Enter/Space), correct implicit
 *   role, and visible :focus-visible ring from CSS — no role="button" on
 *   a <div> needed.
 * - aria-describedby wires any active error to the drop zone so the
 *   message is included in its accessible description.
 * - Decorative emoji and ornament glyphs are wrapped in aria-hidden spans.
 * - Dust-speck animations are CSS-only; the stylesheet suppresses them
 *   under prefers-reduced-motion: reduce.
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 13.1, 13.2, 13.6
 */

import React, { useCallback, useRef, useState } from "react";
import type { AppAction } from "./appReducer.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ACCEPTED_MIME_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

const MAX_DURATION_SECONDS = 90;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = (seconds % 60).toFixed(1).padStart(4, "0");
  return m > 0 ? `${m.toString()}m ${s}s` : `${s}s`;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface DropScreenProps {
  dispatch: React.Dispatch<AppAction>;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function DropScreen({ dispatch }: DropScreenProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hiddenVideoRef = useRef<HTMLVideoElement>(null);

  // ------------------------------------------------------------------
  // Core validation + dispatch
  // ------------------------------------------------------------------

  const processFile = useCallback(
    (file: File) => {
      setError(null);

      if (!ACCEPTED_MIME_TYPES.has(file.type)) {
        const msg =
          "Unsupported format. Please drop an MP4, WebM, or QuickTime video.";
        setError(msg);
        dispatch({ type: "FILE_ERROR", error: msg });
        return;
      }

      const video = hiddenVideoRef.current;
      if (!video) return;

      const objectUrl = URL.createObjectURL(file);

      const cleanup = () => {
        URL.revokeObjectURL(objectUrl);
        video.removeEventListener("loadedmetadata", onMeta);
        video.removeEventListener("error", onErr);
      };

      const onMeta = () => {
        cleanup();
        const dur = video.duration;
        if (!isFinite(dur) || dur > MAX_DURATION_SECONDS) {
          const msg = `Video must be 90 seconds or shorter (this clip is ${formatDuration(dur)}).`;
          setError(msg);
          dispatch({ type: "FILE_ERROR", error: msg });
          return;
        }
        dispatch({ type: "FILE_ACCEPTED", file, durationSeconds: dur });
      };

      const onErr = () => {
        cleanup();
        const msg = "Could not read video metadata. The file may be corrupt.";
        setError(msg);
        dispatch({ type: "FILE_ERROR", error: msg });
      };

      video.addEventListener("loadedmetadata", onMeta, { once: true });
      video.addEventListener("error", onErr, { once: true });
      video.src = objectUrl;
      video.load();
    },
    [dispatch],
  );

  // ------------------------------------------------------------------
  // Drag-and-drop handlers — typed for <label> (HTMLLabelElement)
  // ------------------------------------------------------------------

  const onDragOver = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const onDragLeave = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const onDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  };

  // ------------------------------------------------------------------
  // File-input handler
  // ------------------------------------------------------------------

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    // Reset so the same file can be re-selected after an error.
    e.target.value = "";
  };

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------

  return (
    <div className="drop-screen">
      {/* Hidden video element used only to probe duration metadata */}
      <video
        ref={hiddenVideoRef}
        aria-hidden="true"
        style={{ display: "none" }}
        preload="metadata"
      />

      {/* ── Page header ─────────────────────────────────────────────── */}
      <header className="drop-screen__header">
        {/*
          Ornamental stars are aria-hidden so screen readers announce
          "Silent Reel", not "black four pointed star SILENT REEL …".
        */}
        <h1 className="drop-screen__title">
          <span aria-hidden="true">✦ </span>
          Silent Reel
          <span aria-hidden="true"> ✦</span>
        </h1>
        <p className="drop-screen__subtitle">
          Transform your talking video into a silent&#8209;era masterpiece
        </p>
      </header>

      {/*
        ── Drop zone ────────────────────────────────────────────────────
        Implemented as a <label> whose htmlFor activates the hidden file
        input. The label is natively focusable and responds to Enter/Space,
        giving full keyboard access without ARIA role hacks.

        Focus ring: CSS provides outline on :focus-visible for the
        associated input (input:focus-visible + .drop-zone, or via the
        label itself — see styles/screens.css).

        aria-describedby: when an error is present, its id is linked here
        so the error text is included in the label's accessible description.
      */}
      <label
        htmlFor="drop-zone-input"
        className={`drop-zone${isDragOver ? " drop-zone--active" : ""}`}
        aria-label={
          isDragOver
            ? "Release to load your film"
            : "Browse for a video file — MP4, WebM or QuickTime up to 90 seconds"
        }
        aria-describedby={error !== null ? "drop-screen-error" : undefined}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {/* Film-reel emoji — decorative */}
        <span className="drop-zone__icon" aria-hidden="true">🎞</span>

        {/* Visual prompts — aria-hidden because the label's aria-label covers it */}
        <p className="drop-zone__primary" aria-hidden="true">
          {isDragOver ? "Release to load your film" : "Drop your video here"}
        </p>
        <p className="drop-zone__secondary" aria-hidden="true">
          MP4 · WebM · QuickTime &nbsp;·&nbsp; up to 90&nbsp;seconds
        </p>

        {/* Visible pill button — decorative only; label handles the click */}
        <span className="btn btn--gold" aria-hidden="true">
          Browse file
        </span>

        {/*
          Dust-speck decorations — CSS keyframe animations.
          The stylesheet rule:
            @media (prefers-reduced-motion: reduce) { .drop-zone__dust { animation: none; } }
          ensures these never move when the user has requested reduced motion.
        */}
        <span className="drop-zone__dust drop-zone__dust--1" aria-hidden="true" />
        <span className="drop-zone__dust drop-zone__dust--2" aria-hidden="true" />
        <span className="drop-zone__dust drop-zone__dust--3" aria-hidden="true" />
      </label>

      {/*
        Real file input — visually hidden via .drop-zone__input class
        (position: absolute; opacity: 0; width: 0; height: 0).
        The <label htmlFor> above activates it; it is NOT aria-hidden so
        that it remains part of the accessibility tree and receives focus
        from the label activation.
      */}
      <input
        id="drop-zone-input"
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        className="drop-zone__input"
        onChange={onFileChange}
      />

      {/* ── Inline error ──────────────────────────────────────────────
        role="alert" + aria-live="assertive" ensures the message is
        announced immediately when it appears.
        id="drop-screen-error" is referenced by the label's aria-describedby
        so the description is re-read on the next focus visit too.
      */}
      {error !== null && (
        <p
          id="drop-screen-error"
          className="drop-screen__error"
          role="alert"
          aria-live="assertive"
        >
          {error}
        </p>
      )}

      {/* ── Footer ───────────────────────────────────────────────────── */}
      <footer className="drop-screen__footer">
        {/* Lock emoji is decorative */}
        <span aria-hidden="true">🔒</span>{" "}
        Everything runs in your browser — your video never leaves your device.
      </footer>
    </div>
  );
}
