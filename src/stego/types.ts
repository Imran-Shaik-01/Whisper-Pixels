import type { ParsedEnvelopeHeader } from "../crypto";

export type StegoMedium = "image" | "audio" | "video" | "text";

export interface EmbedOptions {
  readonly signal?: AbortSignal;
  readonly onProgress?: (percent: number, stage: string) => void;
}

export interface DetectionResult {
  readonly detected: boolean;
  readonly header?: ParsedEnvelopeHeader;
  readonly reason?: string;
}

export interface StegoCodec<TCarrier = Uint8Array> {
  readonly medium: StegoMedium;
  capacity(carrier: TCarrier): number; // usable payload bytes
  embed(carrier: TCarrier, envelope: Uint8Array, options?: EmbedOptions): Promise<TCarrier>;
  detect(carrier: TCarrier): Promise<DetectionResult>;
  extract(carrier: TCarrier, options?: EmbedOptions): Promise<Uint8Array>;
}
