/**
 * Unit tests for src/audio/decode.ts
 *
 * These tests use jsdom + vitest. The AudioContext / OfflineAudioContext APIs
 * are not available in jsdom, so we mock them at the module level for the
 * tests that touch decodeAudio(), and test downMixToMono() directly (pure logic).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { downMixToMono, decodeAudio } from "@audio/decode.js";
import { AudioDecodeError } from "@core/types.js";

// ---------------------------------------------------------------------------
// Helpers to build fake AudioBuffers
// ---------------------------------------------------------------------------

function makeFakeAudioBuffer(
  channels: Float32Array[],
  sampleRate = 44100,
): AudioBuffer {
  const length = channels[0]?.length ?? 0;
  return {
    numberOfChannels: channels.length,
    length,
    sampleRate,
    duration: length / sampleRate,
    getChannelData: (ch: number) => {
      const data = channels[ch];
      if (data === undefined)
        throw new Error(`No channel ${String(ch)}`);
      return data;
    },
    copyFromChannel: vi.fn(),
    copyToChannel: vi.fn(),
  } as unknown as AudioBuffer;
}

// ---------------------------------------------------------------------------
// 15.1 — mono identity
// ---------------------------------------------------------------------------

describe("downMixToMono — unit tests", () => {
  it("15.1 single-channel buffer passes through unchanged (mono identity)", () => {
    const data = new Float32Array([0.1, 0.2, 0.3, -0.5, 1.0]);
    const buffer = makeFakeAudioBuffer([data]);
    const result = downMixToMono(buffer);

    expect(result).toHaveLength(data.length);
    for (let i = 0; i < data.length; i++) {
      expect(result[i]).toBeCloseTo(data[i] ?? 0, 6);
    }
  });

  // 15.2 — 2-channel buffer averaged per sample
  it("15.2 two-channel buffer is averaged correctly per sample", () => {
    const ch0 = new Float32Array([0.0, 0.4, 1.0, -1.0]);
    const ch1 = new Float32Array([1.0, 0.6, 0.0, 1.0]);
    const expected = new Float32Array([0.5, 0.5, 0.5, 0.0]);

    const buffer = makeFakeAudioBuffer([ch0, ch1]);
    const result = downMixToMono(buffer);

    expect(result).toHaveLength(expected.length);
    for (let i = 0; i < expected.length; i++) {
      expect(result[i]).toBeCloseTo(expected[i] ?? 0, 5);
    }
  });

  it("three-channel buffer averages all three channels per sample", () => {
    const ch0 = new Float32Array([0.3, 0.6]);
    const ch1 = new Float32Array([0.9, 0.0]);
    const ch2 = new Float32Array([0.0, 0.6]);
    // expected: [(0.3+0.9+0.0)/3, (0.6+0.0+0.6)/3] = [0.4, 0.4]

    const buffer = makeFakeAudioBuffer([ch0, ch1, ch2]);
    const result = downMixToMono(buffer);

    expect(result[0]).toBeCloseTo(0.4, 5);
    expect(result[1]).toBeCloseTo(0.4, 5);
  });
});

// ---------------------------------------------------------------------------
// 15.3 — decodeAudioData rejection surfaces as AudioDecodeError
// ---------------------------------------------------------------------------

describe("decodeAudio — error handling", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("15.3 decodeAudioData rejection surfaces as AudioDecodeError", async () => {
    // Mock AudioContext so decodeAudioData rejects.
    const mockClose = vi.fn().mockResolvedValue(undefined);
    const mockDecodeAudioData = vi
      .fn()
      .mockRejectedValue(new DOMException("EncodingError", "EncodingError"));

    vi.stubGlobal(
      "AudioContext",
      vi.fn().mockImplementation(() => ({
        decodeAudioData: mockDecodeAudioData,
        close: mockClose,
      })),
    );

    // Create a minimal fake File whose arrayBuffer() resolves.
    const fakeFile = {
      name: "test.mp4",
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
    } as unknown as File;

    await expect(decodeAudio(fakeFile)).rejects.toBeInstanceOf(AudioDecodeError);
  });

  it("file.arrayBuffer() rejection surfaces as AudioDecodeError", async () => {
    const fakeFile = {
      name: "broken.mp4",
      arrayBuffer: vi.fn().mockRejectedValue(new Error("disk read error")),
    } as unknown as File;

    await expect(decodeAudio(fakeFile)).rejects.toBeInstanceOf(AudioDecodeError);
  });
});
