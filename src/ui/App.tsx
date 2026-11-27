/**
 * App — Task 25
 *
 * Root component. Owns the single useReducer state machine and routes to
 * the correct screen based on state.screen.
 *
 * Requirements: 2.1, 4.6, 5.1, 7.1, 11.1, 12.2
 */

import React, { useReducer } from "react";
import { appReducer, INITIAL_STATE } from "./appReducer.js";
import DropScreen from "./DropScreen.js";
import TranscribeScreen from "./TranscribeScreen.js";
import EditCardsScreen from "./EditCardsScreen.js";
import PreviewScreen from "./PreviewScreen.js";

export default function App() {
  const [state, dispatch] = useReducer(appReducer, INITIAL_STATE);

  return (
    /*
      aria-live="polite" causes screen readers to announce newly mounted
      screen content (each screen's h1/h2 heading) when the route changes,
      giving keyboard-only and AT users a navigation landmark equivalent.
      aria-atomic="false" lets the reader announce only the changed subtree
      rather than re-reading the whole <main>.
    */
    <main className="app" aria-live="polite" aria-atomic="false">
      {state.screen === "drop" && (
        <DropScreen dispatch={dispatch} />
      )}

      {state.screen === "transcribe" && state.videoFile !== null && (
        <TranscribeScreen
          videoFile={state.videoFile}
          transcribeProgress={state.transcribeProgress}
          error={state.error}
          dispatch={dispatch}
        />
      )}

      {state.screen === "edit" && (
        <EditCardsScreen
          cards={state.cards}
          dispatch={dispatch}
        />
      )}

      {state.screen === "preview" && state.videoFile !== null && (
        <PreviewScreen
          videoFile={state.videoFile}
          timeline={state.timeline}
          videoDurationSeconds={state.videoDurationSeconds}
          filmLook={state.filmLook}
          dispatch={dispatch}
        />
      )}
    </main>
  );
}
