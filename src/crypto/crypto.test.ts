import { describe, expect, it, vi } from "vitest";
import * as fc from "fast-check";
import {
  DEFAULT_KDF_PARAMS,
  decryptEnvelope,
  deserializeEnvelope,
  encryptToEnvelope,
  inspectEnvelope,
  MAX_HINT_BYTES,
  NONCE_BYTES,
  SALT_BYTES,
  serializeEnvelope,
  WhisperCryptoError,
} from "./index";

// Use a fast test KDF (1024 KiB = 1 MiB, 1 iteration) for rapid unit/property tests,
// plus a dedicated benchmark test using the real 64 MiB default KDF.
const FAST_TEST_KDF = {
  memoryLog2: 10,
  iterations: 1,
  parallelism: 1,
};

describe("Phase 3 — Crypto Core & Envelope", () => {
  it("encrypts and decrypts round-trip with hint and unicode message", async () => {
    const secret = "Meet at 04:30 — 🔐 日本語 / العربية / 🚀";
    const hint = "Check the blue notebook";
    const env = await encryptToEnvelope({
      message: secret,
      password: "CorrectHorseBatteryStaple!2026",
      medium: "image",
      hint,
      kdf: FAST_TEST_KDF,
    });

    const header = await inspectEnvelope(env);
    expect(header.hintPresent).toBe(true);
    expect(header.hint).toBe(hint);
    expect(header.medium).toBe("image");

    const result = await decryptEnvelope(env, "CorrectHorseBatteryStaple!2026");
    expect(result.plaintext).toBe(secret);
    expect(result.header.hint).toBe(hint);
  });

  it("supports empty message and omitted hint", async () => {
    const env = await encryptToEnvelope({
      message: "",
      password: "StrongPassword#99",
      medium: "text",
      kdf: FAST_TEST_KDF,
    });

    const header = await inspectEnvelope(env);
    expect(header.hintPresent).toBe(false);
    expect(header.hint).toBeUndefined();

    const result = await decryptEnvelope(env, "StrongPassword#99");
    expect(result.plaintext).toBe("");
  });

  it("supports maximum hint byte length", async () => {
    const maxHint = "a".repeat(MAX_HINT_BYTES);
    const env = await encryptToEnvelope({
      message: "Payload with max hint",
      password: "Password!123456",
      medium: "audio",
      hint: maxHint,
      kdf: FAST_TEST_KDF,
    });

    const header = await inspectEnvelope(env);
    expect(header.hint).toBe(maxHint);

    const out = await decryptEnvelope(env, "Password!123456");
    expect(out.plaintext).toBe("Payload with max hint");
  });

  it("fails closed with INVALID_PASSWORD on wrong password", async () => {
    const env = await encryptToEnvelope({
      message: "Top secret payload",
      password: "RightPassword!2026",
      medium: "image",
      kdf: FAST_TEST_KDF,
    });

    await expect(decryptEnvelope(env, "WrongPassword!2026")).rejects.toMatchObject({
      name: "WhisperCryptoError",
      code: "INVALID_PASSWORD",
    });
  });

  it("detects bit-flip tampering and fails closed", async () => {
    const env = await encryptToEnvelope({
      message: "Tamper check message",
      password: "SecretPassword!2026",
      medium: "image",
      hint: "Visible hint",
      kdf: FAST_TEST_KDF,
    });

    const tampered = new Uint8Array(env);
    const flipIdx = tampered.length - 10;
    tampered[flipIdx] = (tampered[flipIdx]! ^ 0xff) & 0xff;

    try {
      await decryptEnvelope(tampered, "SecretPassword!2026");
      expect.unreachable("Expected decryption to fail on tampered envelope");
    } catch (err) {
      expect(err).toBeInstanceOf(WhisperCryptoError);
      const code = (err as WhisperCryptoError).code;
      expect(["TAMPERED_PAYLOAD", "INVALID_PASSWORD"]).toContain(code);
    }
  });

  it("rejects truncated, invalid-magic, and unsupported-version envelopes", async () => {
    const env = await encryptToEnvelope({
      message: "Header tests",
      password: "SecretPassword!2026",
      medium: "text",
      kdf: FAST_TEST_KDF,
    });

    const truncated = env.subarray(0, 20);
    expect(() => deserializeEnvelope(truncated)).toThrow(WhisperCryptoError);
    try {
      deserializeEnvelope(truncated);
    } catch (err) {
      expect((err as WhisperCryptoError).code).toBe("CORRUPTED_ENVELOPE");
    }

    const badMagic = new Uint8Array(env);
    badMagic[0] = 0x42;
    try {
      deserializeEnvelope(badMagic);
    } catch (err) {
      expect((err as WhisperCryptoError).code).toBe("CORRUPTED_ENVELOPE");
    }

    const badVersion = new Uint8Array(env);
    badVersion[4] = 0x99;
    try {
      deserializeEnvelope(badVersion);
    } catch (err) {
      expect((err as WhisperCryptoError).code).toBe("UNSUPPORTED_VERSION");
    }
  });

  it("never calls fetch or localStorage during crypto operations", async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("Network call forbidden during crypto");
    });
    const storageGetSpy = vi.fn(() => {
      throw new Error("localStorage access forbidden during crypto");
    });
    const storageSetSpy = vi.fn(() => {
      throw new Error("localStorage write forbidden during crypto");
    });

    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("localStorage", {
      getItem: storageGetSpy,
      setItem: storageSetSpy,
    });

    try {
      const env = await encryptToEnvelope({
        message: "Offline guarantee",
        password: "OfflinePassword!2026",
        medium: "image",
        hint: "Local only",
        kdf: FAST_TEST_KDF,
      });
      const dec = await decryptEnvelope(env, "OfflinePassword!2026");
      expect(dec.plaintext).toBe("Offline guarantee");
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(storageGetSpy).not.toHaveBeenCalled();
      expect(storageSetSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("property-based serialize/deserialize preserves envelope structure", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("image" as const, "audio" as const, "video" as const, "text" as const),
        fc.string({ minLength: 0, maxLength: 60 }).filter((s) => s.trim().length > 0 || s === ""),
        fc.uint8Array({ minLength: 16, maxLength: 128 }),
        (medium, hintCandidate, cipherBody) => {
          const salt = new Uint8Array(SALT_BYTES);
          const nonce = new Uint8Array(NONCE_BYTES);
          salt.fill(0x11);
          nonce.fill(0x22);

          const normalizedHint = hintCandidate.trim();
          const serialized = serializeEnvelope({
            medium,
            kdf: FAST_TEST_KDF,
            salt,
            nonce,
            ...(normalizedHint ? { hint: normalizedHint } : {}),
            ciphertext: cipherBody,
          });

          const parsed = deserializeEnvelope(serialized);
          expect(parsed.medium).toBe(medium);
          expect(parsed.hint).toBe(normalizedHint ? normalizedHint : undefined);
          expect(parsed.ciphertext).toEqual(cipherBody);
        },
      ),
      { numRuns: 50 },
    );
  });

  it("completes default Argon2id (64 MiB) + AES-256-GCM within performance budget", async () => {
    const start = performance.now();
    const env = await encryptToEnvelope({
      message: "Benchmark secret payload",
      password: "BenchmarkPassword!2026",
      medium: "image",
      kdf: DEFAULT_KDF_PARAMS,
    });
    const decrypted = await decryptEnvelope(env, "BenchmarkPassword!2026");
    const elapsedMs = performance.now() - start;

    expect(decrypted.plaintext).toBe("Benchmark secret payload");
    // Generous CI/local ceiling of 10s for two Argon2id 64 MiB derivations
    expect(elapsedMs).toBeLessThan(10_000);
  });
});
