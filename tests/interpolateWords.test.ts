import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  interpolateSegmentWords,
  interpolateWords,
  type SegmentTimestamp,
} from "@core/interpolateWords.js";
import type { TranscriptWord } from "@core/types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function seg(
  text: string,
  startTime: number,
  endTime: number,
): SegmentTimestamp {
  return { text, startTime, endTime };
}

function getWord(words: TranscriptWord[], index: number): TranscriptWord {
  const w = words[index];
  if (w === undefined) throw new Error(`No word at index ${String(index)}`);
  return w;
}

// ---------------------------------------------------------------------------
// Unit tests: interpolateSegmentWords
// ---------------------------------------------------------------------------

describe("interpolateSegmentWords — unit tests", () => {
  it("empty text returns []", () => {
    expect(interpolateSegmentWords(seg("", 0, 1))).toEqual([]);
  });

  it("whitespace-only text returns []", () => {
    expect(interpolateSegmentWords(seg("   ", 2, 5))).toEqual([]);
  });

  it("single word occupies the full segment duration", () => {
    const words = interpolateSegmentWords(seg("Hello", 1, 4));
    expect(words).toHaveLength(1);
    const w = getWord(words, 0);
    expect(w.text).toBe("Hello");
    expect(w.startTime).toBeCloseTo(1);
    expect(w.endTime).toBeCloseTo(4);
  });

  it("two words split the duration evenly", () => {
    const words = interpolateSegmentWords(seg("Hi there", 0, 4));
    expect(words).toHaveLength(2);
    expect(getWord(words, 0).startTime).toBeCloseTo(0);
    expect(getWord(words, 0).endTime).toBeCloseTo(2);
    expect(getWord(words, 1).startTime).toBeCloseTo(2);
    expect(getWord(words, 1).endTime).toBeCloseTo(4);
  });

  it("three words split duration into thirds", () => {
    const words = interpolateSegmentWords(seg("one two three", 0, 3));
    expect(words).toHaveLength(3);
    expect(getWord(words, 0).startTime).toBeCloseTo(0);
    expect(getWord(words, 0).endTime).toBeCloseTo(1);
    expect(getWord(words, 1).startTime).toBeCloseTo(1);
    expect(getWord(words, 1).endTime).toBeCloseTo(2);
    expect(getWord(words, 2).startTime).toBeCloseTo(2);
    expect(getWord(words, 2).endTime).toBeCloseTo(3);
  });

  it("strips extra internal whitespace but keeps all tokens", () => {
    const words = interpolateSegmentWords(seg("  a   b  ", 0, 2));
    expect(words).toHaveLength(2);
    expect(getWord(words, 0).text).toBe("a");
    expect(getWord(words, 1).text).toBe("b");
  });

  it("preserves word text exactly", () => {
    const words = interpolateSegmentWords(seg("Don't stop", 5, 10));
    expect(getWord(words, 0).text).toBe("Don't");
    expect(getWord(words, 1).text).toBe("stop");
  });
});

// ---------------------------------------------------------------------------
// Unit tests: interpolateWords (multi-segment)
// ---------------------------------------------------------------------------

describe("interpolateWords — unit tests", () => {
  it("empty segments array returns []", () => {
    expect(interpolateWords([])).toEqual([]);
  });

  it("single segment with two words is handled correctly", () => {
    const words = interpolateWords([seg("good morning", 0, 4)]);
    expect(words).toHaveLength(2);
    expect(getWord(words, 0).text).toBe("good");
    expect(getWord(words, 1).text).toBe("morning");
  });

  it("two consecutive segments produce words in order", () => {
    const words = interpolateWords([
      seg("hello world", 0, 2),
      seg("how are you", 3, 6),
    ]);
    expect(words).toHaveLength(5);
    expect(words.map((w) => w.text)).toEqual([
      "hello",
      "world",
      "how",
      "are",
      "you",
    ]);
  });

  it("last word of a segment ends at segment endTime", () => {
    const words = interpolateWords([seg("a b c", 0, 3)]);
    expect(words).toHaveLength(3);
    expect(getWord(words, 2).endTime).toBeCloseTo(3);
  });

  it("first word of a segment starts at segment startTime", () => {
    const words = interpolateWords([seg("x y", 7, 10)]);
    expect(getWord(words, 0).startTime).toBeCloseTo(7);
  });
});

// ---------------------------------------------------------------------------
// Property tests
// ---------------------------------------------------------------------------

/** Non-empty word string with no whitespace */
const wordArb = fc
  .stringMatching(/^[A-Za-z']+$/)
  .filter((s) => s.length > 0);

const segmentTextArb = fc
  .array(wordArb, { minLength: 1, maxLength: 10 })
  .map((ws) => ws.join(" "));

const segmentArb = fc
  .tuple(
    segmentTextArb,
    fc.float({ min: 0, max: Math.fround(1000), noNaN: true }),
    fc.float({ min: Math.fround(0.1), max: Math.fround(10), noNaN: true }), // duration > 0
  )
  .map(([text, start, dur]) => seg(text, start, start + dur));

const segmentsArb = fc.array(segmentArb, { minLength: 0, maxLength: 20 });

describe("interpolateWords — property tests", () => {
  it("word order matches input text order", () => {
    fc.assert(
      fc.property(segmentsArb, (segments) => {
        const words = interpolateWords(segments);
        const expectedTexts = segments.flatMap((s) =>
          s.text
            .split(/\s+/)
            .map((t) => t.trim())
            .filter((t) => t.length > 0),
        );
        expect(words.map((w) => w.text)).toEqual(expectedTexts);
      }),
    );
  });

  it("every word's startTime < endTime", () => {
    fc.assert(
      fc.property(segmentsArb, (segments) => {
        for (const w of interpolateWords(segments)) {
          expect(w.startTime).toBeLessThan(w.endTime);
        }
      }),
    );
  });

  it("times are monotonically non-decreasing across consecutive words within each segment", () => {
    fc.assert(
      fc.property(segmentsArb, (segments) => {
        for (const s of segments) {
          const words = interpolateSegmentWords(s);
          for (let i = 1; i < words.length; i++) {
            const prev = words[i - 1];
            const curr = words[i];
            if (prev !== undefined && curr !== undefined) {
              expect(curr.startTime).toBeGreaterThanOrEqual(prev.startTime);
            }
          }
        }
      }),
    );
  });

  it("each word's times stay within its segment's bounds", () => {
    fc.assert(
      fc.property(segmentsArb, (segments) => {
        for (const segment of segments) {
          for (const w of interpolateSegmentWords(segment)) {
            expect(w.startTime).toBeGreaterThanOrEqual(segment.startTime - 1e-9);
            expect(w.endTime).toBeLessThanOrEqual(segment.endTime + 1e-9);
          }
        }
      }),
    );
  });

  it("word count equals total non-empty tokens across all segments", () => {
    fc.assert(
      fc.property(segmentsArb, (segments) => {
        const expectedCount = segments.reduce((sum, s) => {
          return (
            sum +
            s.text
              .split(/\s+/)
              .map((t) => t.trim())
              .filter((t) => t.length > 0).length
          );
        }, 0);
        expect(interpolateWords(segments)).toHaveLength(expectedCount);
      }),
    );
  });
});
