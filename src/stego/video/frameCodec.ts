import { inspectEnvelope, MAX_CIPHERTEXT_BYTES } from "../../crypto";
import { validateImageDimensions } from "../image/formatPolicy";
import type { DetectionResult, EmbedOptions, StegoCodec } from "../types";

export type VideoContainerKind = "raw-frames" | "mp4" | "webm" | "avi" | "unknown";

export interface VideoContainerCheck {
  readonly container: VideoContainerKind;
  readonly isLosslessFrameCandidate: boolean;
  readonly requiresConsentOrRejection: boolean;
  readonly reason?: string;
}

export interface VideoFrameCarrier {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly frames: readonly Uint8ClampedArray[]; // Each frame is RGBA (width * height * 4 bytes)
}

export interface VideoEmbedOptions extends EmbedOptions {
  readonly seedBytes?: Uint8Array;
}

export const MAX_VIDEO_FRAMES = 1800; // e.g., 60s at 30fps
export const MAX_VIDEO_TOTAL_PIXELS = 45_000_000;

const VIDEO_PREAMBLE_MAGIC = new Uint8Array([0x56, 0x46, 0x4c, 0x53]); // "VFLS"
// 4B magic + 4B uint32 payloadLength + 12B seed = 20 bytes
const VIDEO_PREAMBLE_BYTES = 20;
const VIDEO_SEED_BYTES = 12;

export function sniffVideoContainer(bytes: Uint8Array, mimeType?: string): VideoContainerKind {
  // MP4 / MOV: 'ftyp' at bytes 4..7
  if (
    bytes.length >= 8 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return "mp4";
  }

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "webm";
  }

  // AVI: RIFF....AVI
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x41 &&
    bytes[9] === 0x56 &&
    bytes[10] === 0x49 &&
    bytes[11] === 0x20
  ) {
    return "avi";
  }

  const normalizedMime = (mimeType ?? "").toLowerCase();
  if (normalizedMime.includes("mp4") || normalizedMime.includes("quicktime")) return "mp4";
  if (normalizedMime.includes("webm")) return "webm";
  if (normalizedMime.includes("avi")) return "avi";

  return "unknown";
}

export function evaluateVideoContainer(
  bytes: Uint8Array,
  mimeType?: string,
  allowLossyConsent = false,
): VideoContainerCheck {
  const container = sniffVideoContainer(bytes, mimeType);
  if (container === "mp4" || container === "webm" || container === "avi") {
    return {
      container,
      isLosslessFrameCandidate: false,
      requiresConsentOrRejection: !allowLossyConsent,
      reason: `${container.toUpperCase()} typically applies lossy inter-frame/transform compression that alters pixel LSBs. Extract uncompressed raw RGBA frames or confirm explicit warning before proceeding.`,
    };
  }

  return {
    container: "unknown",
    isLosslessFrameCandidate: false,
    requiresConsentOrRejection: true,
    reason:
      "Compressed video file containers require raw uncompressed RGBA frames for deterministic LSB extraction.",
  };
}

export function validateVideoCarrier(carrier: VideoFrameCarrier): void {
  validateImageDimensions(carrier.width, carrier.height);

  if (!Number.isFinite(carrier.fps) || carrier.fps <= 0 || carrier.fps > 240) {
    throw new RangeError("Video fps must be a finite number between 1 and 240.");
  }

  if (!Array.isArray(carrier.frames) || carrier.frames.length === 0) {
    throw new RangeError("Video frame sequence must contain at least one frame.");
  }

  if (carrier.frames.length > MAX_VIDEO_FRAMES) {
    throw new RangeError(
      `Video frame count (${carrier.frames.length}) exceeds maximum allowed (${MAX_VIDEO_FRAMES}).`,
    );
  }

  const totalPixels = carrier.width * carrier.height * carrier.frames.length;
  if (totalPixels > MAX_VIDEO_TOTAL_PIXELS) {
    throw new RangeError(
      `Total video pixel count (${totalPixels}) exceeds maximum allowed (${MAX_VIDEO_TOTAL_PIXELS}).`,
    );
  }

  const expectedFrameBytes = carrier.width * carrier.height * 4;
  for (let i = 0; i < carrier.frames.length; i += 1) {
    const frame = carrier.frames[i];
    if (!frame || frame.length < expectedFrameBytes) {
      throw new RangeError(`Frame ${i} buffer is shorter than width * height * 4.`);
    }
  }
}

function createSeededRng(seedBytes: Uint8Array): () => number {
  let state = 0x517cc1b7;
  for (let i = 0; i < seedBytes.length; i += 1) {
    state = Math.imul(state ^ seedBytes[i]!, 0x27d4eb2f) >>> 0;
    state ^= state >>> 15;
  }
  if (state === 0) state = 0x31415926;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface FrameChannelRef {
  readonly frameIndex: number;
  readonly channelOffset: number;
}

function collectVideoRgbRefs(carrier: VideoFrameCarrier): FrameChannelRef[] {
  validateVideoCarrier(carrier);
  const refs: FrameChannelRef[] = [];
  const pixelCount = carrier.width * carrier.height;

  for (let f = 0; f < carrier.frames.length; f += 1) {
    for (let p = 0; p < pixelCount; p += 1) {
      const pxBase = p * 4;
      // Skip alpha channel (pxBase + 3)
      refs.push({ frameIndex: f, channelOffset: pxBase });
      refs.push({ frameIndex: f, channelOffset: pxBase + 1 });
      refs.push({ frameIndex: f, channelOffset: pxBase + 2 });
    }
  }

  return refs;
}

function permuteRefs(refs: readonly FrameChannelRef[], seedBytes: Uint8Array): FrameChannelRef[] {
  const shuffled = [...refs];
  const rng = createSeededRng(seedBytes);
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffled[i]!;
    shuffled[i] = shuffled[j]!;
    shuffled[j] = tmp;
  }
  return shuffled;
}

function bytesToBits(bytes: Uint8Array): number[] {
  const bits: number[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i]!;
    for (let bitPos = 7; bitPos >= 0; bitPos -= 1) {
      bits.push((b >>> bitPos) & 1);
    }
  }
  return bits;
}

function bitsToBytes(bits: readonly number[]): Uint8Array {
  const byteCount = Math.floor(bits.length / 8);
  const out = new Uint8Array(byteCount);
  for (let i = 0; i < byteCount; i += 1) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) {
      val = (val << 1) | (bits[i * 8 + b]! & 1);
    }
    out[i] = val;
  }
  return out;
}

function resolveSeed12(envelope: Uint8Array, explicitSeed?: Uint8Array): Uint8Array {
  const out = new Uint8Array(VIDEO_SEED_BYTES);
  const source =
    explicitSeed && explicitSeed.length > 0
      ? explicitSeed
      : envelope.length >= 38
        ? envelope.subarray(26, 38)
        : envelope;
  for (let i = 0; i < VIDEO_SEED_BYTES; i += 1) {
    out[i] = source[i % Math.max(1, source.length)] ?? 0;
  }
  return out;
}

export class VideoFrameLsbCodec implements StegoCodec<VideoFrameCarrier> {
  public readonly medium = "video" as const;

  public capacity(carrier: VideoFrameCarrier): number {
    validateVideoCarrier(carrier);
    const totalBits = carrier.width * carrier.height * carrier.frames.length * 3;
    const totalBytes = Math.floor(totalBits / 8);
    if (totalBytes <= VIDEO_PREAMBLE_BYTES) return 0;
    return Math.min(totalBytes - VIDEO_PREAMBLE_BYTES, MAX_CIPHERTEXT_BYTES);
  }

  public async embed(
    carrier: VideoFrameCarrier,
    envelope: Uint8Array,
    options?: VideoEmbedOptions,
  ): Promise<VideoFrameCarrier> {
    if (options?.signal?.aborted) {
      throw new DOMException("Operation cancelled", "AbortError");
    }

    const maxBytes = this.capacity(carrier);
    if (envelope.length === 0 || envelope.length > maxBytes) {
      throw new RangeError(
        `Envelope size (${envelope.length} bytes) exceeds video capacity (${maxBytes} bytes).`,
      );
    }

    options?.onProgress?.(20, "Preparing video frame LSB bit stream");

    const seed12 = resolveSeed12(envelope, options?.seedBytes);
    const preamble = new Uint8Array(VIDEO_PREAMBLE_BYTES);
    preamble.set(VIDEO_PREAMBLE_MAGIC, 0);
    new DataView(preamble.buffer).setUint32(4, envelope.length, false);
    preamble.set(seed12, 8);

    const preambleBits = bytesToBits(preamble);
    const payloadBits = bytesToBits(envelope);

    const allRefs = collectVideoRgbRefs(carrier);
    const outFrames = carrier.frames.map((frame) => new Uint8ClampedArray(frame));

    const reservedKeys = new Set<string>();
    for (let i = 0; i < preambleBits.length; i += 1) {
      const ref = allRefs[i]!;
      reservedKeys.add(`${ref.frameIndex}:${ref.channelOffset}`);
      const targetFrame = outFrames[ref.frameIndex]!;
      targetFrame[ref.channelOffset] = (targetFrame[ref.channelOffset]! & 0xfe) | preambleBits[i]!;
    }

    const availableRefs = allRefs.filter(
      (ref) => !reservedKeys.has(`${ref.frameIndex}:${ref.channelOffset}`),
    );
    const orderedPayloadRefs = permuteRefs(availableRefs, seed12);

    for (let i = 0; i < payloadBits.length; i += 1) {
      if (i % 16384 === 0 && options?.signal?.aborted) {
        throw new DOMException("Operation cancelled", "AbortError");
      }
      const ref = orderedPayloadRefs[i]!;
      const targetFrame = outFrames[ref.frameIndex]!;
      targetFrame[ref.channelOffset] = (targetFrame[ref.channelOffset]! & 0xfe) | payloadBits[i]!;
    }

    options?.onProgress?.(100, "Video frame LSB embedding complete");
    return {
      width: carrier.width,
      height: carrier.height,
      fps: carrier.fps,
      frames: outFrames,
    };
  }

  public async detect(carrier: VideoFrameCarrier): Promise<DetectionResult> {
    try {
      const extracted = await this.extract(carrier);
      const header = await inspectEnvelope(extracted);
      return { detected: true, header };
    } catch (err) {
      return {
        detected: false,
        reason: err instanceof Error ? err.message : "No valid Whisper Pixels video payload found.",
      };
    }
  }

  public async extract(
    carrier: VideoFrameCarrier,
    options?: VideoEmbedOptions,
  ): Promise<Uint8Array> {
    if (options?.signal?.aborted) {
      throw new DOMException("Operation cancelled", "AbortError");
    }

    const maxBytes = this.capacity(carrier);
    if (maxBytes <= 0) {
      throw new Error("Video carrier has insufficient capacity for payload.");
    }

    const allRefs = collectVideoRgbRefs(carrier);
    const preambleBitCount = VIDEO_PREAMBLE_BYTES * 8;
    if (allRefs.length < preambleBitCount) {
      throw new Error("Video frame channel count too small for preamble.");
    }

    const preambleBits: number[] = [];
    const reservedKeys = new Set<string>();
    for (let i = 0; i < preambleBitCount; i += 1) {
      const ref = allRefs[i]!;
      reservedKeys.add(`${ref.frameIndex}:${ref.channelOffset}`);
      const frame = carrier.frames[ref.frameIndex]!;
      preambleBits.push(frame[ref.channelOffset]! & 1);
    }

    const preambleBytes = bitsToBytes(preambleBits);
    const hasMagic =
      preambleBytes[0] === VIDEO_PREAMBLE_MAGIC[0] &&
      preambleBytes[1] === VIDEO_PREAMBLE_MAGIC[1] &&
      preambleBytes[2] === VIDEO_PREAMBLE_MAGIC[2] &&
      preambleBytes[3] === VIDEO_PREAMBLE_MAGIC[3];

    if (!hasMagic) {
      throw new Error("No Whisper Pixels video LSB preamble found.");
    }

    const payloadLength = new DataView(
      preambleBytes.buffer,
      preambleBytes.byteOffset,
      preambleBytes.byteLength,
    ).getUint32(4, false);

    if (payloadLength === 0 || payloadLength > maxBytes) {
      throw new Error("Invalid payload length in video LSB preamble.");
    }

    const seed12 =
      options?.seedBytes && options.seedBytes.length > 0
        ? resolveSeed12(preambleBytes, options.seedBytes)
        : preambleBytes.slice(8, 20);

    const availableRefs = allRefs.filter(
      (ref) => !reservedKeys.has(`${ref.frameIndex}:${ref.channelOffset}`),
    );
    const payloadBitCount = payloadLength * 8;
    if (payloadBitCount > availableRefs.length) {
      throw new Error("Declared payload exceeds available video frame channels.");
    }

    const orderedPayloadRefs = permuteRefs(availableRefs, seed12);
    const bits: number[] = [];
    for (let i = 0; i < payloadBitCount; i += 1) {
      if (i % 16384 === 0 && options?.signal?.aborted) {
        throw new DOMException("Operation cancelled", "AbortError");
      }
      const ref = orderedPayloadRefs[i]!;
      const frame = carrier.frames[ref.frameIndex]!;
      bits.push(frame[ref.channelOffset]! & 1);
    }

    const envelope = bitsToBytes(bits);
    await inspectEnvelope(envelope);
    options?.onProgress?.(100, "Extracted payload envelope from video frames");
    return envelope;
  }
}
