import { computeImagePsnrDb } from "../image/fidelity";
import { sniffVideoContainer } from "./frameCodec";

export interface VideoContainerPolicyResult {
  readonly supported: boolean;
  readonly reason?: string;
}

export function evaluateVideoContainer(
  bytes: Uint8Array,
  mimeType: string | undefined,
): VideoContainerPolicyResult {
  const container = sniffVideoContainer(bytes, mimeType);
  const format = container === "unknown" ? "This video format" : `${container.toUpperCase()} video`;
  return {
    supported: false,
    reason: `${format} cannot currently be exported in its original format while preserving the hidden message. Choose an image, WAV, or text file instead.`,
  };
}

export function computeVideoMeanPsnrDb(
  originalFrames: readonly Uint8ClampedArray[],
  modifiedFrames: readonly Uint8ClampedArray[],
  width: number,
  height: number,
): number {
  const frameCount = Math.min(originalFrames.length, modifiedFrames.length);
  if (frameCount <= 0) return 0;

  let psnrSum = 0;
  let finiteCount = 0;

  for (let i = 0; i < frameCount; i += 1) {
    const framePsnr = computeImagePsnrDb(originalFrames[i]!, modifiedFrames[i]!, width, height);
    if (Number.isFinite(framePsnr)) {
      psnrSum += framePsnr;
      finiteCount += 1;
    }
  }

  if (finiteCount === 0) {
    return Number.POSITIVE_INFINITY;
  }

  return psnrSum / finiteCount;
}
