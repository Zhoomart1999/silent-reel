/**
 * interpolateWords — pure function, no DOM, no I/O.
 *
 * When Whisper returns segment-level timestamps (not word-level), this
 * function splits each segment's text into individual words and assigns each
 * word a time window via linear interpolation over the segment's duration.
 *
 * Invariants (also verified by property tests):
 * - Output word count equals the total number of non-empty tokens in all segments.
 * - Words appear in the same order as in the input.
 * - Every word's startTime >= its segment's startTime.
 * - Every word's endTime <= its segment's endTime.
 * - For each word: startTime < endTime.
 * - Consecutive words are non-overlapping: words[i].endTime <= words[i+1].startTime.
 */

import type { TranscriptWord } from "./types.js";

/** A single segment as returned by Whisper with return_timestamps: true. */
export interface SegmentTimestamp {
  text: string;
  /** Seconds from audio start */
  startTime: number;
  /** Seconds from audio start, > startTime */
  endTime: number;
}

/**
 * Splits `segment.text` on whitespace, then assigns each token a window of
 * equal width that fills `[segment.startTime, segment.endTime]`.
 *
 * If the segment has only one word the whole duration is assigned to it.
 * Tokens that are empty after trimming are discarded.
 *
 * @param segment - A segment with start/end times and raw text.
 * @returns An array of `TranscriptWord` values in input order.
 */
export function interpolateSegmentWords(
  segment: SegmentTimestamp,
): TranscriptWord[] {
  const tokens = segment.text
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  if (tokens.length === 0) return [];

  const duration = Math.max(segment.endTime - segment.startTime, 0);
  const sliceWidth = tokens.length > 1 ? duration / tokens.length : duration;

  return tokens.map((text, i) => ({
    text,
    startTime: segment.startTime + i * sliceWidth,
    endTime: segment.startTime + (i + 1) * sliceWidth,
  }));
}

/**
 * Maps an array of segments to a flat array of `TranscriptWord` values by
 * applying `interpolateSegmentWords` to each segment in order.
 *
 * @param segments - Whisper segment-level output.
 * @returns Flat, time-ordered array of words.
 */
export function interpolateWords(
  segments: SegmentTimestamp[],
): TranscriptWord[] {
  return segments.flatMap(interpolateSegmentWords);
}
