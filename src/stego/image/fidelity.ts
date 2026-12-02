export function computeImagePsnrDb(
  original: Uint8ClampedArray,
  modified: Uint8ClampedArray,
  width: number,
  height: number,
): number {
  const pixelCount = width * height;
  if (pixelCount <= 0 || original.length < pixelCount * 4 || modified.length < pixelCount * 4) {
    return 0;
  }

  let squaredErrorSum = 0;
  // Measure across R, G, B channels (3 channels per pixel)
  for (let i = 0; i < pixelCount; i += 1) {
    const base = i * 4;
    const dR = original[base]! - modified[base]!;
    const dG = original[base + 1]! - modified[base + 1]!;
    const dB = original[base + 2]! - modified[base + 2]!;
    squaredErrorSum += dR * dR + dG * dG + dB * dB;
  }

  const mse = squaredErrorSum / (pixelCount * 3);
  if (mse === 0) {
    return Number.POSITIVE_INFINITY;
  }

  const maxPixelVal = 255;
  return 10 * Math.log10((maxPixelVal * maxPixelVal) / mse);
}
