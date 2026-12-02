import type { VideoFrameCarrier } from "./frameCodec";

export interface UnpackedVideoFrames extends VideoFrameCarrier {
  readonly bytesPerFrame: number;
}

export function packVideoFrames(carrier: VideoFrameCarrier): Uint8Array {
  if (carrier.frames.length === 0) {
    throw new RangeError("Cannot pack an empty video frame sequence.");
  }
  const expectedBytes = carrier.width * carrier.height * 4;
  const totalBytes = expectedBytes * carrier.frames.length;
  const out = new Uint8Array(totalBytes);

  let offset = 0;
  for (const frame of carrier.frames) {
    if (frame.length !== expectedBytes) {
      throw new RangeError(
        `Frame length (${frame.length}) does not match expected RGBA size (${expectedBytes}).`,
      );
    }
    out.set(frame, offset);
    offset += expectedBytes;
  }
  return out;
}

export function unpackVideoFrames(
  packedBytes: Uint8Array,
  width: number,
  height: number,
  fps: number,
): UnpackedVideoFrames {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new RangeError("Frame width and height must be positive integers.");
  }
  const bytesPerFrame = width * height * 4;
  if (packedBytes.length === 0 || packedBytes.length % bytesPerFrame !== 0) {
    throw new RangeError(
      `Packed buffer length (${packedBytes.length}) is not a positive multiple of frame size (${bytesPerFrame}).`,
    );
  }

  const frameCount = packedBytes.length / bytesPerFrame;
  const frames: Uint8ClampedArray[] = [];
  for (let i = 0; i < frameCount; i += 1) {
    const start = i * bytesPerFrame;
    frames.push(new Uint8ClampedArray(packedBytes.subarray(start, start + bytesPerFrame)));
  }

  return {
    width,
    height,
    fps,
    bytesPerFrame,
    frames,
  };
}
