/**
 * Property-based tests for buildTimeline().
 * Uses fast-check with numRuns: 200 per property.
 *
 * fast-check fc.float requires 32-bit-float bounds: use Math.fround().
 */
import { describe, it } from "vitest";
import * as fc from "fast-check";
import { buildTimeline } from "@core/timeline.js";
import type { IntertitleCard, CardSegment } from "@core/types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const F = Math.fround;

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/**
 * Generates a sequence of non-overlapping IntertitleCards by building them
 * with a monotonically advancing cursor. This satisfies the invariants:
 * non-overlap, sort order, total duration.
 */
const nonOverlappingCardsArb: fc.Arbitrary<IntertitleCard[]> = fc
  .array(
    fc.record({
      wordCount: fc.integer({ min: 1, max: 12 }),
      // Gap between this card's end and the next card's start (>= 0)
      gapAfter: fc.float({ min: F(0.0), max: F(5.0), noNaN: true, noDefaultInfinity: true }),
    }),
    { minLength: 0, maxLength: 20 },
  )
  .map((items) => {
    const cards: IntertitleCard[] = [];
    let cursor = 0;
    let cardIdx = 0;
    for (const { wordCount, gapAfter } of items) {
      const startTime = cursor;
      const durationSeconds = Math.max(wordCount / 2.5, 1.5);
      const words = Array.from({ length: wordCount }, (_, i) => ({
        text: `w${String(i)}`,
        startTime: startTime + i * 0.01,
        endTime: startTime + i * 0.01 + 0.009,
      }));
      cards.push({
        id: `card-${String(cardIdx)}`,
        words,
        text: words.map((w) => w.text).join(" "),
        startTime,
        durationSeconds,
      });
      cursor = startTime + durationSeconds + gapAfter;
      cardIdx++;
    }
    return cards;
  });

/**
 * Cards + a video duration at least as large as the last card's endpoint.
 */
const inputArb: fc.Arbitrary<{ cards: IntertitleCard[]; duration: number }> =
  nonOverlappingCardsArb.chain((cards) => {
    const minEnd =
      cards.length === 0
        ? 1
        : Math.max(...cards.map((c) => c.startTime + c.durationSeconds));
    const minDuration = Math.max(minEnd, 0.1);
    const minF = F(minDuration);
    const maxF = F(minDuration + 30);
    return fc
      .float({ min: minF, max: maxF, noNaN: true, noDefaultInfinity: true })
      .map((duration) => ({ cards, duration }));
  });

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

describe("buildTimeline — property tests", () => {
  // Property 5: Non-Overlap Invariant
  it("Property 5: no two adjacent segments overlap (endTime[i] <= startTime[i+1])", () => {
    fc.assert(
      fc.property(inputArb, ({ cards, duration }) => {
        const segments = buildTimeline(cards, duration);
        for (let i = 0; i < segments.length - 1; i++) {
          const a = segments[i];
          const b = segments[i + 1];
          if (a === undefined || b === undefined) return false;
          if (a.endTime > b.startTime + 1e-9) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  // Property 6: Sort Order Invariant
  it("Property 6: all segments are sorted in strictly ascending startTime order", () => {
    fc.assert(
      fc.property(inputArb, ({ cards, duration }) => {
        const segments = buildTimeline(cards, duration);
        for (let i = 0; i < segments.length - 1; i++) {
          const a = segments[i];
          const b = segments[i + 1];
          if (a === undefined || b === undefined) return false;
          if (a.startTime >= b.startTime) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  // Property 7: Total Duration Invariant
  it("Property 7: sum of all segment durations equals videoDurationSeconds within ±0.001 s", () => {
    fc.assert(
      fc.property(inputArb, ({ cards, duration }) => {
        const segments = buildTimeline(cards, duration);
        const total = segments.reduce(
          (sum, s) => sum + (s.endTime - s.startTime),
          0,
        );
        return Math.abs(total - duration) < 0.001;
      }),
      { numRuns: 200 },
    );
  });

  // Property 8: Card Coverage
  it("Property 8: every input card appears as exactly one CardSegment in the output", () => {
    fc.assert(
      fc.property(inputArb, ({ cards, duration }) => {
        const segments = buildTimeline(cards, duration);
        const cardSegments = segments.filter(
          (s): s is CardSegment => s.kind === "card",
        );

        // Every input card has exactly one corresponding CardSegment
        for (const inputCard of cards) {
          const matches = cardSegments.filter((s) => s.card === inputCard);
          if (matches.length !== 1) return false;
        }

        // No CardSegment appears without a corresponding input card
        for (const cs of cardSegments) {
          if (!cards.includes(cs.card)) return false;
        }

        return true;
      }),
      { numRuns: 200 },
    );
  });

  // Edge: empty cards always yields exactly one VideoSegment
  it("empty card array always yields a single VideoSegment equal to full duration", () => {
    fc.assert(
      fc.property(
        fc.float({ min: F(0.1), max: F(3600), noNaN: true, noDefaultInfinity: true }),
        (duration) => {
          const segments = buildTimeline([], duration);
          if (segments.length !== 1) return false;
          const seg = segments[0];
          if (seg === undefined) return false;
          return (
            seg.kind === "video" &&
            seg.startTime === 0 &&
            Math.abs(seg.endTime - duration) < 1e-9
          );
        },
      ),
      { numRuns: 200 },
    );
  });
});
