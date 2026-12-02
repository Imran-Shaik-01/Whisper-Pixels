export function computeAudioPsnrDb(
  originalPcm: Uint8Array,
  modifiedPcm: Uint8Array,
  bitsPerSample: 16 | 24,
): number {
  const bytesPerSample = bitsPerSample / 8;
  const sampleCount = Math.min(
    Math.floor(originalPcm.length / bytesPerSample),
    Math.floor(modifiedPcm.length / bytesPerSample),
  );
  if (sampleCount <= 0) return 0;

  const origView = new DataView(originalPcm.buffer, originalPcm.byteOffset, originalPcm.byteLength);
  const modView = new DataView(modifiedPcm.buffer, modifiedPcm.byteOffset, modifiedPcm.byteLength);

  let squaredErrorSum = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    const offset = i * bytesPerSample;
    let sOrig: number;
    let sMod: number;

    if (bitsPerSample === 16) {
      sOrig = origView.getInt16(offset, true);
      sMod = modView.getInt16(offset, true);
    } else {
      // Sign-extend 24-bit little-endian integer
      const b0 = originalPcm[offset]!;
      const b1 = originalPcm[offset + 1]!;
      const b2 = originalPcm[offset + 2]!;
      const rawOrig = b0 | (b1 << 8) | (b2 << 16);
      sOrig = (rawOrig & 0x800000) !== 0 ? rawOrig | ~0xffffff : rawOrig;

      const m0 = modifiedPcm[offset]!;
      const m1 = modifiedPcm[offset + 1]!;
      const m2 = modifiedPcm[offset + 2]!;
      const rawMod = m0 | (m1 << 8) | (m2 << 16);
      sMod = (rawMod & 0x800000) !== 0 ? rawMod | ~0xffffff : rawMod;
    }

    const diff = sOrig - sMod;
    squaredErrorSum += diff * diff;
  }

  const mse = squaredErrorSum / sampleCount;
  if (mse === 0) {
    return Number.POSITIVE_INFINITY;
  }

  const maxAmplitude = bitsPerSample === 16 ? 32767 : 8388607;
  return 10 * Math.log10((maxAmplitude * maxAmplitude) / mse);
}
