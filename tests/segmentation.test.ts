import { describe, it, expect } from "vitest";
import { segmentTranscript } from "@core/segmentation.js";
import type { TranscriptWord } from "@core/types.js";

/** Build a simple word at a given index (times are sequential, 1 s apart). */
function makeWord(text: string, index: number): TranscriptWord {
  return { text, startTime: index * 1.0, endTime: index * 1.0 + 0.5 };
}

function makeWords(count: number): TranscriptWord[] {
  return Array.from({ length: count }, (_, i) => makeWord(`word${String(i)}`, i));
}

function getCard(cards: ReturnType<typeof segmentTranscript>, index: number) {
  const card = cards[index];
  if (card === undefined) throw new Error(`No card at index ${String(index)}`);
  return card;
}

describe("segmentTranscript — unit tests", () => {
  // 8.1
  it("empty transcript returns []", () => {
    expect(segmentTranscript([])).toEqual([]);
  });

  // 8.2
  it("single-word transcript produces one card with correct text", () => {
    const words: TranscriptWord[] = [{ text: "Hello", startTime: 0, endTime: 0.5 }];
    const cards = segmentTranscript(words);
    expect(cards).toHaveLength(1);
    expect(getCard(cards, 0).text).toBe("Hello");
    expect(getCard(cards, 0).words).toEqual(words);
  });

  // 8.3 — boundary at 12 and 13 words
  it("exactly 12 words produce one card", () => {
    const cards = segmentTranscript(makeWords(12));
    expect(cards).toHaveLength(1);
    expect(getCard(cards, 0).words).toHaveLength(12);
  });

  it("13 words produce two cards", () => {
    const cards = segmentTranscript(makeWords(13));
    expect(cards).toHaveLength(2);
    expect(getCard(cards, 0).words).toHaveLength(12);
    expect(getCard(cards, 1).words).toHaveLength(1);
  });

  // 8.4 — duration formula
  it("1 word → durationSeconds = 1.5 s (minimum clamp)", () => {
    const cards = segmentTranscript(makeWords(1));
    expect(getCard(cards, 0).durationSeconds).toBeCloseTo(1.5);
  });

  it("5 words → durationSeconds = 2.0 s", () => {
    const cards = segmentTranscript(makeWords(5));
    expect(getCard(cards, 0).durationSeconds).toBeCloseTo(2.0);
  });

  it("12 words → durationSeconds = 4.8 s", () => {
    const cards = segmentTranscript(makeWords(12));
    expect(getCard(cards, 0).durationSeconds).toBeCloseTo(4.8);
  });

  // extra: startTime is first word's startTime
  it("card startTime equals first word startTime", () => {
    const words = makeWords(5);
    const cards = segmentTranscript(words);
    const firstWord = words[0];
    if (firstWord === undefined) throw new Error("No words generated");
    expect(getCard(cards, 0).startTime).toBe(firstWord.startTime);
  });

  // extra: words are stitched correctly across card boundary
  it("multi-card text concatenates all word texts", () => {
    const words = makeWords(13);
    const cards = segmentTranscript(words);
    const allText = cards.map((c) => c.text).join(" ");
    const expected = words.map((w) => w.text).join(" ");
    expect(allText).toBe(expected);
  });
});
