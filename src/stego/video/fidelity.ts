import { computeImagePsnrDb } from "../image/fidelity";

export interface VideoContainerPolicyResult {
  readonly requiresConsentOrRejection: boolean;
  readonly reason?: string;
}

export function evaluateVideoContainer(
  bytes: Uint8Array,
  mimeType: string | undefined,
  allowLossyOverride: boolean,
): VideoContainerPolicyResult {
  const normalizedMime = (mimeType ?? "").toLowerCase();
  const hasFtyp =
    bytes.length >= 8 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70;
  const hasWebmEbml =
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3;

  const isCompressedContainer =
    hasFtyp ||
    hasWebmEbml ||
    normalizedMime.includes("mp4") ||
    normalizedMime.includes("webm") ||
    normalizedMime.includes("quicktime") ||
    normalizedMime.includes("avi");

  if (isCompressedContainer && !allowLossyOverride) {
    return {
      requiresConsentOrRejection: true,
      reason:
        "Compressed video containers (MP4/WebM/MOV/AVI) may re-encode frames and corrupt embedded bits without explicit override.",
    };
  }

  return { requiresConsentOrRejection: false };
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
