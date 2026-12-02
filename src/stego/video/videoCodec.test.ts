import { describe, expect, it } from "vitest";
import {
  detectVideoFramesPayload,
  embedIntoVideoFrames,
  extractAndDecryptVideoFrames,
} from "../../pipeline/payloadPipeline";
import {
  computeVideoMeanPsnrDb,
  evaluateVideoContainer,
  validateVideoCarrier,
  type VideoFrameCarrier,
} from "./index";

const FAST_KDF = {
  memoryLog2: 10,
  iterations: 1,
  parallelism: 1,
};

function createSyntheticVideoFrames(
  width: number,
  height: number,
  fps: number,
  frameCount: number,
): VideoFrameCarrier {
  const frames: Uint8ClampedArray[] = [];
  for (let f = 0; f < frameCount; f += 1) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        data[idx] = (x * 13 + y * 29 + f * 7) & 0xff;
        data[idx + 1] = (x * 41 + y * 11 + f * 5) & 0xff;
        data[idx + 2] = (x * 19 + y * 59 + f * 3) & 0xff;
        data[idx + 3] = 255;
      }
    }
    frames.push(data);
  }
  return { width, height, fps, frames };
}

describe("Phase 7 — Video Frame Steganography", () => {
  it("embeds, detects hint, and decrypts round-trip across raw video frames", async () => {
    const carrier = createSyntheticVideoFrames(96, 72, 24, 6);
    const secret = "Multi-frame video payload — 2026";
    const hint = "Check the 24fps frame stream";

    const stego = await embedIntoVideoFrames({
      carrier,
      message: secret,
      password: "VideoPassword!2026",
      hint,
      kdf: FAST_KDF,
    });

    expect(stego.frames.length).toBe(carrier.frames.length);
    const meanPsnr = computeVideoMeanPsnrDb(
      carrier.frames,
      stego.frames,
      carrier.width,
      carrier.height,
    );
    expect(meanPsnr).toBeGreaterThanOrEqual(45);

    const detection = await detectVideoFramesPayload(stego);
    expect(detection.detected).toBe(true);
    expect(detection.header?.hint).toBe(hint);
    expect(detection.header?.medium).toBe("video");

    const decrypted = await extractAndDecryptVideoFrames({
      stegoCarrier: stego,
      password: "VideoPassword!2026",
    });
    expect(decrypted.plaintext).toBe(secret);
  });

  it("returns detected: false on clean frame sequence", async () => {
    const clean = createSyntheticVideoFrames(64, 64, 30, 3);
    const detection = await detectVideoFramesPayload(clean);
    expect(detection.detected).toBe(false);
  });

  it("enforces container policy and frame/pixel guardrails", () => {
    // MP4 'ftyp' header
    const mp4Bytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    expect(evaluateVideoContainer(mp4Bytes, undefined, false).requiresConsentOrRejection).toBe(
      true,
    );
    expect(evaluateVideoContainer(mp4Bytes, undefined, true).requiresConsentOrRejection).toBe(
      false,
    );

    expect(() =>
      validateVideoCarrier({
        width: 128,
        height: 128,
        fps: 30,
        frames: [],
      }),
    ).toThrow(RangeError);
  });
});
