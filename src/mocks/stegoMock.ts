// PHASE 2 MOCK ONLY: Isolated UI placeholder pipeline.
// Will be replaced by real Web Worker + Crypto + Stego codecs in Phases 3–5.

import type { TimelineStep } from "../components/ui/progress-timeline";

export type CarrierMedium = "image" | "audio" | "video" | "text";

export interface MockEncodeRequest {
  medium: CarrierMedium;
  fileName: string;
  fileSize: number;
  message: string;
  hint?: string;
}

export interface MockDecodeResult {
  hasPayload: boolean;
  hint?: string;
  sampleMessage: string;
  medium: CarrierMedium;
}

export const INITIAL_ENCODE_STEPS: readonly TimelineStep[] = [
  {
    id: "validate",
    title: "Validate carrier & capacity (Mock)",
    detail: "Checking format fidelity and payload size limits",
    status: "pending",
  },
  {
    id: "kdf",
    title: "Derive session key locally (Mock)",
    detail: "Memory-hard KDF placeholder — no data leaves browser",
    status: "pending",
  },
  {
    id: "embed",
    title: "Weave envelope into carrier bits (Mock)",
    detail: "Preserving original dimensions and filename",
    status: "pending",
  },
];

export const INITIAL_DECRYPT_STEPS: readonly TimelineStep[] = [
  {
    id: "scan",
    title: "Scan header & detect envelope (Mock)",
    detail: "Reading public header and optional hint",
    status: "pending",
  },
  {
    id: "decrypt",
    title: "Verify tag & decrypt payload (Mock)",
    detail: "Authenticated decryption placeholder",
    status: "pending",
  },
];

export function buildMockDecodeResult(fileName: string): MockDecodeResult {
  const lower = fileName.toLowerCase();
  if (lower.includes("clean") || lower.includes("plain")) {
    return {
      hasPayload: false,
      sampleMessage: "",
      medium: "image",
    };
  }

  const medium: CarrierMedium = lower.endsWith(".wav")
    ? "audio"
    : lower.endsWith(".mp4") || lower.endsWith(".webm")
      ? "video"
      : lower.endsWith(".txt") || lower.endsWith(".md")
        ? "text"
        : "image";

  return {
    hasPayload: true,
    hint: "Mock hint: Check the second shelf at noon.",
    sampleMessage:
      "[Mock Decrypted Preview] Real AES-256-GCM + Argon2id decryption arrives in Phase 3.",
    medium,
  };
}
