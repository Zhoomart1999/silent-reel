import { describe, it, expect } from "vitest";
import { buildTimeline } from "@core/timeline.js";
import type { IntertitleCard } from "@core/types.js";

function makeCard(id: string, startTime: number, wordCount = 5): IntertitleCard {
  const durationSeconds = Math.max(wordCount / 2.5, 1.5);
  const words = Array.from({ length: wordCount }, (_, i) => ({
    text: `w${String(i)}`,
    startTime: startTime + i * 0.1,
    endTime: startTime + i * 0.1 + 0.09,
  }));
  return {
    id,
    words,
    text: words.map((w) => w.text).join(" "),
    startTime,
    durationSeconds,
  };
}

function getSegment(
  segments: ReturnType<typeof buildTimeline>,
  index: number,
) {
  const seg = segments[index];
  if (seg === undefined) throw new Error(`No segment at index ${String(index)}`);
  return seg;
}

describe("buildTimeline — unit tests", () => {
  // 11.1
  it("empty card array returns a single VideoSegment spanning full duration", () => {
    const segments = buildTimeline([], 60);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toEqual({ kind: "video", startTime: 0, endTime: 60 });
  });

  // 11.2 — card at t=0
  it("single card at t=0 produces CardSegment then VideoSegment with no leading gap", () => {
    const card = makeCard("c1", 0, 5); // durationSeconds = 2.0
    const segments = buildTimeline([card], 10);
    expect(segments).toHaveLength(2);
    expect(getSegment(segments, 0)).toMatchObject({ kind: "card", startTime: 0, endTime: 2.0 });
    expect(getSegment(segments, 1)).toMatchObject({ kind: "video", startTime: 2.0, endTime: 10 });
  });

  // 11.3 — card at interior time
  it("card at interior time produces leading VideoSegment, CardSegment, trailing VideoSegment", () => {
    const card = makeCard("c1", 5, 5); // start=5, duration=2.0, end=7
    const segments = buildTimeline([card], 15);
    expect(segments).toHaveLength(3);
    expect(getSegment(segments, 0)).toMatchObject({ kind: "video", startTime: 0, endTime: 5 });
    expect(getSegment(segments, 1)).toMatchObject({ kind: "card", startTime: 5, endTime: 7 });
    expect(getSegment(segments, 2)).toMatchObject({ kind: "video", startTime: 7, endTime: 15 });
  });

  // 11.4 — overlapping cards: cursor prevents negative-length video gaps
  it("two overlapping cards: both appear as CardSegments and no VideoSegment has negative duration", () => {
    // card1: start=0, dur=4.8 (12 words), end=4.8
    // card2: start=3, dur=2.0, starts inside card1's range.
    // Design spec: each card's startTime is authoritative; cursor = max(cursor, cardEnd)
    // prevents negative-length video gaps but card segments may overlap.
    const card1 = makeCard("c1", 0, 12); // duration = 4.8
    const card2 = makeCard("c2", 3, 5);  // duration = 2.0

    const segments = buildTimeline([card1, card2], 20);

    // Both cards must appear as CardSegments
    const cardSegments = segments.filter((s) => s.kind === "card");
    expect(cardSegments).toHaveLength(2);

    // No VideoSegment should have a negative or zero duration
    const videoSegments = segments.filter((s) => s.kind === "video");
    for (const v of videoSegments) {
      expect(v.endTime - v.startTime).toBeGreaterThan(0);
    }

    // The last segment should reach videoDuration = 20
    const lastSeg = segments.at(-1);
    if (lastSeg === undefined) throw new Error("No segments produced");
    expect(lastSeg.endTime).toBe(20);
  });

  // extra: total duration sums correctly
  it("total segment durations equal videoDurationSeconds", () => {
    const card = makeCard("c1", 2, 8);
    const duration = 30;
    const segments = buildTimeline([card], duration);
    const total = segments.reduce((sum, s) => sum + (s.endTime - s.startTime), 0);
    expect(total).toBeCloseTo(duration, 5);
  });

  // extra: card extending beyond videoDuration is handled
  it("card whose endTime exceeds videoDuration — no trailing VideoSegment appended", () => {
    const card = makeCard("c1", 8, 12); // start=8, dur=4.8, end=12.8 > 10
    const segments = buildTimeline([card], 10);
    // No segment should start at or after 12.8
    const trailing = segments.filter((s) => s.startTime >= 12.8);
    expect(trailing).toHaveLength(0);
    // Last segment must not have endTime > videoDuration for video kind
    const lastVideo = segments.filter((s) => s.kind === "video").at(-1);
    // There may or may not be a trailing video; if none, that's fine
    if (lastVideo !== undefined) {
      expect(lastVideo.endTime).toBeLessThanOrEqual(10);
    }
  });
});
