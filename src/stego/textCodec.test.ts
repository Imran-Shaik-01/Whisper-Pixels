import { describe, expect, it } from "vitest";
import {
  detectTextPayload,
  embedIntoText,
  extractAndDecryptText,
} from "../pipeline/payloadPipeline";
import { ZeroWidthTextCodec } from "./zeroWidthTextCodec";

const FAST_KDF = {
  memoryLog2: 10,
  iterations: 1,
  parallelism: 1,
};

function removeZeroWidthChars(input: string): string {
  const zeroWidthCodes = new Set([0x200b, 0x200c, 0x200d, 0xfeff]);
  return Array.from(input)
    .filter((ch) => !zeroWidthCodes.has(ch.charCodeAt(0)))
    .join("");
}

describe("Phase 4 — Zero-Width Text Codec & Payload Pipeline", () => {
  it("embeds, detects hint without password, and decrypts message round-trip", async () => {
    const carrier = "Hello team, please review the updated notes for today's sync.";
    const secret = "Launch window is 21:00 UTC — keep channel quiet.";
    const hint = "Look at the timezone in the message";

    const stegoText = await embedIntoText({
      carrierText: carrier,
      message: secret,
      password: "TextCodecPassword!2026",
      hint,
      kdf: FAST_KDF,
      options: {
        onProgress: (pct) => {
          expect(pct).toBeGreaterThanOrEqual(0);
          expect(pct).toBeLessThanOrEqual(100);
        },
      },
    });

    expect(stegoText).not.toBe(carrier);
    // Visible carrier characters remain intact with zero-width stream embedded
    expect(removeZeroWidthChars(stegoText)).toBe(carrier);

    // Header-only detection reveals hint without password
    const detection = await detectTextPayload(stegoText);
    expect(detection.detected).toBe(true);
    expect(detection.header?.hint).toBe(hint);
    expect(detection.header?.medium).toBe("text");

    // Full extraction + decryption recovers exact plaintext
    const decrypted = await extractAndDecryptText({
      stegoText,
      password: "TextCodecPassword!2026",
    });
    expect(decrypted.plaintext).toBe(secret);
    expect(decrypted.header.hint).toBe(hint);
  });

  it("returns detected: false on clean text with zero false positives", async () => {
    const clean = "Just an ordinary paragraph with punctuation, numbers 12345, and unicode café.";
    const result = await detectTextPayload(clean);
    expect(result.detected).toBe(false);
  });

  it("fails closed on wrong password after extracting zero-width payload", async () => {
    const stegoText = await embedIntoText({
      carrierText: "Carrier paragraph for wrong password check.",
      message: "Top secret text message",
      password: "RightTextPassword!2026",
      kdf: FAST_KDF,
    });

    await expect(
      extractAndDecryptText({
        stegoText,
        password: "WrongTextPassword!2026",
      }),
    ).rejects.toThrow();
  });

  it("supports cancellation via AbortSignal", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      embedIntoText({
        carrierText: "Carrier text",
        message: "Cancelled message",
        password: "Password!2026",
        kdf: FAST_KDF,
        options: { signal: controller.signal },
      }),
    ).rejects.toThrow(/cancelled/i);
  });

  it("enforces capacity bounds in ZeroWidthTextCodec", async () => {
    const codec = new ZeroWidthTextCodec();
    const oversized = new Uint8Array(codec.capacity("hi") + 1);
    await expect(codec.embed("hi", oversized)).rejects.toThrow(RangeError);
  });
});
