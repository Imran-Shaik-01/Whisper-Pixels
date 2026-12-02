export type ImageFormatKind = "png" | "bmp" | "webp" | "jpeg" | "unknown";

export interface ImageFormatCheck {
  readonly format: ImageFormatKind;
  readonly isLosslessCandidate: boolean;
  readonly requiresConsentOrRejection: boolean;
  readonly reason?: string;
}

export const MAX_IMAGE_WIDTH = 4096;
export const MAX_IMAGE_HEIGHT = 4096;
export const MAX_IMAGE_PIXELS = 12_000_000;

export function sniffImageFormat(bytes: Uint8Array, mimeType?: string): ImageFormatKind {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }

  // BMP: 42 4D ("BM")
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return "bmp";
  }

  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }

  const normalizedMime = (mimeType ?? "").toLowerCase();
  if (normalizedMime === "image/png") return "png";
  if (normalizedMime === "image/bmp") return "bmp";
  if (normalizedMime === "image/webp") return "webp";
  if (normalizedMime === "image/jpeg" || normalizedMime === "image/jpg") return "jpeg";

  return "unknown";
}

export function evaluateImageFormat(
  bytes: Uint8Array,
  mimeType?: string,
  allowLosslessConversion = false,
): ImageFormatCheck {
  const format = sniffImageFormat(bytes, mimeType);

  if (format === "png" || format === "bmp") {
    return {
      format,
      isLosslessCandidate: true,
      requiresConsentOrRejection: false,
    };
  }

  if (format === "webp") {
    // VP8L chunk indicates lossless WebP; VP8 indicates lossy WebP
    const chunkTag =
      bytes.length >= 16 ? String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!) : "";
    if (chunkTag === "VP8L") {
      return {
        format: "webp",
        isLosslessCandidate: true,
        requiresConsentOrRejection: false,
      };
    }
    return {
      format: "webp",
      isLosslessCandidate: allowLosslessConversion,
      requiresConsentOrRejection: !allowLosslessConversion,
      reason:
        "WebP stream appears lossy (VP8/VP8X). Re-encoding may alter LSBs unless converted to lossless PNG.",
    };
  }

  if (format === "jpeg") {
    return {
      format: "jpeg",
      isLosslessCandidate: allowLosslessConversion,
      requiresConsentOrRejection: !allowLosslessConversion,
      reason:
        "JPEG uses lossy DCT compression that can corrupt spatial LSBs. Convert to lossless PNG with explicit consent or reject.",
    };
  }

  return {
    format: "unknown",
    isLosslessCandidate: false,
    requiresConsentOrRejection: true,
    reason: "Unsupported or unrecognized image format.",
  };
}

export function validateImageDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError("Image width and height must be positive integers.");
  }
  if (width > MAX_IMAGE_WIDTH || height > MAX_IMAGE_HEIGHT) {
    throw new RangeError(
      `Image dimensions (${width}x${height}) exceed maximum allowed (${MAX_IMAGE_WIDTH}x${MAX_IMAGE_HEIGHT}).`,
    );
  }
  if (width * height > MAX_IMAGE_PIXELS) {
    throw new RangeError(
      `Image pixel count (${width * height}) exceeds maximum allowed (${MAX_IMAGE_PIXELS}).`,
    );
  }
}
