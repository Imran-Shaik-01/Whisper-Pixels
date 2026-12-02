import { computeCrc32 } from "./crc32";
import { WhisperCryptoError } from "./errors";

export const ENVELOPE_MAGIC = new Uint8Array([0x57, 0x48, 0x53, 0x50]); // "WHSP"
export const ENVELOPE_VERSION = 0x01;
export const SALT_BYTES = 16;
export const NONCE_BYTES = 12;
export const GCM_TAG_BYTES = 16;
export const MAX_HINT_BYTES = 512;
export const MAX_CIPHERTEXT_BYTES = 4 * 1024 * 1024; // 4 MiB bounds guardrail

// Header fixed prefix before variable HINT and CIPHERTEXT and trailing 4-byte CRC32:
// MAGIC(4) + VERSION(1) + FLAGS(1) + MEDIUM(1) + KDF_PARAMS(3) + SALT(16) + NONCE(12) + HINT_LEN(2) = 40 bytes
export const FIXED_HEADER_BYTES = 40;
export const CRC32_BYTES = 4;

export type PayloadMedium = "image" | "audio" | "video" | "text";

export const MEDIUM_TO_BYTE: Record<PayloadMedium, number> = {
  image: 0x01,
  audio: 0x02,
  video: 0x03,
  text: 0x04,
};

export const BYTE_TO_MEDIUM: Record<number, PayloadMedium> = {
  0x01: "image",
  0x02: "audio",
  0x03: "video",
  0x04: "text",
};

export interface KdfParams {
  memoryLog2: number; // e.g., 16 => 2^16 KiB = 64 MiB
  iterations: number;
  parallelism: number;
}

export interface ParsedEnvelopeHeader {
  version: number;
  flags: number;
  hintPresent: boolean;
  medium: PayloadMedium;
  kdf: KdfParams;
  salt: Uint8Array;
  nonce: Uint8Array;
  hint: string | undefined;
}

export interface WhisperEnvelope extends ParsedEnvelopeHeader {
  ciphertext: Uint8Array;
}

export interface SerializeEnvelopeInput {
  medium: PayloadMedium;
  kdf: KdfParams;
  salt: Uint8Array;
  nonce: Uint8Array;
  hint?: string;
  ciphertext: Uint8Array;
}

function constantTimeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

export function serializeEnvelope(input: SerializeEnvelopeInput): Uint8Array {
  if (input.salt.length !== SALT_BYTES) {
    throw new WhisperCryptoError("INVALID_INPUT", `Salt must be ${SALT_BYTES} bytes.`);
  }
  if (input.nonce.length !== NONCE_BYTES) {
    throw new WhisperCryptoError("INVALID_INPUT", `Nonce must be ${NONCE_BYTES} bytes.`);
  }
  if (input.ciphertext.length < GCM_TAG_BYTES) {
    throw new WhisperCryptoError(
      "INVALID_INPUT",
      "Ciphertext must include at least the 16-byte authentication tag.",
    );
  }
  if (input.ciphertext.length > MAX_CIPHERTEXT_BYTES) {
    throw new WhisperCryptoError(
      "INVALID_INPUT",
      `Ciphertext exceeds maximum allowed size (${MAX_CIPHERTEXT_BYTES} bytes).`,
    );
  }
  if (
    input.kdf.memoryLog2 < 10 ||
    input.kdf.memoryLog2 > 24 ||
    !Number.isInteger(input.kdf.memoryLog2)
  ) {
    throw new WhisperCryptoError("INVALID_INPUT", "Invalid Argon2id memory log2 parameter.");
  }
  if (
    input.kdf.iterations < 1 ||
    input.kdf.iterations > 255 ||
    !Number.isInteger(input.kdf.iterations)
  ) {
    throw new WhisperCryptoError("INVALID_INPUT", "Invalid Argon2id iterations parameter.");
  }
  if (
    input.kdf.parallelism < 1 ||
    input.kdf.parallelism > 255 ||
    !Number.isInteger(input.kdf.parallelism)
  ) {
    throw new WhisperCryptoError("INVALID_INPUT", "Invalid Argon2id parallelism parameter.");
  }

  const encoder = new TextEncoder();
  const trimmedHint = input.hint?.trim() ? input.hint.trim() : undefined;
  const hintBytes = trimmedHint ? encoder.encode(trimmedHint) : new Uint8Array(0);

  if (hintBytes.length > MAX_HINT_BYTES || hintBytes.length > 0xffff) {
    throw new WhisperCryptoError(
      "INVALID_INPUT",
      `Hint exceeds maximum byte length (${MAX_HINT_BYTES}).`,
    );
  }

  const totalLength = FIXED_HEADER_BYTES + hintBytes.length + input.ciphertext.length + CRC32_BYTES;
  const out = new Uint8Array(totalLength);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);

  let offset = 0;
  out.set(ENVELOPE_MAGIC, offset);
  offset += 4;

  out[offset] = ENVELOPE_VERSION;
  offset += 1;

  const hasHint = hintBytes.length > 0;
  const mediumByte = MEDIUM_TO_BYTE[input.medium];
  // bit0 = hint present, bit1 = medium encoded in MEDIUM byte
  const flags = (hasHint ? 0x01 : 0x00) | 0x02;
  out[offset] = flags;
  offset += 1;

  out[offset] = mediumByte;
  offset += 1;

  out[offset] = input.kdf.memoryLog2;
  out[offset + 1] = input.kdf.iterations;
  out[offset + 2] = input.kdf.parallelism;
  offset += 3;

  out.set(input.salt, offset);
  offset += SALT_BYTES;

  out.set(input.nonce, offset);
  offset += NONCE_BYTES;

  view.setUint16(offset, hintBytes.length, false);
  offset += 2;

  if (hintBytes.length > 0) {
    out.set(hintBytes, offset);
    offset += hintBytes.length;
  }

  out.set(input.ciphertext, offset);
  offset += input.ciphertext.length;

  const bodyForCrc = out.subarray(0, offset);
  const crc = computeCrc32(bodyForCrc);
  view.setUint32(offset, crc, false);

  return out;
}

export function deserializeEnvelope(raw: Uint8Array): WhisperEnvelope {
  if (raw.length < FIXED_HEADER_BYTES + GCM_TAG_BYTES + CRC32_BYTES) {
    throw new WhisperCryptoError("CORRUPTED_ENVELOPE", "Envelope is truncated or too short.");
  }

  const magicSlice = raw.subarray(0, 4);
  if (!constantTimeBytesEqual(magicSlice, ENVELOPE_MAGIC)) {
    throw new WhisperCryptoError("CORRUPTED_ENVELOPE", "Invalid envelope magic header.");
  }

  const version = raw[4]!;
  if (version !== ENVELOPE_VERSION) {
    throw new WhisperCryptoError(
      "UNSUPPORTED_VERSION",
      `Unsupported envelope version: 0x${version.toString(16)}.`,
    );
  }

  const flags = raw[5]!;
  const mediumByte = raw[6]!;
  const medium = BYTE_TO_MEDIUM[mediumByte];
  if (!medium) {
    throw new WhisperCryptoError("CORRUPTED_ENVELOPE", "Unknown payload medium in header.");
  }

  const kdf: KdfParams = {
    memoryLog2: raw[7]!,
    iterations: raw[8]!,
    parallelism: raw[9]!,
  };

  if (kdf.memoryLog2 < 10 || kdf.memoryLog2 > 24 || kdf.iterations < 1 || kdf.parallelism < 1) {
    throw new WhisperCryptoError("CORRUPTED_ENVELOPE", "Invalid KDF parameters in envelope.");
  }

  const salt = raw.slice(10, 10 + SALT_BYTES);
  const nonce = raw.slice(10 + SALT_BYTES, 10 + SALT_BYTES + NONCE_BYTES);

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const hintLen = view.getUint16(38, false);

  if (hintLen > MAX_HINT_BYTES) {
    throw new WhisperCryptoError("CORRUPTED_ENVELOPE", "Declared hint length exceeds bounds.");
  }

  const minExpectedTotal = FIXED_HEADER_BYTES + hintLen + GCM_TAG_BYTES + CRC32_BYTES;
  if (raw.length < minExpectedTotal) {
    throw new WhisperCryptoError(
      "CORRUPTED_ENVELOPE",
      "Envelope length does not match header fields.",
    );
  }

  const hintStart = FIXED_HEADER_BYTES;
  const hintEnd = hintStart + hintLen;
  const cipherEnd = raw.length - CRC32_BYTES;

  if (cipherEnd <= hintEnd) {
    throw new WhisperCryptoError("CORRUPTED_ENVELOPE", "Missing ciphertext body.");
  }

  const ciphertextLen = cipherEnd - hintEnd;
  if (ciphertextLen < GCM_TAG_BYTES || ciphertextLen > MAX_CIPHERTEXT_BYTES) {
    throw new WhisperCryptoError("CORRUPTED_ENVELOPE", "Ciphertext length out of bounds.");
  }

  // Verify trailing CRC32 over everything preceding it
  const bodyForCrc = raw.subarray(0, cipherEnd);
  const expectedCrc = computeCrc32(bodyForCrc);
  const actualCrc = view.getUint32(cipherEnd, false);

  const expectedCrcBytes = new Uint8Array(4);
  const actualCrcBytes = new Uint8Array(4);
  new DataView(expectedCrcBytes.buffer).setUint32(0, expectedCrc, false);
  new DataView(actualCrcBytes.buffer).setUint32(0, actualCrc, false);

  if (!constantTimeBytesEqual(expectedCrcBytes, actualCrcBytes)) {
    throw new WhisperCryptoError("TAMPERED_PAYLOAD", "Envelope integrity check (CRC32) failed.");
  }

  let hint: string | undefined;
  if (hintLen > 0) {
    try {
      const decoder = new TextDecoder("utf-8", { fatal: true });
      hint = decoder.decode(raw.subarray(hintStart, hintEnd));
    } catch {
      throw new WhisperCryptoError("CORRUPTED_ENVELOPE", "Hint contains invalid UTF-8 bytes.");
    }
  }

  const hintPresent = (flags & 0x01) !== 0 || hint !== undefined;
  const ciphertext = raw.slice(hintEnd, cipherEnd);

  return {
    version,
    flags,
    hintPresent,
    medium,
    kdf,
    salt,
    nonce,
    hint,
    ciphertext,
  };
}

export function parseEnvelopeHeader(raw: Uint8Array): ParsedEnvelopeHeader {
  const full = deserializeEnvelope(raw);
  return {
    version: full.version,
    flags: full.flags,
    hintPresent: full.hintPresent,
    medium: full.medium,
    kdf: full.kdf,
    salt: full.salt,
    nonce: full.nonce,
    hint: full.hint,
  };
}
