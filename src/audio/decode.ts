/**
 * decodeAudio — accepts a File and returns a Promise<Float32Array> of 16 kHz mono PCM.
 *
 * Steps:
 *   1. Read the File as an ArrayBuffer.
 *   2. Decode with AudioContext.decodeAudioData (browser-native).
 *   3. Down-mix to mono by averaging all channel buffers.
 *   4. Resample to 16 000 Hz via OfflineAudioContext.
 *
 * All work is asynchronous; the main thread is never blocked synchronously.
 * Any decoding failure is re-thrown as an AudioDecodeError.
 */

import { AudioDecodeError } from "@core/types.js";

const TARGET_SAMPLE_RATE = 16_000;

/**
 * Average all channels of a decoded AudioBuffer into a single Float32Array.
 * If the buffer is already mono, returns a copy of the single channel.
 */
export function downMixToMono(buffer: AudioBuffer): Float32Array {
  const { numberOfChannels, length } = buffer;

  if (numberOfChannels === 1) {
    // Single channel — return a copy so the original buffer can be GC'd.
    return buffer.getChannelData(0).slice();
  }

  const mono = new Float32Array(length);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const channelData = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] = (mono[i] ?? 0) + (channelData[i] ?? 0);
    }
  }
  const invChannels = 1 / numberOfChannels;
  for (let i = 0; i < length; i++) {
    mono[i] = (mono[i] ?? 0) * invChannels;
  }
  return mono;
}

/**
 * Resample a mono Float32Array from sourceSampleRate to TARGET_SAMPLE_RATE
 * using an OfflineAudioContext.
 */
async function resampleMono(
  samples: Float32Array,
  sourceSampleRate: number,
): Promise<Float32Array> {
  if (sourceSampleRate === TARGET_SAMPLE_RATE) {
    return samples;
  }

  const frameCount = Math.ceil(
    (samples.length / sourceSampleRate) * TARGET_SAMPLE_RATE,
  );

  const offlineCtx = new OfflineAudioContext(1, frameCount, TARGET_SAMPLE_RATE);

  // Create a buffer at the original sample rate and populate it.
  const srcBuffer = offlineCtx.createBuffer(1, samples.length, sourceSampleRate);
  srcBuffer.copyToChannel(samples, 0);

  const source = offlineCtx.createBufferSource();
  source.buffer = srcBuffer;
  source.connect(offlineCtx.destination);
  source.start(0);

  const rendered = await offlineCtx.startRendering();
  return rendered.getChannelData(0).slice();
}

/**
 * Decode a video/audio File and return 16 kHz mono PCM samples.
 *
 * @throws AudioDecodeError if the file cannot be decoded.
 */
export async function decodeAudio(file: File): Promise<Float32Array> {
  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await file.arrayBuffer();
  } catch (err) {
    throw new AudioDecodeError(
      `Failed to read file "${file.name}": ${String(err)}`,
      err,
    );
  }

  const audioCtx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await audioCtx.decodeAudioData(arrayBuffer);
  } catch (err) {
    throw new AudioDecodeError(
      `Failed to decode audio from "${file.name}". ` +
        "The file may be corrupt or in an unsupported format.",
      err,
    );
  } finally {
    // Close the AudioContext to free resources; don't await — it's a cleanup.
    void audioCtx.close();
  }

  const mono = downMixToMono(decoded);
  return resampleMono(mono, decoded.sampleRate);
}
