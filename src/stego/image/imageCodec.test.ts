import { describe, expect, it } from "vitest";
import { decryptEnvelope, encryptToEnvelope } from "../../crypto";
import {
  computeImagePsnrDb,
  evaluateImageFormat,
  ImageLsbCodec,
  validateImageDimensions,
  type PixelCarrier,
} from "./index";

const FAST_KDF = {
  memoryLog2: 10,
  iterations: 1,
  parallelism: 1,
};

function createSyntheticImage(width: number, height: number): PixelCarrier {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      data[idx] = (x * 17 + y * 31) & 0xff;
      data[idx + 1] = (x * 53 + y * 13) & 0xff;
      data[idx + 2] = (x * 7 + y * 89) & 0xff;
      data[idx + 3] = 255;
    }
  }
  return { width, height, data };
}

describe("Phase 5 — Image Steganography & Fidelity Gate", () => {
  it("embeds and decrypts round-trip in interleaved mode with PSNR >= 45 dB", async () => {
    const original = createSyntheticImage(160, 120);
    const codec = new ImageLsbCodec();
    const secret = "Hidden image message — 2026";
    const hint = "Look in the pixel LSBs";

    const envelope = await encryptToEnvelope({
      message: secret,
      password: "ImageStegoPassword!2026",
      medium: "image",
      hint,
      kdf: FAST_KDF,
    });

    const stego = await codec.embed(original, envelope, { mode: "interleaved" });
    expect(stego.width).toBe(original.width);
    expect(stego.height).toBe(original.height);

    const psnr = computeImagePsnrDb(original.data, stego.data, stego.width, stego.height);
    expect(psnr).toBeGreaterThanOrEqual(45);

    const detection = await codec.detect(stego);
    expect(detection.detected).toBe(true);
    expect(detection.header?.hint).toBe(hint);

    const extractedEnvelope = await codec.extract(stego);
    const decrypted = await decryptEnvelope(extractedEnvelope, "ImageStegoPassword!2026");
    expect(decrypted.plaintext).toBe(secret);
  });

  it("embeds and decrypts round-trip in adaptive variance mode", async () => {
    const original = createSyntheticImage(180, 140);
    const codec = new ImageLsbCodec();
    const secret = "Adaptive variance embedding test";

    const envelope = await encryptToEnvelope({
      message: secret,
      password: "AdaptivePassword!2026",
      medium: "image",
      kdf: FAST_KDF,
    });

    const stego = await codec.embed(original, envelope, { mode: "adaptive" });
    const psnr = computeImagePsnrDb(original.data, stego.data, stego.width, stego.height);
    expect(psnr).toBeGreaterThanOrEqual(45);

    const extracted = await codec.extract(stego);
    const decrypted = await decryptEnvelope(extracted, "AdaptivePassword!2026");
    expect(decrypted.plaintext).toBe(secret);
  });

  it("returns detected: false on clean image with zero false positives", async () => {
    const clean = createSyntheticImage(128, 128);
    const codec = new ImageLsbCodec();
    const result = await codec.detect(clean);
    expect(result.detected).toBe(false);
  });

  it("enforces format policy and dimension guardrails", () => {
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(evaluateImageFormat(pngHeader).isLosslessCandidate).toBe(true);

    const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const jpegPolicy = evaluateImageFormat(jpegHeader, undefined, false);
    expect(jpegPolicy.requiresConsentOrRejection).toBe(true);
    expect(evaluateImageFormat(jpegHeader, undefined, true).isLosslessCandidate).toBe(true);

    expect(() => validateImageDimensions(8192, 8192)).toThrow(RangeError);
  });
});
