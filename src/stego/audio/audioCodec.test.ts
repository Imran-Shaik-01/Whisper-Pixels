import { describe, expect, it } from "vitest";
import {
  detectWavPayload,
  embedIntoWav,
  extractAndDecryptWav,
} from "../../pipeline/payloadPipeline";
import { buildWavBytes, computeAudioPsnrDb, evaluateAudioFormat, parseWavBytes } from "./index";

const FAST_KDF = {
  memoryLog2: 10,
  iterations: 1,
  parallelism: 1,
};

function createSyntheticWav(
  sampleCount: number,
  bitsPerSample: 16 | 24,
  numChannels = 1,
): Uint8Array {
  const bytesPerSample = bitsPerSample / 8;
  const dataSize = sampleCount * numChannels * bytesPerSample;
  const headerSize = 44;
  const out = new Uint8Array(headerSize + dataSize);
  const view = new DataView(out.buffer);

  // "RIFF"
  out.set([0x52, 0x49, 0x46, 0x46], 0);
  view.setUint32(4, 36 + dataSize, true);
  // "WAVE"
  out.set([0x57, 0x41, 0x56, 0x45], 8);
  // "fmt "
  out.set([0x66, 0x6d, 0x74, 0x20], 12);
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, 44100, true);
  view.setUint32(28, 44100 * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, bitsPerSample, true);
  // "data"
  out.set([0x64, 0x61, 0x74, 0x61], 36);
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < sampleCount * numChannels; i += 1) {
    const wave = Math.sin((i * 2 * Math.PI) / 64);
    const offset = headerSize + i * bytesPerSample;
    if (bitsPerSample === 16) {
      const val = Math.round(wave * 12000);
      view.setInt16(offset, val, true);
    } else {
      const val = Math.round(wave * 2_000_000);
      out[offset] = val & 0xff;
      out[offset + 1] = (val >>> 8) & 0xff;
      out[offset + 2] = (val >>> 16) & 0xff;
    }
  }

  return out;
}

describe("Phase 6 — Audio (PCM WAV) Steganography", () => {
  it("embeds, detects hint, and decrypts round-trip in 16-bit PCM WAV with high PSNR", async () => {
    const originalWav = createSyntheticWav(12_000, 16, 1);
    const secret = "Audio channel payload — 16-bit WAV";
    const hint = "Check the 44.1kHz mono track";

    const stegoWav = await embedIntoWav({
      wavBytes: originalWav,
      message: secret,
      password: "WavPassword!2026",
      hint,
      kdf: FAST_KDF,
    });

    expect(stegoWav.length).toBe(originalWav.length);

    const origParsed = parseWavBytes(originalWav);
    const stegoParsed = parseWavBytes(stegoWav);
    const psnr = computeAudioPsnrDb(origParsed.pcmData, stegoParsed.pcmData, 16);
    expect(psnr).toBeGreaterThanOrEqual(65);

    const detection = await detectWavPayload(stegoWav);
    expect(detection.detected).toBe(true);
    expect(detection.header?.hint).toBe(hint);
    expect(detection.header?.medium).toBe("audio");

    const decrypted = await extractAndDecryptWav({
      stegoWavBytes: stegoWav,
      password: "WavPassword!2026",
    });
    expect(decrypted.plaintext).toBe(secret);
  });

  it("embeds and decrypts round-trip in 24-bit stereo PCM WAV", async () => {
    const originalWav = createSyntheticWav(8_000, 24, 2);
    const secret = "24-bit stereo WAV secret payload";

    const stegoWav = await embedIntoWav({
      wavBytes: originalWav,
      message: secret,
      password: "Wav24Password!2026",
      kdf: FAST_KDF,
    });

    const rebuilt = buildWavBytes(parseWavBytes(stegoWav), parseWavBytes(stegoWav).pcmData);
    const decrypted = await extractAndDecryptWav({
      stegoWavBytes: rebuilt,
      password: "Wav24Password!2026",
    });
    expect(decrypted.plaintext).toBe(secret);
  });

  it("returns detected: false on clean WAV without false positives", async () => {
    const cleanWav = createSyntheticWav(4_000, 16, 1);
    const detection = await detectWavPayload(cleanWav);
    expect(detection.detected).toBe(false);
  });

  it("enforces lossy format policy guards", () => {
    const mp3Header = new Uint8Array([0xff, 0xfb, 0x90, 0x00]);
    expect(evaluateAudioFormat(mp3Header, undefined, false).requiresConsentOrRejection).toBe(true);
    expect(evaluateAudioFormat(mp3Header, undefined, true).requiresConsentOrRejection).toBe(false);
  });
});
