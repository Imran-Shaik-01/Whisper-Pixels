import { inspectEnvelope, MAX_CIPHERTEXT_BYTES } from "../../crypto";
import type { DetectionResult, EmbedOptions, StegoCodec } from "../types";

export type AudioFormatKind = "wav" | "mp3" | "aac" | "ogg" | "unknown";

export interface AudioFormatCheck {
  readonly format: AudioFormatKind;
  readonly isLosslessPcmCandidate: boolean;
  readonly requiresConsentOrRejection: boolean;
  readonly reason?: string;
}

export interface ParsedWavCarrier {
  readonly audioFormat: number; // 1 = PCM, 0xfffe = WAVE_FORMAT_EXTENSIBLE
  readonly numChannels: number;
  readonly sampleRate: number;
  readonly bitsPerSample: 16 | 24;
  readonly headerBytes: Uint8Array;
  readonly pcmData: Uint8Array; // raw little-endian PCM sample bytes
}

export interface AudioEmbedOptions extends EmbedOptions {
  readonly seedBytes?: Uint8Array;
}

const AUDIO_PREAMBLE_MAGIC = new Uint8Array([0x57, 0x41, 0x56, 0x4c]); // "WAVL"
// 4B magic + 4B uint32 payloadLength + 12B seed = 20 bytes
const AUDIO_PREAMBLE_BYTES = 20;
const AUDIO_SEED_BYTES = 12;

export function sniffAudioFormat(bytes: Uint8Array, mimeType?: string): AudioFormatKind {
  // RIFF....WAVE
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  ) {
    return "wav";
  }

  // OggS
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x4f &&
    bytes[1] === 0x67 &&
    bytes[2] === 0x67 &&
    bytes[3] === 0x53
  ) {
    return "ogg";
  }

  // MP3: ID3 tag or MPEG frame sync (FF FB / FF F3 / FF F2)
  if (
    (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0)
  ) {
    return "mp3";
  }

  // AAC ADTS sync (FF F1 or FF F9) or MP4/M4A ftyp
  if (
    (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1]! & 0xf6) === 0xf0) ||
    (bytes.length >= 8 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70)
  ) {
    return "aac";
  }

  const normalizedMime = (mimeType ?? "").toLowerCase();
  if (
    normalizedMime === "audio/wav" ||
    normalizedMime === "audio/wave" ||
    normalizedMime === "audio/x-wav"
  ) {
    return "wav";
  }
  if (normalizedMime === "audio/mpeg" || normalizedMime === "audio/mp3") return "mp3";
  if (normalizedMime === "audio/ogg") return "ogg";
  if (
    normalizedMime === "audio/aac" ||
    normalizedMime === "audio/mp4" ||
    normalizedMime === "audio/m4a"
  ) {
    return "aac";
  }

  return "unknown";
}

export function evaluateAudioFormat(
  bytes: Uint8Array,
  mimeType?: string,
  allowLossyConsent = false,
): AudioFormatCheck {
  const format = sniffAudioFormat(bytes, mimeType);
  if (format === "wav") {
    return {
      format,
      isLosslessPcmCandidate: true,
      requiresConsentOrRejection: false,
    };
  }

  if (format === "mp3" || format === "aac" || format === "ogg") {
    return {
      format,
      isLosslessPcmCandidate: false,
      requiresConsentOrRejection: !allowLossyConsent,
      reason: `${format.toUpperCase()} uses lossy compression that alters samples/coefficients and can corrupt LSB payloads. Use uncompressed 16-bit/24-bit WAV for lossless fidelity.`,
    };
  }

  return {
    format: "unknown",
    isLosslessPcmCandidate: false,
    requiresConsentOrRejection: true,
    reason: "Unsupported or unrecognized audio format.",
  };
}

export function parseWavBytes(wavBytes: Uint8Array): ParsedWavCarrier {
  if (wavBytes.length < 44) {
    throw new Error("WAV buffer is too short to contain valid RIFF/WAVE headers.");
  }

  const isRiff =
    wavBytes[0] === 0x52 && wavBytes[1] === 0x49 && wavBytes[2] === 0x46 && wavBytes[3] === 0x46;
  const isWave =
    wavBytes[8] === 0x57 && wavBytes[9] === 0x41 && wavBytes[10] === 0x56 && wavBytes[11] === 0x45;

  if (!isRiff || !isWave) {
    throw new Error("Invalid WAV container: missing RIFF or WAVE header.");
  }

  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  let offset = 12;

  let audioFormat: number | null = null;
  let numChannels: number | null = null;
  let sampleRate: number | null = null;
  let bitsPerSample: number | null = null;
  let dataOffset: number | null = null;
  let dataSize: number | null = null;

  while (offset + 8 <= wavBytes.length) {
    const chunkId = String.fromCharCode(
      wavBytes[offset]!,
      wavBytes[offset + 1]!,
      wavBytes[offset + 2]!,
      wavBytes[offset + 3]!,
    );
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkPayloadStart = offset + 8;

    if (chunkPayloadStart + chunkSize > wavBytes.length) {
      throw new Error(`WAV chunk "${chunkId}" extends beyond buffer length.`);
    }

    if (chunkId === "fmt ") {
      if (chunkSize < 16) {
        throw new Error("Invalid WAV fmt chunk size.");
      }
      audioFormat = view.getUint16(chunkPayloadStart, true);
      numChannels = view.getUint16(chunkPayloadStart + 2, true);
      sampleRate = view.getUint32(chunkPayloadStart + 4, true);
      bitsPerSample = view.getUint16(chunkPayloadStart + 14, true);
    } else if (chunkId === "data") {
      dataOffset = chunkPayloadStart;
      dataSize = chunkSize;
      break;
    }

    // Chunks in RIFF are word-aligned (padded to even byte boundary)
    const paddedSize = chunkSize + (chunkSize % 2);
    offset = chunkPayloadStart + paddedSize;
  }

  if (
    audioFormat === null ||
    numChannels === null ||
    sampleRate === null ||
    bitsPerSample === null ||
    dataOffset === null ||
    dataSize === null
  ) {
    throw new Error("WAV file is missing required fmt or data chunks.");
  }

  if (audioFormat !== 1 && audioFormat !== 0xfffe) {
    throw new Error(`Unsupported WAV encoding format code: ${audioFormat}. Only PCM is supported.`);
  }

  if (numChannels <= 0 || numChannels > 16 || sampleRate <= 0) {
    throw new Error("Invalid WAV channel count or sample rate.");
  }

  if (bitsPerSample !== 16 && bitsPerSample !== 24) {
    throw new Error(
      `Unsupported PCM bit depth (${bitsPerSample}-bit). Only 16-bit and 24-bit PCM WAV are supported.`,
    );
  }

  const headerBytes = wavBytes.slice(0, dataOffset);
  const pcmData = wavBytes.slice(dataOffset, dataOffset + dataSize);

  return {
    audioFormat,
    numChannels,
    sampleRate,
    bitsPerSample,
    headerBytes,
    pcmData,
  };
}

export function buildWavBytes(carrier: ParsedWavCarrier, updatedPcmData: Uint8Array): Uint8Array {
  if (updatedPcmData.length !== carrier.pcmData.length) {
    throw new RangeError("Updated PCM sample buffer length must match original data chunk length.");
  }

  const totalSize = carrier.headerBytes.length + updatedPcmData.length;
  const out = new Uint8Array(totalSize);
  out.set(carrier.headerBytes, 0);
  out.set(updatedPcmData, carrier.headerBytes.length);

  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  // RIFF chunk size at offset 4 is total file size - 8
  view.setUint32(4, totalSize - 8, true);

  // Locate "data" chunk size field inside headerBytes
  let offset = 12;
  while (offset + 8 <= carrier.headerBytes.length) {
    const chunkId = String.fromCharCode(
      out[offset]!,
      out[offset + 1]!,
      out[offset + 2]!,
      out[offset + 3]!,
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === "data") {
      view.setUint32(offset + 4, updatedPcmData.length, true);
      break;
    }
    const paddedSize = chunkSize + (chunkSize % 2);
    offset += 8 + paddedSize;
  }

  return out;
}

function createSeededRng(seedBytes: Uint8Array): () => number {
  let state = 0x7f4a7c15;
  for (let i = 0; i < seedBytes.length; i += 1) {
    state = Math.imul(state ^ seedBytes[i]!, 0x9e3779b1) >>> 0;
    state ^= state >>> 16;
  }
  if (state === 0) state = 0x2468ace0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Returns the byte index of the LSB inside each little-endian PCM sample.
// For 16-bit LE: byte 0 is LSB (bits 0..7), byte 1 is MSB (bits 8..15).
// For 24-bit LE: byte 0 is LSB (bits 0..7), byte 2 is MSB (bits 16..23).
function collectSampleLsbByteIndices(carrier: ParsedWavCarrier): number[] {
  const bytesPerSample = carrier.bitsPerSample / 8;
  const sampleCount = Math.floor(carrier.pcmData.length / bytesPerSample);
  const indices: number[] = [];
  for (let i = 0; i < sampleCount; i += 1) {
    indices.push(i * bytesPerSample);
  }
  return indices;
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
  const out = new Uint8Array(AUDIO_SEED_BYTES);
  const source =
    explicitSeed && explicitSeed.length > 0
      ? explicitSeed
      : envelope.length >= 38
        ? envelope.subarray(26, 38)
        : envelope;
  for (let i = 0; i < AUDIO_SEED_BYTES; i += 1) {
    out[i] = source[i % Math.max(1, source.length)] ?? 0;
  }
  return out;
}

export class WavLsbCodec implements StegoCodec<ParsedWavCarrier> {
  public readonly medium = "audio" as const;

  public capacity(carrier: ParsedWavCarrier): number {
    const bytesPerSample = carrier.bitsPerSample / 8;
    const totalSamples = Math.floor(carrier.pcmData.length / bytesPerSample);
    const totalBits = totalSamples; // 1 LSB per sample
    const totalBytes = Math.floor(totalBits / 8);
    if (totalBytes <= AUDIO_PREAMBLE_BYTES) return 0;
    return Math.min(totalBytes - AUDIO_PREAMBLE_BYTES, MAX_CIPHERTEXT_BYTES);
  }

  public async embed(
    carrier: ParsedWavCarrier,
    envelope: Uint8Array,
    options?: AudioEmbedOptions,
  ): Promise<ParsedWavCarrier> {
    if (options?.signal?.aborted) {
      throw new DOMException("Operation cancelled", "AbortError");
    }

    const maxBytes = this.capacity(carrier);
    if (envelope.length === 0 || envelope.length > maxBytes) {
      throw new RangeError(
        `Envelope size (${envelope.length} bytes) exceeds WAV capacity (${maxBytes} bytes).`,
      );
    }

    options?.onProgress?.(20, "Preparing WAV sample LSB bit stream");

    const seed12 = resolveSeed12(envelope, options?.seedBytes);
    const preamble = new Uint8Array(AUDIO_PREAMBLE_BYTES);
    preamble.set(AUDIO_PREAMBLE_MAGIC, 0);
    new DataView(preamble.buffer).setUint32(4, envelope.length, false);
    preamble.set(seed12, 8);

    const preambleBits = bytesToBits(preamble);
    const payloadBits = bytesToBits(envelope);

    const lsbIndices = collectSampleLsbByteIndices(carrier);
    const outPcm = new Uint8Array(carrier.pcmData);

    const reservedSet = new Set<number>();
    for (let i = 0; i < preambleBits.length; i += 1) {
      const idx = lsbIndices[i]!;
      reservedSet.add(idx);
      outPcm[idx] = (outPcm[idx]! & 0xfe) | preambleBits[i]!;
    }

    const availableIndices = lsbIndices.filter((idx) => !reservedSet.has(idx));
    const orderedPayloadIndices = permuteIndices(availableIndices, seed12);

    for (let i = 0; i < payloadBits.length; i += 1) {
      if (i % 16384 === 0 && options?.signal?.aborted) {
        throw new DOMException("Operation cancelled", "AbortError");
      }
      const idx = orderedPayloadIndices[i]!;
      outPcm[idx] = (outPcm[idx]! & 0xfe) | payloadBits[i]!;
    }

    options?.onProgress?.(100, "WAV LSB embedding complete");
    return {
      ...carrier,
      pcmData: outPcm,
    };
  }

  public async detect(carrier: ParsedWavCarrier): Promise<DetectionResult> {
    try {
      const extracted = await this.extract(carrier);
      const header = await inspectEnvelope(extracted);
      return { detected: true, header };
    } catch (err) {
      return {
        detected: false,
        reason: err instanceof Error ? err.message : "No valid Whisper Pixels audio payload found.",
      };
    }
  }

  public async extract(
    carrier: ParsedWavCarrier,
    options?: AudioEmbedOptions,
  ): Promise<Uint8Array> {
    if (options?.signal?.aborted) {
      throw new DOMException("Operation cancelled", "AbortError");
    }

    const maxBytes = this.capacity(carrier);
    if (maxBytes <= 0) {
      throw new Error("WAV carrier has insufficient capacity for payload.");
    }

    const lsbIndices = collectSampleLsbByteIndices(carrier);
    const preambleBitCount = AUDIO_PREAMBLE_BYTES * 8;
    if (lsbIndices.length < preambleBitCount) {
      throw new Error("WAV sample count too small for preamble.");
    }

    const preambleBits: number[] = [];
    const reservedSet = new Set<number>();
    for (let i = 0; i < preambleBitCount; i += 1) {
      const idx = lsbIndices[i]!;
      reservedSet.add(idx);
      preambleBits.push(carrier.pcmData[idx]! & 1);
    }

    const preambleBytes = bitsToBytes(preambleBits);
    const hasMagic =
      preambleBytes[0] === AUDIO_PREAMBLE_MAGIC[0] &&
      preambleBytes[1] === AUDIO_PREAMBLE_MAGIC[1] &&
      preambleBytes[2] === AUDIO_PREAMBLE_MAGIC[2] &&
      preambleBytes[3] === AUDIO_PREAMBLE_MAGIC[3];

    if (!hasMagic) {
      throw new Error("No Whisper Pixels WAV LSB preamble found.");
    }

    const payloadLength = new DataView(
      preambleBytes.buffer,
      preambleBytes.byteOffset,
      preambleBytes.byteLength,
    ).getUint32(4, false);

    if (payloadLength === 0 || payloadLength > maxBytes) {
      throw new Error("Invalid payload length in WAV LSB preamble.");
    }

    const seed12 =
      options?.seedBytes && options.seedBytes.length > 0
        ? resolveSeed12(preambleBytes, options.seedBytes)
        : preambleBytes.slice(8, 20);

    const availableIndices = lsbIndices.filter((idx) => !reservedSet.has(idx));
    const payloadBitCount = payloadLength * 8;
    if (payloadBitCount > availableIndices.length) {
      throw new Error("Declared payload exceeds available WAV samples.");
    }

    const orderedPayloadIndices = permuteIndices(availableIndices, seed12);
    const bits: number[] = [];
    for (let i = 0; i < payloadBitCount; i += 1) {
      if (i % 16384 === 0 && options?.signal?.aborted) {
        throw new DOMException("Operation cancelled", "AbortError");
      }
      bits.push(carrier.pcmData[orderedPayloadIndices[i]!]! & 1);
    }

    const envelope = bitsToBytes(bits);
    await inspectEnvelope(envelope);
    options?.onProgress?.(100, "Extracted payload envelope from WAV");
    return envelope;
  }
}
