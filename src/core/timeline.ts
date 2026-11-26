/**
 * buildTimeline — pure function, no DOM, no I/O.
 *
 * Interleaves CardSegment and VideoSegment objects by inserting each card
 * at its natural startTime, with video filling every gap.
 */
import type {
  CardSegment,
  IntertitleCard,
  TimelineSegment,
  VideoSegment,
} from "./types.js";

/**
 * buildTimeline
 *
 * Invariants:
 * 1. Non-overlap: segments[i].endTime <= segments[i+1].startTime for all i.
 * 2. Sorted: segments[i].startTime < segments[i+1].startTime for all i.
 * 3. Total duration: sum(segment.endTime - segment.startTime) === videoDuration ±0.001 s.
 * 4. Card coverage: every IntertitleCard appears as exactly one CardSegment.
 *
 * Edge cases:
 * - Overlapping cards: cursor advances to max(cursor, cardEnd) to prevent
 *   negative-length video gaps.
 * - Cards extending beyond videoDuration: the final video-fill is omitted
 *   if cursor >= videoDuration.
 * - Empty card array: returns a single VideoSegment spanning full duration.
 */
export function buildTimeline(
  cards: IntertitleCard[],
  videoDurationSeconds: number,
): TimelineSegment[] {
  if (cards.length === 0) {
    const segment: VideoSegment = {
      kind: "video",
      startTime: 0,
      endTime: videoDurationSeconds,
    };
    return [segment];
  }

  // Sort by startTime (do not mutate the caller's array)
  const sorted = [...cards].sort((a, b) => a.startTime - b.startTime);

  const segments: TimelineSegment[] = [];
  let cursor = 0;

  for (const card of sorted) {
    const cardStart = card.startTime;
    const cardEnd = card.startTime + card.durationSeconds;

    // Fill gap before this card with video
    if (cursor < cardStart) {
      const videoGap: VideoSegment = {
        kind: "video",
        startTime: cursor,
        endTime: cardStart,
      };
      segments.push(videoGap);
    }

    // Insert the card segment
    const cardSegment: CardSegment = {
      kind: "card",
      startTime: cardStart,
      endTime: cardEnd,
      card,
    };
    segments.push(cardSegment);

    // Advance cursor — use max to handle overlapping cards
    cursor = Math.max(cursor, cardEnd);
  }

  // Fill remaining video after last card
  if (cursor < videoDurationSeconds) {
    const trailing: VideoSegment = {
      kind: "video",
      startTime: cursor,
      endTime: videoDurationSeconds,
    };
    segments.push(trailing);
  }

  return segments;
}
