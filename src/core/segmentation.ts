/**
 * segmentTranscript — pure function, no DOM, no I/O.
 *
 * Converts a flat array of Whisper words into IntertitleCard objects
 * using a greedy 12-word packing strategy.
 */
import type { IntertitleCard, TranscriptWord } from "./types.js";

/**
 * Build an IntertitleCard from a non-empty batch of words.
 * durationSeconds = max(wordCount / 2.5, 1.5)
 */
function makeCard(words: TranscriptWord[]): IntertitleCard {
  const wordCount = words.length;
  const durationSeconds = Math.max(wordCount / 2.5, 1.5);
  const firstWord = words[0];
  // firstWord is guaranteed non-undefined: callers only pass non-empty arrays
  const startTime = firstWord !== undefined ? firstWord.startTime : 0;

  return {
    id: crypto.randomUUID(),
    words,
    text: words.map((w) => w.text).join(" "),
    startTime,
    durationSeconds,
  };
}

/**
 * segmentTranscript
 *
 * Invariants:
 * - Pure function: no side effects, no DOM access.
 * - Output preserves word order: flatten(cards.map(c => c.words)) === words.
 * - Every card contains 1–12 words.
 * - Every card's durationSeconds === max(wordCount / 2.5, 1.5).
 * - Every card's startTime === card.words[0].startTime.
 * - Empty input returns [].
 */
export function segmentTranscript(words: TranscriptWord[]): IntertitleCard[] {
  if (words.length === 0) return [];

  const cards: IntertitleCard[] = [];
  let currentBatch: TranscriptWord[] = [];

  for (const word of words) {
    currentBatch.push(word);

    if (currentBatch.length === 12) {
      cards.push(makeCard(currentBatch));
      currentBatch = [];
    }
  }

  if (currentBatch.length > 0) {
    cards.push(makeCard(currentBatch));
  }

  return cards;
}
