import { describe, expect, it } from "vitest";
import { packVideoFrames, unpackVideoFrames } from "../stego/video";
import {
  detectTextPayload,
  detectWavPayload,
  embedIntoText,
  embedIntoVideoFrames,
  embedIntoWav,
  extractAndDecryptText,
  extractAndDecryptVideoFrames,
  extractAndDecryptWav,
} from "./payloadPipeline";

const FAST_KDF = {
  memoryLog2: 10,
  iterations: 1,
  parallelism: 1,
};

function createTestWavBytes(sampleCount = 4096): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const sampleRate = 22050;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataBytes = sampleCount * blockAlign;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  view.setUint32(0, 0x52494646, false); // "RIFF"
  view.setUint32(4, 36 + dataBytes, true);
  view.setUint32(8, 0x57415645, false); // "WAVE"
  view.setUint32(12, 0x666d7420, false); // "fmt "
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  view.setUint32(36, 0x64617461, false); // "data"
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < sampleCount; i += 1) {
    const sample = Math.round(Math.sin((i / sampleRate) * 440 * Math.PI * 2) * 12000);
    view.setInt16(44 + i * 2, sample, true);
  }

  return new Uint8Array(buffer);
}

describe("End-to-End Pipeline & Codec Polish", () => {
  it("runs text round-trip and fails closed on wrong password", async () => {
    const stegoText = await embedIntoText({
      carrierText: "Public note for testing zero-width carrier capacity.",
      message: "Secret text payload",
      password: "CorrectPassword!2026",
      hint: "Testing hint",
      kdf: FAST_KDF,
    });

    const detected = await detectTextPayload(stegoText);
    expect(detected.detected).toBe(true);
    expect(detected.header?.hint).toBe("Testing hint");

    const ok = await extractAndDecryptText({
      stegoText,
      password: "CorrectPassword!2026",
    });
    expect(ok.plaintext).toBe("Secret text payload");

    await expect(
      extractAndDecryptText({
        stegoText,
        password: "WrongPassword!2026",
      }),
    ).rejects.toThrow();
  });

  it("runs WAV round-trip and rejects tiny zero-capacity carriers", async () => {
    await expect(
      embedIntoWav({
        wavBytes: createTestWavBytes(16),
        message: "Too big for 16 samples",
        password: "AudioPassword!2026",
        kdf: FAST_KDF,
      }),
    ).rejects.toThrow(RangeError);

    const wavOut = await embedIntoWav({
      wavBytes: createTestWavBytes(8192),
      message: "Hidden WAV message",
      password: "AudioPassword!2026",
      kdf: FAST_KDF,
    });

    const detected = await detectWavPayload(wavOut);
    expect(detected.detected).toBe(true);

    const decrypted = await extractAndDecryptWav({
      stegoWavBytes: wavOut,
      password: "AudioPassword!2026",
    });
    expect(decrypted.plaintext).toBe("Hidden WAV message");
  });

  it("packs, unpacks, and decrypts multi-frame video carriers losslessly", async () => {
    const frames = [0, 1, 2, 3].map((f) => {
      const buf = new Uint8ClampedArray(64 * 64 * 4);
      for (let i = 0; i < buf.length; i += 4) {
        buf[i] = (i + f * 11) & 0xff;
        buf[i + 1] = (i * 3 + f * 7) & 0xff;
        buf[i + 2] = (i * 5 + f * 3) & 0xff;
        buf[i + 3] = 255;
      }
      return buf;
    });

    const stego = await embedIntoVideoFrames({
      carrier: { width: 64, height: 64, fps: 24, frames },
      message: "Video export round-trip",
      password: "VideoExport!2026",
      kdf: FAST_KDF,
    });

    const packed = packVideoFrames(stego);
    const unpacked = unpackVideoFrames(packed, 64, 64, 24);
    const decrypted = await extractAndDecryptVideoFrames({
      stegoCarrier: unpacked,
      password: "VideoExport!2026",
    });
    expect(decrypted.plaintext).toBe("Video export round-trip");
  });
});
