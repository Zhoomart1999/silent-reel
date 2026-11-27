/**
 * appReducer.ts — pure reducer + action types for the Silent Reel state machine.
 *
 * Separated from App.tsx so it can be imported by screen components without
 * creating a circular dependency.
 *
 * Task 25 — Requirements: 2.1, 4.6, 5.1, 7.1, 11.1, 12.2
 */

import type { AppState, FilmLook, IntertitleCard, TranscriptWord } from "@core/types.js";
import { FILM_LOOK_PRESETS } from "@core/filmLookPresets.js";
import { segmentTranscript } from "@core/segmentation.js";
import { buildTimeline } from "@core/timeline.js";

// ---------------------------------------------------------------------------
// Action types
// ---------------------------------------------------------------------------

export type AppAction =
  | { type: "FILE_ACCEPTED"; file: File; durationSeconds: number }
  | { type: "FILE_ERROR"; error: string }
  | { type: "TRANSCRIBE_PROGRESS"; loaded: number; total: number }
  | { type: "TRANSCRIBE_COMPLETE"; transcript: TranscriptWord[] }
  | { type: "TRANSCRIBE_ERROR"; error: string }
  | { type: "CARD_TEXT_CHANGED"; id: string; text: string }
  | { type: "CARD_DELETED"; id: string }
  | { type: "CARDS_REORDERED"; cards: IntertitleCard[] }
  | { type: "FILM_LOOK_CHANGED"; filmLook: FilmLook }
  | { type: "GO_PREVIEW" }
  | { type: "GO_BACK" };

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

const DEFAULT_FILM_LOOK: FilmLook =
  FILM_LOOK_PRESETS["Classic Sepia"] ??
  Object.values(FILM_LOOK_PRESETS)[0] ?? {
    name: "Classic Sepia",
    colorMode: "sepia",
    grainIntensity: 0.65,
    scratchDensity: 0.4,
    gateWeaveAmplitude: 0.3,
    flickerStrength: 0.4,
    vignetteRadius: 0.7,
  };

export const INITIAL_STATE: AppState = {
  screen: "drop",
  videoFile: null,
  videoDurationSeconds: 0,
  transcript: [],
  cards: [],
  timeline: [],
  filmLook: DEFAULT_FILM_LOOK,
  transcribeProgress: null,
  error: null,
};

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    // -----------------------------------------------------------------------
    case "FILE_ACCEPTED":
      return {
        ...state,
        screen: "transcribe",
        videoFile: action.file,
        videoDurationSeconds: action.durationSeconds,
        transcript: [],
        cards: [],
        timeline: [],
        transcribeProgress: null,
        error: null,
      };

    // -----------------------------------------------------------------------
    case "FILE_ERROR":
      return {
        ...state,
        // Stay on drop screen
        error: action.error,
      };

    // -----------------------------------------------------------------------
    case "TRANSCRIBE_PROGRESS":
      return {
        ...state,
        transcribeProgress: { loaded: action.loaded, total: action.total },
      };

    // -----------------------------------------------------------------------
    case "TRANSCRIBE_COMPLETE": {
      const cards = segmentTranscript(action.transcript);
      const timeline = buildTimeline(cards, state.videoDurationSeconds);
      return {
        ...state,
        screen: "edit",
        transcript: action.transcript,
        cards,
        timeline,
        transcribeProgress: null,
        error: null,
      };
    }

    // -----------------------------------------------------------------------
    case "TRANSCRIBE_ERROR":
      return {
        ...state,
        error: action.error,
      };

    // -----------------------------------------------------------------------
    case "CARD_TEXT_CHANGED": {
      const cards = state.cards.map((c) =>
        c.id === action.id ? { ...c, text: action.text } : c,
      );
      return {
        ...state,
        cards,
        timeline: buildTimeline(cards, state.videoDurationSeconds),
      };
    }

    // -----------------------------------------------------------------------
    case "CARD_DELETED": {
      const cards = state.cards.filter((c) => c.id !== action.id);
      return {
        ...state,
        cards,
        timeline: buildTimeline(cards, state.videoDurationSeconds),
      };
    }

    // -----------------------------------------------------------------------
    case "CARDS_REORDERED": {
      const cards = action.cards;
      return {
        ...state,
        cards,
        timeline: buildTimeline(cards, state.videoDurationSeconds),
      };
    }

    // -----------------------------------------------------------------------
    case "FILM_LOOK_CHANGED":
      return { ...state, filmLook: action.filmLook };

    // -----------------------------------------------------------------------
    case "GO_PREVIEW":
      return { ...state, screen: "preview", error: null };

    // -----------------------------------------------------------------------
    case "GO_BACK": {
      const prev: AppState["screen"] =
        state.screen === "preview"
          ? "edit"
          : state.screen === "edit"
          ? "transcribe"
          : "drop";
      return { ...state, screen: prev, error: null };
    }

    // -----------------------------------------------------------------------
    default: {
      // Exhaustive check — TypeScript narrows action to never here.
      const _never: never = action;
      void _never;
      return state;
    }
  }
}
