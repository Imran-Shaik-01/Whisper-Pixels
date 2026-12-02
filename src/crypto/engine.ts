import { argon2id } from "hash-wasm";
import {
  deserializeEnvelope,
  ENVELOPE_MAGIC,
  ENVELOPE_VERSION,
  MEDIUM_TO_BYTE,
  NONCE_BYTES,
  parseEnvelopeHeader,
  SALT_BYTES,
  serializeEnvelope,
  type KdfParams,
  type ParsedEnvelopeHeader,
  type PayloadMedium,
} from "./envelope";
import { WhisperCryptoError } from "./errors";

export const DEFAULT_KDF_PARAMS: KdfParams = {
  memoryLog2: 16, // 2^16 KiB = 64 MiB
  iterations: 3,
  parallelism: 1,
};

export interface EncryptMessageOptions {
  message: string;
  password: string;
  medium: PayloadMedium;
  hint?: string;
  kdf?: KdfParams;
}

export interface DecryptMessageResult {
  plaintext: string;
  header: ParsedEnvelopeHeader;
}

function buildHeaderAad(params: {
  version: number;
  flags: number;
  medium: PayloadMedium;
  kdf: KdfParams;
  salt: Uint8Array;
  hint: string | undefined;
}): Uint8Array {
  const encoder = new TextEncoder();
  const hintBytes = params.hint ? encoder.encode(params.hint) : new Uint8Array(0);
  const mediumByte = MEDIUM_TO_BYTE[params.medium];
  const aad = new Uint8Array(
    ENVELOPE_MAGIC.length + 1 + 1 + 1 + 3 + SALT_BYTES + 2 + hintBytes.length,
  );
  const view = new DataView(aad.buffer, aad.byteOffset, aad.byteLength);

  let offset = 0;
  aad.set(ENVELOPE_MAGIC, offset);
  offset += ENVELOPE_MAGIC.length;

  aad[offset] = params.version;
  offset += 1;

  aad[offset] = params.flags;
  offset += 1;

  aad[offset] = mediumByte;
  offset += 1;

  aad[offset] = params.kdf.memoryLog2;
  aad[offset + 1] = params.kdf.iterations;
  aad[offset + 2] = params.kdf.parallelism;
  offset += 3;

  aad.set(params.salt, offset);
  offset += SALT_BYTES;

  view.setUint16(offset, hintBytes.length, false);
  offset += 2;

  if (hintBytes.length > 0) {
    aad.set(hintBytes, offset);
  }

  return aad;
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  kdf: KdfParams,
): Promise<CryptoKey> {
  if (!password) {
    throw new WhisperCryptoError("INVALID_INPUT", "Password cannot be empty.");
  }

  const memoryKiB = 2 ** kdf.memoryLog2;
  const rawKeyBytes = await argon2id({
    password,
    salt,
    parallelism: kdf.parallelism,
    iterations: kdf.iterations,
    memorySize: memoryKiB,
    hashLength: 32,
    outputType: "binary",
  });

  // Copy into a fresh ArrayBuffer so TypeScript/WebCrypto buffer typing is exact
  const keyBuffer = new ArrayBuffer(rawKeyBytes.byteLength);
  new Uint8Array(keyBuffer).set(rawKeyBytes);

  return crypto.subtle.importKey("raw", keyBuffer, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptToEnvelope(options: EncryptMessageOptions): Promise<Uint8Array> {
  if (!options.password) {
    throw new WhisperCryptoError("INVALID_INPUT", "Password is required for encryption.");
  }

  const kdf = options.kdf ?? DEFAULT_KDF_PARAMS;
  const salt = new Uint8Array(SALT_BYTES);
  const nonce = new Uint8Array(NONCE_BYTES);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(nonce);

  const key = await deriveAesKey(options.password, salt, kdf);
  const encoder = new TextEncoder();
  const plaintextBytes = encoder.encode(options.message);

  const trimmedHint = options.hint?.trim() ? options.hint.trim() : undefined;
  const flags = (trimmedHint ? 0x01 : 0x00) | 0x02;
  const aad = buildHeaderAad({
    version: ENVELOPE_VERSION,
    flags,
    medium: options.medium,
    kdf,
    salt,
    hint: trimmedHint,
  });

  const nonceBuffer = new ArrayBuffer(nonce.byteLength);
  new Uint8Array(nonceBuffer).set(nonce);

  const aadBuffer = new ArrayBuffer(aad.byteLength);
  new Uint8Array(aadBuffer).set(aad);

  const plaintextBuffer = new ArrayBuffer(plaintextBytes.byteLength);
  new Uint8Array(plaintextBuffer).set(plaintextBytes);

  const encryptedBuffer = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: nonceBuffer,
      additionalData: aadBuffer,
      tagLength: 128,
    },
    key,
    plaintextBuffer,
  );

  const ciphertext = new Uint8Array(encryptedBuffer);

  return serializeEnvelope({
    medium: options.medium,
    kdf,
    salt,
    nonce,
    ...(trimmedHint !== undefined ? { hint: trimmedHint } : {}),
    ciphertext,
  });
}

export async function inspectEnvelope(rawEnvelope: Uint8Array): Promise<ParsedEnvelopeHeader> {
  return parseEnvelopeHeader(rawEnvelope);
}

export async function decryptEnvelope(
  rawEnvelope: Uint8Array,
  password: string,
): Promise<DecryptMessageResult> {
  if (!password) {
    throw new WhisperCryptoError("INVALID_INPUT", "Password is required for decryption.");
  }

  const parsed = deserializeEnvelope(rawEnvelope);
  const key = await deriveAesKey(password, parsed.salt, parsed.kdf);

  const aad = buildHeaderAad({
    version: parsed.version,
    flags: parsed.flags,
    medium: parsed.medium,
    kdf: parsed.kdf,
    salt: parsed.salt,
    hint: parsed.hint,
  });

  const nonceBuffer = new ArrayBuffer(parsed.nonce.byteLength);
  new Uint8Array(nonceBuffer).set(parsed.nonce);

  const aadBuffer = new ArrayBuffer(aad.byteLength);
  new Uint8Array(aadBuffer).set(aad);

  const cipherBuffer = new ArrayBuffer(parsed.ciphertext.byteLength);
  new Uint8Array(cipherBuffer).set(parsed.ciphertext);

  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: nonceBuffer,
        additionalData: aadBuffer,
        tagLength: 128,
      },
      key,
      cipherBuffer,
    );
  } catch {
    throw new WhisperCryptoError(
      "INVALID_PASSWORD",
      "Decryption failed: incorrect password or authenticated data mismatch.",
    );
  }

  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const plaintext = decoder.decode(new Uint8Array(decryptedBuffer));
    return {
      plaintext,
      header: {
        version: parsed.version,
        flags: parsed.flags,
        hintPresent: parsed.hintPresent,
        medium: parsed.medium,
        kdf: parsed.kdf,
        salt: parsed.salt,
        nonce: parsed.nonce,
        hint: parsed.hint,
      },
    };
  } catch {
    throw new WhisperCryptoError("TAMPERED_PAYLOAD", "Decrypted payload is not valid UTF-8.");
  }
}
