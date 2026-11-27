/**
 * EditCardsScreen — Task 27
 *
 * Renders an ordered list of intertitle card editors. Each card has:
 *   - A <textarea> for the card text
 *   - A live word-count badge (capped at 12)
 *   - A live duration badge derived from the word-count formula
 *   - A drag handle for mouse reorder (HTML5 draggable)
 *   - Up/Down arrow key handlers on the <li> for keyboard reorder
 *   - A delete button
 *
 * On word-count > 12 an inline validation message blocks the dispatch.
 * Drag-and-drop reorder dispatches CARDS_REORDERED on drop.
 * Up/Down arrow keys on a focused card also dispatch CARDS_REORDERED.
 * "Preview →" button at the bottom dispatches GO_PREVIEW.
 *
 * Accessibility:
 * - <li> items have role="listitem" (implicit from <ol>) +
 *   aria-roledescription="sortable card" to tell screen-reader users
 *   they can reorder with Alt+Up / Alt+Down.
 * - Drag handle is tabIndex={-1} (mouse-only affordance); keyboard
 *   reorder is handled via arrow keys on the <li> itself.
 * - All icon-only buttons have explicit aria-label.
 * - Validation errors use aria-describedby + role="alert".
 * - Focus rings come from global CSS :focus-visible.
 * - No CSS animations in this component; prefers-reduced-motion n/a.
 *
 * Requirements: 12.1–12.6, 13.1, 13.2, 13.6
 */

import React, { useRef, useState } from "react";
import type { IntertitleCard } from "@core/types.js";
import type { AppAction } from "./appReducer.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function countWords(text: string): number {
  return text.trim() === "" ? 0 : text.trim().split(/\s+/).length;
}

function cardDuration(wordCount: number): number {
  return Math.max(wordCount / 2.5, 1.5);
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface EditCardsScreenProps {
  cards: IntertitleCard[];
  dispatch: React.Dispatch<AppAction>;
}

// ---------------------------------------------------------------------------
// CardEditor — one card row
// ---------------------------------------------------------------------------

interface CardEditorProps {
  card: IntertitleCard;
  index: number;
  total: number;
  isDragOver: boolean;
  onDragStart: (index: number) => void;
  onDragOver: (e: React.DragEvent<HTMLLIElement>, index: number) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent<HTMLLIElement>, index: number) => void;
  onDragEnd: () => void;
  /** Move this card one position earlier in the list (keyboard reorder). */
  onMoveUp: (index: number) => void;
  /** Move this card one position later in the list (keyboard reorder). */
  onMoveDown: (index: number) => void;
  dispatch: React.Dispatch<AppAction>;
}

function CardEditor({
  card,
  index,
  total,
  isDragOver,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onMoveUp,
  onMoveDown,
  dispatch,
}: CardEditorProps) {
  const [localText, setLocalText] = useState(card.text);
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const errorId = `card-error-${card.id}`;
  const textareaId = `card-text-${card.id}`;

  const wordCount = countWords(localText);
  const duration = cardDuration(wordCount);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const wc = countWords(val);
    setLocalText(val);

    if (wc > 12) {
      setValidationMsg(`${wc.toString()} words — maximum is 12`);
      // Keep local state so the user can keep editing, but do not dispatch.
      return;
    }

    setValidationMsg(null);
    dispatch({ type: "CARD_TEXT_CHANGED", id: card.id, text: val });
  };

  /**
   * Keyboard reorder: Alt+ArrowUp moves up, Alt+ArrowDown moves down.
   * We use Alt+Arrow to avoid conflicting with textarea cursor movement.
   * Absorbing the event only on the <li> itself (not inside the textarea)
   * prevents the textarea's own arrow-key behaviour from being stolen.
   */
  const handleKeyDown = (e: React.KeyboardEvent<HTMLLIElement>) => {
    // Only act when the key hits the <li> itself, not a child (textarea, btn).
    if (e.target !== e.currentTarget) return;
    if (!e.altKey) return;
    if (e.key === "ArrowUp" && index > 0) {
      e.preventDefault();
      onMoveUp(index);
    } else if (e.key === "ArrowDown" && index < total - 1) {
      e.preventDefault();
      onMoveDown(index);
    }
  };

  return (
    <li
      className={`card-editor${isDragOver ? " card-editor--drag-over" : ""}`}
      draggable
      tabIndex={0}
      aria-roledescription="sortable card"
      aria-label={`Card ${(index + 1).toString()} of ${total.toString()}. Alt+Up or Alt+Down to reorder.`}
      onDragStart={() => { onDragStart(index); }}
      onDragOver={(e) => { onDragOver(e, index); }}
      onDragLeave={onDragLeave}
      onDrop={(e) => { onDrop(e, index); }}
      onDragEnd={onDragEnd}
      onKeyDown={handleKeyDown}
    >
      {/*
        Drag handle — tabIndex={-1} makes it mouse-only.
        Keyboard users reorder via Alt+Up/Down on the focused <li>.
        aria-hidden keeps it out of the tab sequence and the a11y tree;
        the <li>'s own aria-label already tells keyboard users how to reorder.
      */}
      <span
        className="card-editor__drag-handle"
        aria-hidden="true"
        draggable={false}
      >
        ⠿
      </span>

      {/* Card number — decorative, the <li> aria-label already conveys position */}
      <span className="card-editor__index" aria-hidden="true">
        {index + 1}
      </span>

      {/* Text editor */}
      <div className="card-editor__text-area">
        <label htmlFor={textareaId} className="sr-only">
          Card {index + 1} text
        </label>
        <textarea
          id={textareaId}
          className={`card-editor__textarea${validationMsg !== null ? " card-editor__textarea--error" : ""}`}
          value={localText}
          rows={3}
          aria-describedby={validationMsg !== null ? errorId : undefined}
          aria-invalid={validationMsg !== null ? "true" : undefined}
          onChange={handleChange}
        />
        {validationMsg !== null && (
          <p
            id={errorId}
            className="card-editor__error"
            role="alert"
            aria-live="assertive"
          >
            {validationMsg}
          </p>
        )}
      </div>

      {/* Badges */}
      <div className="card-editor__badges">
        <span
          className={`badge${wordCount > 12 ? " badge--error" : ""}`}
          aria-label={`${wordCount.toString()} of 12 words used`}
        >
          <span aria-hidden="true">{wordCount}/12</span>
        </span>
        <span
          className="badge badge--duration"
          aria-label={`Duration: ${duration.toFixed(1)} seconds`}
        >
          <span aria-hidden="true">{duration.toFixed(1)}s</span>
        </span>
      </div>

      {/* Delete button */}
      <button
        type="button"
        className="card-editor__delete btn btn--ghost"
        aria-label={`Delete card ${(index + 1).toString()}`}
        onClick={() => { dispatch({ type: "CARD_DELETED", id: card.id }); }}
      >
        <span aria-hidden="true">✕</span>
      </button>
    </li>
  );
}

// ---------------------------------------------------------------------------
// EditCardsScreen
// ---------------------------------------------------------------------------

export default function EditCardsScreen({
  cards,
  dispatch,
}: EditCardsScreenProps) {
  const dragIndexRef = useRef<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // ── Drag-and-drop handlers ────────────────────────────────────────────────

  const handleDragStart = (index: number) => {
    dragIndexRef.current = index;
  };

  const handleDragOver = (
    e: React.DragEvent<HTMLLIElement>,
    index: number,
  ) => {
    e.preventDefault();
    setDragOverIndex(index);
  };

  const handleDragLeave = () => {
    setDragOverIndex(null);
  };

  const handleDrop = (
    e: React.DragEvent<HTMLLIElement>,
    dropIndex: number,
  ) => {
    e.preventDefault();
    const dragIndex = dragIndexRef.current;
    if (dragIndex === null || dragIndex === dropIndex) {
      setDragOverIndex(null);
      return;
    }
    const reordered = [...cards];
    const [moved] = reordered.splice(dragIndex, 1);
    if (moved !== undefined) {
      reordered.splice(dropIndex, 0, moved);
    }
    dispatch({ type: "CARDS_REORDERED", cards: reordered });
    dragIndexRef.current = null;
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    dragIndexRef.current = null;
    setDragOverIndex(null);
  };

  // ── Keyboard reorder helpers ──────────────────────────────────────────────

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    const reordered = [...cards];
    const [moved] = reordered.splice(index, 1);
    if (moved !== undefined) reordered.splice(index - 1, 0, moved);
    dispatch({ type: "CARDS_REORDERED", cards: reordered });
  };

  const handleMoveDown = (index: number) => {
    if (index >= cards.length - 1) return;
    const reordered = [...cards];
    const [moved] = reordered.splice(index, 1);
    if (moved !== undefined) reordered.splice(index + 1, 0, moved);
    dispatch({ type: "CARDS_REORDERED", cards: reordered });
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="edit-cards-screen">
      <header className="edit-cards-screen__header">
        <h2 className="edit-cards-screen__title">Your Intertitles</h2>
        <p className="edit-cards-screen__subtitle">
          Edit, reorder, or delete cards. Each card holds up to 12&nbsp;words.
          Use <kbd>Alt</kbd>+<kbd>↑</kbd> / <kbd>↓</kbd> to reorder with the
          keyboard.
        </p>
      </header>

      {cards.length === 0 ? (
        <p className="edit-cards-screen__empty">
          No cards to show — the transcript was empty or fully filtered.
        </p>
      ) : (
        <ol
          className="edit-cards-screen__list"
          aria-label="Intertitle cards"
          aria-live="polite"
          aria-relevant="additions removals"
        >
          {cards.map((card, i) => (
            <CardEditor
              key={card.id}
              card={card}
              index={i}
              total={cards.length}
              isDragOver={dragOverIndex === i}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onDragEnd={handleDragEnd}
              onMoveUp={handleMoveUp}
              onMoveDown={handleMoveDown}
              dispatch={dispatch}
            />
          ))}
        </ol>
      )}

      <footer className="edit-cards-screen__footer">
        <button
          type="button"
          className="btn btn--gold btn--large"
          onClick={() => { dispatch({ type: "GO_PREVIEW" }); }}
        >
          Preview film →
        </button>
      </footer>
    </div>
  );
}
