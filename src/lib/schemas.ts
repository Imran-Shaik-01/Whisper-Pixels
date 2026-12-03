import { z } from "zod";

export const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB UI guardrail for Phase 2 shell

export const encryptFormSchema = z.object({
  medium: z.enum(["image", "audio", "video", "text"]),
  message: z
    .string()
    .trim()
    .min(1, "Enter a secret message to embed.")
    .max(50_000, "Message exceeds maximum length for this carrier."),
  password: z.string().min(1, "Enter a password.").max(256, "Password is too long."),
  hint: z.string().max(200, "Hint must be 200 characters or fewer.").optional(),
});

export type EncryptFormValues = z.infer<typeof encryptFormSchema>;

export const decryptPasswordSchema = z.object({
  password: z.string().min(1, "Enter the password to decrypt."),
});

export type DecryptPasswordValues = z.infer<typeof decryptPasswordSchema>;

export function validateCarrierFile(
  file: File,
  medium: "image" | "audio" | "video" | "text",
): { ok: true; warning?: string } | { ok: false; error: string } {
  if (file.size === 0) {
    return { ok: false, error: "Selected file is empty (0 bytes)." };
  }
  if (file.size > MAX_FILE_BYTES) {
    return {
      ok: false,
      error: `File exceeds the ${(MAX_FILE_BYTES / (1024 * 1024)).toFixed(0)} MB UI preview limit.`,
    };
  }

  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();

  if (medium === "image") {
    const validExt = /\.(png|bmp|webp|jpe?g)$/.test(name);
    const validMime = mime.startsWith("image/") || mime === "";
    if (!validExt || !validMime) {
      return { ok: false, error: "Expected an image file (PNG, BMP, WebP, or JPEG)." };
    }
    if (/\.jpe?g$/.test(name) || mime === "image/jpeg") {
      return {
        ok: true,
        warning:
          "JPEG is lossy; re-encoding can corrupt hidden bits. Lossless formats (PNG/BMP) are recommended.",
      };
    }
  }

  if (medium === "audio") {
    const validExt = /\.(wav|mp3|aac|ogg)$/.test(name);
    const validMime = mime.startsWith("audio/") || mime === "";
    if (!validExt || !validMime) {
      return { ok: false, error: "Expected an audio file (WAV recommended; MP3/AAC/OGG warn)." };
    }
    if (!name.endsWith(".wav")) {
      return {
        ok: true,
        warning:
          "Lossy audio formats (MP3/AAC/OGG) may alter samples. PCM WAV is recommended for lossless embedding.",
      };
    }
  }

  if (medium === "video") {
    const validExt = /\.(mp4|webm|mov|avi)$/.test(name);
    const validMime = mime.startsWith("video/") || mime === "";
    if (!validExt || !validMime) {
      return { ok: false, error: "Expected a supported video container (MP4, WebM, MOV, AVI)." };
    }
    return {
      ok: true,
      warning:
        "Video steganography is gated behind a lossless fidelity spike and may be rejected or require lossless conversion.",
    };
  }

  if (medium === "text") {
    const validExt = /\.(txt|md|markdown)$/.test(name);
    const validMime = mime.startsWith("text/") || mime === "";
    if (!validExt || !validMime) {
      return { ok: false, error: "Expected a plain text (.txt) or Markdown (.md) file." };
    }
    return {
      ok: true,
      warning:
        "Zero-width characters can be stripped by some editors, chat apps, or copy-paste pipelines.",
    };
  }

  return { ok: true };
}
