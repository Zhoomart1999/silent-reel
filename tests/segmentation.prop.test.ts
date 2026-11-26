/**
 * Property-based tests for segmentTranscript().
 * Uses fast-check with numRuns: 200 per property.
 */
import { describe, it } from "vitest";
import * as fc from "fast-check";
import { segmentTranscript } from "@core/segmentation.js";
import type { TranscriptWord } from "@core/types.js";

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

// fast-check fc.float requires 32-bit float bounds — use Math.fround() on literals.
const F = Math.fround;

/**
 * An array of TranscriptWords with monotonically increasing timestamps.
 * Each word starts at least 0.01 s after the previous word ends.
 */
const monotonicWordsArb: fc.Arbitrary<TranscriptWord[]> = fc
  .array(
    fc.record({
      text: fc.stringMatching(/^[a-z]{1,12}$/),
      duration: fc.float({ min: F(0.01), max: F(1.0), noNaN: true, noDefaultInfinity: true }),
      gap: fc.float({ min: F(0.01), max: F(0.5), noNaN: true, noDefaultInfinity: true }),
    }),
    { minLength: 0, maxLength: 60 },
  )
  .map((items) => {
    const words: TranscriptWord[] = [];
    let cursor = 0;
    for (const { text, duration, gap } of items) {
      const startTime = cursor;
      const endTime = cursor + duration;
      words.push({ text, startTime, endTime });
      cursor = endTime + gap;
    }
    return words;
  });

/** An arbitrary non-empty word array (at least 1 word). */
const nonEmptyWordsArb = monotonicWordsArb.filter((ws) => ws.length > 0);

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

describe("segmentTranscript — property tests", () => {
  // Property 1: Word Coverage Round-Trip
  it("Property 1: flattening all card words reproduces the original word array", () => {
    fc.assert(
      fc.property(monotonicWordsArb, (words) => {
        const cards = segmentTranscript(words);
        const flattened = cards.flatMap((c) => c.words);
        // Same length
        if (flattened.length !== words.length) return false;
        // Same order and identity
        return flattened.every((w, i) => w === words[i]);
      }),
      { numRuns: 200 },
    );
  });

  // Property 2: Card Size Invariant
  it("Property 2: every card contains at most 12 words", () => {
    fc.assert(
      fc.property(monotonicWordsArb, (words) => {
        const cards = segmentTranscript(words);
        return cards.every((c) => c.words.length >= 1 && c.words.length <= 12);
      }),
      { numRuns: 200 },
    );
  });

  // Property 3: Card Duration Formula
  it("Property 3: every card's durationSeconds equals max(wordCount/2.5, 1.5) and is > 0", () => {
    fc.assert(
      fc.property(nonEmptyWordsArb, (words) => {
        const cards = segmentTranscript(words);
        return cards.every((c) => {
          const expected = Math.max(c.words.length / 2.5, 1.5);
          const diff = Math.abs(c.durationSeconds - expected);
          return diff < 1e-10 && c.durationSeconds > 0;
        });
      }),
      { numRuns: 200 },
    );
  });

  // Property 4: Segmenter Start Time Assignment
  it("Property 4: every card's startTime equals its first word's startTime", () => {
    fc.assert(
      fc.property(nonEmptyWordsArb, (words) => {
        const cards = segmentTranscript(words);
        return cards.every((c) => {
          const firstWord = c.words[0];
          return firstWord !== undefined && c.startTime === firstWord.startTime;
        });
      }),
      { numRuns: 200 },
    );
  });

  // Bonus: empty input always returns []
  it("empty input always returns []", () => {
    fc.assert(
      fc.property(fc.constant([]), (words) => {
        return segmentTranscript(words).length === 0;
      }),
      { numRuns: 200 },
    );
  });
});
