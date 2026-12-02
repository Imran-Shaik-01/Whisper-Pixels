import { inspectEnvelope, MAX_CIPHERTEXT_BYTES } from "../crypto";
import type { DetectionResult, EmbedOptions, StegoCodec } from "./types";

// 2 bits per zero-width glyph:
// 00 -> U+200B (ZERO WIDTH SPACE)
// 01 -> U+200C (ZERO WIDTH NON-JOINER)
// 10 -> U+200D (ZERO WIDTH JOINER)
// 11 -> U+FEFF (ZERO WIDTH NO-BREAK SPACE)
const ZERO_WIDTH_ALPHABET = ["\u200B", "\u200C", "\u200D", "\uFEFF"] as const;
const START_SENTINEL = "\uFEFF\u200B\u200C\u200D";

const GLYPH_TO_DIBIT = new Map<string, number>([
  ["\u200B", 0b00],
  ["\u200C", 0b01],
  ["\u200D", 0b10],
  ["\uFEFF", 0b11],
]);

function pushByteDibits(target: string[], b: number): void {
  target.push(ZERO_WIDTH_ALPHABET[(b >>> 6) & 0x03]!);
  target.push(ZERO_WIDTH_ALPHABET[(b >>> 4) & 0x03]!);
  target.push(ZERO_WIDTH_ALPHABET[(b >>> 2) & 0x03]!);
  target.push(ZERO_WIDTH_ALPHABET[b & 0x03]!);
}

function bytesToZeroWidthStream(bytes: Uint8Array): string {
  const chars: string[] = [];

  const lenPrefix = new Uint8Array(4);
  new DataView(lenPrefix.buffer).setUint32(0, bytes.length, false);
  for (let i = 0; i < 4; i += 1) {
    pushByteDibits(chars, lenPrefix[i]!);
  }

  for (let i = 0; i < bytes.length; i += 1) {
    pushByteDibits(chars, bytes[i]!);
  }

  return `${START_SENTINEL}${chars.join("")}`;
}

function extractRawZeroWidthPayload(text: string): Uint8Array | null {
  const startIdx = text.indexOf(START_SENTINEL);
  if (startIdx === -1) return null;

  const afterSentinel = text.slice(startIdx + START_SENTINEL.length);
  const dibits: number[] = [];
  for (const ch of afterSentinel) {
    const val = GLYPH_TO_DIBIT.get(ch);
    if (val !== undefined) {
      dibits.push(val);
    }
  }

  if (dibits.length < 16) {
    return null;
  }

  const lenBytes = new Uint8Array(4);
  for (let i = 0; i < 4; i += 1) {
    lenBytes[i] =
      ((dibits[i * 4]! << 6) |
        (dibits[i * 4 + 1]! << 4) |
        (dibits[i * 4 + 2]! << 2) |
        dibits[i * 4 + 3]!) &
      0xff;
  }

  const byteCount = new DataView(lenBytes.buffer).getUint32(0, false);
  if (byteCount === 0 || byteCount > MAX_CIPHERTEXT_BYTES + 1024) {
    return null;
  }

  const totalPayloadDibits = 16 + byteCount * 4;
  if (dibits.length < totalPayloadDibits) {
    return null;
  }

  const out = new Uint8Array(byteCount);
  for (let i = 0; i < byteCount; i += 1) {
    const base = 16 + i * 4;
    out[i] =
      ((dibits[base]! << 6) |
        (dibits[base + 1]! << 4) |
        (dibits[base + 2]! << 2) |
        dibits[base + 3]!) &
      0xff;
  }

  return out;
}

function stripZeroWidthStream(text: string): string {
  const startIdx = text.indexOf(START_SENTINEL);
  if (startIdx === -1) return text;

  const afterSentinel = text.slice(startIdx + START_SENTINEL.length);
  const dibits: number[] = [];
  let consumedChars = 0;
  let declaredBytes: number | null = null;

  for (const ch of afterSentinel) {
    consumedChars += 1;
    const val = GLYPH_TO_DIBIT.get(ch);
    if (val !== undefined) {
      dibits.push(val);
      if (declaredBytes === null && dibits.length === 16) {
        const lenBytes = new Uint8Array(4);
        for (let i = 0; i < 4; i += 1) {
          lenBytes[i] =
            ((dibits[i * 4]! << 6) |
              (dibits[i * 4 + 1]! << 4) |
              (dibits[i * 4 + 2]! << 2) |
              dibits[i * 4 + 3]!) &
            0xff;
        }
        declaredBytes = new DataView(lenBytes.buffer).getUint32(0, false);
      }
      if (declaredBytes !== null && dibits.length === 16 + declaredBytes * 4) {
        break;
      }
    }
  }

  if (declaredBytes === null || dibits.length < 16 + declaredBytes * 4) {
    return text;
  }

  return `${text.slice(0, startIdx)}${afterSentinel.slice(consumedChars)}`;
}

export class ZeroWidthTextCodec implements StegoCodec<string> {
  public readonly medium = "text" as const;

  public capacity(carrier: string): number {
    if (typeof carrier !== "string") return 0;
    return MAX_CIPHERTEXT_BYTES;
  }

  public async embed(
    carrier: string,
    envelope: Uint8Array,
    options?: EmbedOptions,
  ): Promise<string> {
    if (options?.signal?.aborted) {
      throw new DOMException("Operation cancelled", "AbortError");
    }

    const maxBytes = this.capacity(carrier);
    if (envelope.length === 0 || envelope.length > maxBytes) {
      throw new RangeError(
        `Envelope size (${envelope.length} bytes) exceeds text codec capacity (${maxBytes} bytes).`,
      );
    }

    options?.onProgress?.(25, "Encoding envelope into zero-width glyphs");

    const cleanBase = stripZeroWidthStream(carrier);
    const stream = bytesToZeroWidthStream(envelope);

    if (options?.signal?.aborted) {
      throw new DOMException("Operation cancelled", "AbortError");
    }

    options?.onProgress?.(85, "Weaving zero-width stream into carrier text");

    const output = cleanBase.length > 0 ? `${cleanBase[0]}${stream}${cleanBase.slice(1)}` : stream;

    options?.onProgress?.(100, "Text embedding complete");
    return output;
  }

  public async detect(carrier: string): Promise<DetectionResult> {
    const rawEnvelope = extractRawZeroWidthPayload(carrier);
    if (!rawEnvelope) {
      return { detected: false, reason: "No Whisper Pixels zero-width marker sequence found." };
    }

    try {
      const header = await inspectEnvelope(rawEnvelope);
      return { detected: true, header };
    } catch (err) {
      return {
        detected: false,
        reason: err instanceof Error ? err.message : "Invalid envelope inside zero-width stream.",
      };
    }
  }

  public async extract(carrier: string, options?: EmbedOptions): Promise<Uint8Array> {
    if (options?.signal?.aborted) {
      throw new DOMException("Operation cancelled", "AbortError");
    }

    const rawEnvelope = extractRawZeroWidthPayload(carrier);
    if (!rawEnvelope) {
      throw new Error("No embedded Whisper Pixels payload found in text.");
    }

    await inspectEnvelope(rawEnvelope);
    options?.onProgress?.(100, "Extracted payload envelope from text");
    return rawEnvelope;
  }
}
