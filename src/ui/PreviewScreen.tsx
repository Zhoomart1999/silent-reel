/**
 * PreviewScreen — Task 28
 *
 * Proscenium "picture-palace" preview. Layout:
 *   [ curtain-left ]  [ 9:16 canvas ]  [ curtain-right ]
 *
 * Animation loop:
 *   - VideoSegment  → FilmShaderPipeline.draw(videoEl, look, t)
 *   - CardSegment   → renderIntertitle(ctx2d, card, w, h)
 *
 * Controls: play/pause button, seek range, film-look <select>.
 *
 * Accessibility:
 *   - Canvas has aria-label describing current content.
 *   - Play/pause button has aria-label and aria-pressed.
 *   - Seek input has aria-label + aria-valuetext.
 *   - Film-look select has an associated <label>.
 *   - All motion (flicker, weave) is suppressed via FilmShaderPipeline
 *     when prefers-reduced-motion: reduce is active (handled inside the
 *     shader pipeline itself — no extra work needed here).
 *   - WebGL2 fallback message if FilmShaderPipeline.unsupported is true.
 *
 * Requirements: 10.10, 11.1–11.5, 13.1, 13.2, 13.3, 13.6
 */

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { FilmShaderPipeline } from "@render/filmShader.js";
import { renderIntertitle } from "@render/intertitleRenderer.js";
import { FILM_LOOK_PRESETS } from "@core/filmLookPresets.js";
import type {
  FilmLook,
  TimelineSegment,
} from "@core/types.js";
import type { AppAction } from "./appReducer.js";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface PreviewScreenProps {
  videoFile: File;
  timeline: TimelineSegment[];
  videoDurationSeconds: number;
  filmLook: FilmLook;
  dispatch: React.Dispatch<AppAction>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${m.toString()}:${s}`;
}

function findSegment(
  timeline: TimelineSegment[],
  t: number,
): TimelineSegment | null {
  for (const seg of timeline) {
    if (t >= seg.startTime && t < seg.endTime) return seg;
  }
  // Past the end — return last segment
  return timeline[timeline.length - 1] ?? null;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function PreviewScreen({
  videoFile,
  timeline,
  videoDurationSeconds,
  filmLook,
  dispatch,
}: PreviewScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const pipelineRef = useRef<FilmShaderPipeline | null>(null);
  const rafRef = useRef<number | null>(null);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const playStartWallRef = useRef<number>(0); // performance.now() when play began
  const playStartMediaRef = useRef<number>(0); // media time when play began

  // Track pipeline init so we know if WebGL2 is supported
  const [webglUnsupported, setWebglUnsupported] = useState(false);

  // Current card label for the canvas aria-label
  const [canvasLabel, setCanvasLabel] = useState("Video preview");

  // ── Wire video element to the File object ──────────────────────────────

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const url = URL.createObjectURL(videoFile);
    video.src = url;
    video.load();
    return () => { URL.revokeObjectURL(url); };
  }, [videoFile]);

  // ── Initialise WebGL pipeline once the canvas is in the DOM ───────────

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pipeline = new FilmShaderPipeline(canvas);
    pipelineRef.current = pipeline;
    setWebglUnsupported(pipeline.unsupported);
  }, []);

  // ── Animation loop ─────────────────────────────────────────────────────

  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const pipeline = pipelineRef.current;
    if (!canvas || !video) return;

    // Compute current media time from wall clock when playing
    const wallNow = performance.now();
    const mediaTime = isPlaying
      ? Math.min(
          playStartMediaRef.current +
            (wallNow - playStartWallRef.current) / 1000,
          videoDurationSeconds,
        )
      : currentTime;

    // Sync state once per frame (don't setState every frame — only when
    // it differs by > 0.1 s to avoid flooding React with re-renders).
    setCurrentTime((prev) => {
      if (Math.abs(prev - mediaTime) > 0.1) return mediaTime;
      return prev;
    });

    const seg = findSegment(timeline, mediaTime);

    if (seg === null) {
      rafRef.current = requestAnimationFrame(renderFrame);
      return;
    }

    if (seg.kind === "card") {
      // Draw intertitle on a 2D context
      const ctx = canvas.getContext("2d");
      if (ctx) {
        renderIntertitle(ctx, seg.card, canvas.width, canvas.height);
        setCanvasLabel(`Intertitle card: ${seg.card.text}`);
      }
    } else {
      // Draw video frame through film shader (or plain 2D fallback)
      if (pipeline && !pipeline.unsupported) {
        // Sync the hidden video element to mediaTime
        if (Math.abs(video.currentTime - mediaTime) > 0.25) {
          video.currentTime = mediaTime;
        }
        pipeline.draw(video, filmLook, mediaTime);
      } else {
        // WebGL2 fallback: draw video directly to 2D canvas
        const ctx = canvas.getContext("2d");
        if (ctx) {
          if (Math.abs(video.currentTime - mediaTime) > 0.25) {
            video.currentTime = mediaTime;
          }
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        }
      }
      setCanvasLabel("Video preview");
    }

    // Auto-stop at end
    if (isPlaying && mediaTime >= videoDurationSeconds) {
      setIsPlaying(false);
      playStartMediaRef.current = videoDurationSeconds;
      return;
    }

    rafRef.current = requestAnimationFrame(renderFrame);
  // filmLook and timeline are stable objects passed from parent;
  // isPlaying / currentTime cause the loop to restart via the effect below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, timeline, filmLook, videoDurationSeconds]);

  // Start/stop the rAF loop when isPlaying or renderFrame changes
  useEffect(() => {
    rafRef.current = requestAnimationFrame(renderFrame);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [renderFrame]);

  // ── Playback controls ──────────────────────────────────────────────────

  const handlePlayPause = () => {
    if (isPlaying) {
      // Pause: snapshot the current media time
      const wallNow = performance.now();
      const snapped = Math.min(
        playStartMediaRef.current +
          (wallNow - playStartWallRef.current) / 1000,
        videoDurationSeconds,
      );
      playStartMediaRef.current = snapped;
      setCurrentTime(snapped);
      setIsPlaying(false);
    } else {
      // Play (or restart from end)
      const startFrom =
        currentTime >= videoDurationSeconds ? 0 : currentTime;
      playStartMediaRef.current = startFrom;
      playStartWallRef.current = performance.now();
      setCurrentTime(startFrom);
      setIsPlaying(true);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const t = parseFloat(e.target.value);
    playStartMediaRef.current = t;
    playStartWallRef.current = performance.now();
    setCurrentTime(t);
  };

  const handleFilmLookChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const preset = FILM_LOOK_PRESETS[e.target.value];
    if (preset) dispatch({ type: "FILM_LOOK_CHANGED", filmLook: preset });
  };

  // ── Render ─────────────────────────────────────────────────────────────

  const presetNames = Object.keys(FILM_LOOK_PRESETS);
  const displayTime = formatTime(currentTime);
  const displayDuration = formatTime(videoDurationSeconds);

  return (
    <div className="preview-screen">
      {/* Back button */}
      <button
        type="button"
        className="preview-screen__back btn btn--ghost"
        aria-label="Back to edit cards"
        onClick={() => { dispatch({ type: "GO_BACK" }); }}
      >
        ← Edit cards</button>

      {/* Proscenium */}
      <div className="proscenium" aria-label="Theatre preview stage">
        {/* Left curtain */}
        <div className="proscenium__curtain proscenium__curtain--left" aria-hidden="true">
          <div className="proscenium__curtain-fold" />
          <div className="proscenium__curtain-fold" />
          <div className="proscenium__curtain-fold" />
        </div>

        {/* Stage — 9:16 canvas */}
        <div className="proscenium__stage">
          {/* Hidden video element used as texture source */}
          <video
            ref={videoRef}
            aria-hidden="true"
            style={{ display: "none" }}
            playsInline
            preload="auto"
            crossOrigin="anonymous"
          />

          <canvas
            ref={canvasRef}
            className="proscenium__canvas"
            width={1080}
            height={1920}
            aria-label={canvasLabel}
            role="img"
          />

          {/* WebGL2 unsupported notice */}
          {webglUnsupported && (
            <p className="proscenium__webgl-notice" role="note">
              Your browser does not support WebGL2. The film-look effect is
              unavailable, but playback continues.
            </p>
          )}
        </div>

        {/* Right curtain */}
        <div className="proscenium__curtain proscenium__curtain--right" aria-hidden="true">
          <div className="proscenium__curtain-fold" />
          <div className="proscenium__curtain-fold" />
          <div className="proscenium__curtain-fold" />
        </div>
      </div>

      {/* Controls */}
      <div className="preview-screen__controls" role="group" aria-label="Playback controls">
        {/* Play / Pause */}
        <button
          type="button"
          className="btn btn--gold preview-screen__play-btn"
          aria-label={isPlaying ? "Pause" : "Play"}
          aria-pressed={isPlaying}
          onClick={handlePlayPause}
        >
          <span aria-hidden="true">{isPlaying ? "⏸" : "▶"}</span>
        </button>

        {/* Time display */}
        <span
          className="preview-screen__time"
          aria-label={`Current time: ${displayTime} of ${displayDuration}`}
          aria-live="off"
        >
          <span aria-hidden="true">
            {displayTime} / {displayDuration}
          </span>
        </span>

        {/* Seek */}
        <input
          type="range"
          className="preview-screen__seek"
          min={0}
          max={videoDurationSeconds}
          step={0.1}
          value={currentTime}
          aria-label="Seek"
          aria-valuetext={`${displayTime} of ${displayDuration}`}
          onChange={handleSeek}
        />
      </div>

      {/* Film look selector */}
      <div className="preview-screen__look-selector">
        <label
          htmlFor="film-look-select"
          className="preview-screen__look-label"
        >
          Film look
        </label>
        <select
          id="film-look-select"
          className="preview-screen__look-select"
          value={filmLook.name}
          onChange={handleFilmLookChange}
        >
          {presetNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
