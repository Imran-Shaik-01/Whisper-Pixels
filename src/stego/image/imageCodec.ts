import { inspectEnvelope, MAX_CIPHERTEXT_BYTES } from "../../crypto";
import type { DetectionResult, EmbedOptions, StegoCodec } from "./../types";
import { validateImageDimensions } from "./formatPolicy";

export interface PixelCarrier {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray; // RGBA, 4 bytes per pixel
}

export interface ImageEmbedOptions extends EmbedOptions {
  readonly mode?: "interleaved" | "adaptive";
  readonly seedBytes?: Uint8Array;
}

const PREAMBLE_MAGIC = new Uint8Array([0x57, 0x4c, 0x53, 0x42]); // "WLSB"
// 4B magic + 4B uint32 payloadLength + 1B mode (0=interleaved, 1=adaptive) + 12B seed = 21 bytes
const PREAMBLE_BYTES = 21;
const SEED_BYTES = 12;

function createSeededRng(seedBytes: Uint8Array): () => number {
  let state = 0x9e3779b9;
  for (let i = 0; i < seedBytes.length; i += 1) {
    state = Math.imul(state ^ seedBytes[i]!, 0x85ebca6b) >>> 0;
    state ^= state >>> 13;
  }
  if (state === 0) state = 0x12345678;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function collectRgbChannelIndices(carrier: PixelCarrier, adaptive: boolean): number[] {
  validateImageDimensions(carrier.width, carrier.height);
  const expectedLen = carrier.width * carrier.height * 4;
  if (carrier.data.length < expectedLen) {
    throw new RangeError("Pixel buffer is shorter than width * height * 4.");
  }

  const candidates: { idx: number; score: number }[] = [];
  const { width, height, data } = carrier;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pxOffset = (y * width + x) * 4;
      let varianceScore = 1;

      if (adaptive) {
        // Mask out LSB (& 0xfe) so variance ranking is invariant before and after LSB embedding
        const rightPx = x + 1 < width ? (y * width + (x + 1)) * 4 : pxOffset;
        const downPx = y + 1 < height ? ((y + 1) * width + x) * 4 : pxOffset;
        const cR = data[pxOffset]! & 0xfe;
        const cG = data[pxOffset + 1]! & 0xfe;
        const cB = data[pxOffset + 2]! & 0xfe;
        const rR = data[rightPx]! & 0xfe;
        const rG = data[rightPx + 1]! & 0xfe;
        const rB = data[rightPx + 2]! & 0xfe;
        const dR = data[downPx]! & 0xfe;
        const dG = data[downPx + 1]! & 0xfe;
        const dB = data[downPx + 2]! & 0xfe;

        varianceScore =
          Math.abs(cR - rR) +
          Math.abs(cR - dR) +
          Math.abs(cG - rG) +
          Math.abs(cG - dG) +
          Math.abs(cB - rB) +
          Math.abs(cB - dB);
      }

      // Skip alpha channel (pxOffset + 3)
      candidates.push({ idx: pxOffset, score: varianceScore });
      candidates.push({ idx: pxOffset + 1, score: varianceScore });
      candidates.push({ idx: pxOffset + 2, score: varianceScore });
    }
  }

  if (adaptive) {
    candidates.sort((a, b) => b.score - a.score || a.idx - b.idx);
  }

  return candidates.map((c) => c.idx);
}

function permuteIndices(indices: readonly number[], seedBytes: Uint8Array): number[] {
  const shuffled = [...indices];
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
  const out = new Uint8Array(SEED_BYTES);
  const source =
    explicitSeed && explicitSeed.length > 0
      ? explicitSeed
      : envelope.length >= 38
        ? envelope.subarray(26, 38)
        : envelope;
  for (let i = 0; i < SEED_BYTES; i += 1) {
    out[i] = source[i % Math.max(1, source.length)] ?? 0;
  }
  return out;
}

export class ImageLsbCodec implements StegoCodec<PixelCarrier> {
  public readonly medium = "image" as const;

  public capacity(carrier: PixelCarrier): number {
    validateImageDimensions(carrier.width, carrier.height);
    const totalBits = carrier.width * carrier.height * 3;
    const totalBytes = Math.floor(totalBits / 8);
    if (totalBytes <= PREAMBLE_BYTES) return 0;
    return Math.min(totalBytes - PREAMBLE_BYTES, MAX_CIPHERTEXT_BYTES);
  }

  public async embed(
    carrier: PixelCarrier,
    envelope: Uint8Array,
    options?: ImageEmbedOptions,
  ): Promise<PixelCarrier> {
    if (options?.signal?.aborted) {
      throw new DOMException("Operation cancelled", "AbortError");
    }

    const maxBytes = this.capacity(carrier);
    if (envelope.length === 0 || envelope.length > maxBytes) {
      throw new RangeError(
        `Envelope size (${envelope.length} bytes) exceeds image capacity (${maxBytes} bytes).`,
      );
    }

    options?.onProgress?.(20, "Preparing preamble and payload bit stream");

    const adaptive = options?.mode === "adaptive";
    const seed12 = resolveSeed12(envelope, options?.seedBytes);

    const preamble = new Uint8Array(PREAMBLE_BYTES);
    preamble.set(PREAMBLE_MAGIC, 0);
    new DataView(preamble.buffer).setUint32(4, envelope.length, false);
    preamble[8] = adaptive ? 1 : 0;
    preamble.set(seed12, 9);

    const preambleBits = bytesToBits(preamble);
    const payloadBits = bytesToBits(envelope);

    const baseChannels = collectRgbChannelIndices(carrier, false);
    const outData = new Uint8ClampedArray(carrier.data);

    // Write sequential 21-byte (168-bit) preamble at the start of RGB channels
    const reservedSet = new Set<number>();
    for (let i = 0; i < preambleBits.length; i += 1) {
      const chIdx = baseChannels[i]!;
      reservedSet.add(chIdx);
      outData[chIdx] = (outData[chIdx]! & 0xfe) | preambleBits[i]!;
    }

    const candidateChannels = adaptive
      ? collectRgbChannelIndices(carrier, true).filter((idx) => !reservedSet.has(idx))
      : baseChannels.slice(preambleBits.length);

    const orderedPayloadChannels = permuteIndices(candidateChannels, seed12);

    for (let i = 0; i < payloadBits.length; i += 1) {
      if (i % 16384 === 0 && options?.signal?.aborted) {
        throw new DOMException("Operation cancelled", "AbortError");
      }
      const chIdx = orderedPayloadChannels[i]!;
      outData[chIdx] = (outData[chIdx]! & 0xfe) | payloadBits[i]!;
    }

    options?.onProgress?.(100, "Image LSB embedding complete");
    return {
      width: carrier.width,
      height: carrier.height,
      data: outData,
    };
  }

  public async detect(carrier: PixelCarrier): Promise<DetectionResult> {
    try {
      const extracted = await this.extract(carrier);
      const header = await inspectEnvelope(extracted);
      return { detected: true, header };
    } catch (err) {
      return {
        detected: false,
        reason: err instanceof Error ? err.message : "No valid Whisper Pixels payload found.",
      };
    }
  }

  public async extract(carrier: PixelCarrier, options?: ImageEmbedOptions): Promise<Uint8Array> {
    if (options?.signal?.aborted) {
      throw new DOMException("Operation cancelled", "AbortError");
    }

    const maxBytes = this.capacity(carrier);
    if (maxBytes <= 0) {
      throw new Error("Image has insufficient capacity for payload.");
    }

    const baseChannels = collectRgbChannelIndices(carrier, false);
    const preambleBitCount = PREAMBLE_BYTES * 8;
    const preambleBits: number[] = [];
    const reservedSet = new Set<number>();

    for (let i = 0; i < preambleBitCount; i += 1) {
      const chIdx = baseChannels[i]!;
      reservedSet.add(chIdx);
      preambleBits.push(carrier.data[chIdx]! & 1);
    }

    const preambleBytes = bitsToBytes(preambleBits);
    const hasMagic =
      preambleBytes[0] === PREAMBLE_MAGIC[0] &&
      preambleBytes[1] === PREAMBLE_MAGIC[1] &&
      preambleBytes[2] === PREAMBLE_MAGIC[2] &&
      preambleBytes[3] === PREAMBLE_MAGIC[3];

    if (!hasMagic) {
      throw new Error("No Whisper Pixels image LSB preamble found.");
    }

    const payloadLength = new DataView(
      preambleBytes.buffer,
      preambleBytes.byteOffset,
      preambleBytes.byteLength,
    ).getUint32(4, false);

    if (payloadLength === 0 || payloadLength > maxBytes) {
      throw new Error("Invalid payload length in image LSB preamble.");
    }

    const modeByte = preambleBytes[8]!;
    if (modeByte !== 0 && modeByte !== 1) {
      throw new Error("Invalid embedding mode flag in image preamble.");
    }
    const adaptive = modeByte === 1;
    const seed12 = preambleBytes.slice(9, 21);

    const candidateChannels = adaptive
      ? collectRgbChannelIndices(carrier, true).filter((idx) => !reservedSet.has(idx))
      : baseChannels.slice(preambleBitCount);

    const payloadBitCount = payloadLength * 8;
    if (payloadBitCount > candidateChannels.length) {
      throw new Error("Declared payload exceeds available image channels.");
    }

    const orderedPayloadChannels = permuteIndices(candidateChannels, seed12);
    const bits: number[] = [];
    for (let i = 0; i < payloadBitCount; i += 1) {
      if (i % 16384 === 0 && options?.signal?.aborted) {
        throw new DOMException("Operation cancelled", "AbortError");
      }
      bits.push(carrier.data[orderedPayloadChannels[i]!]! & 1);
    }

    const envelope = bitsToBytes(bits);
    await inspectEnvelope(envelope);
    options?.onProgress?.(100, "Extracted payload envelope from image");
    return envelope;
  }
}
