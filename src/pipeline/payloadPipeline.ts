import {
  decryptEnvelope,
  encryptToEnvelope,
  type DecryptMessageResult,
  type KdfParams,
} from "../crypto";
import { buildWavBytes, parseWavBytes, WavLsbCodec } from "../stego/audio";
import { ZeroWidthTextCodec, type DetectionResult, type EmbedOptions } from "../stego";
import { VideoFrameLsbCodec, type VideoFrameCarrier } from "../stego/video";

export interface EmbedTextPipelineInput {
  readonly carrierText: string;
  readonly message: string;
  readonly password: string;
  readonly hint?: string;
  readonly kdf?: KdfParams;
  readonly options?: EmbedOptions;
}

export interface ExtractAndDecryptTextInput {
  readonly stegoText: string;
  readonly password: string;
  readonly options?: EmbedOptions;
}

export interface EmbedWavPipelineInput {
  readonly wavBytes: Uint8Array;
  readonly message: string;
  readonly password: string;
  readonly hint?: string;
  readonly kdf?: KdfParams;
  readonly options?: EmbedOptions;
}

export interface ExtractAndDecryptWavInput {
  readonly stegoWavBytes: Uint8Array;
  readonly password: string;
  readonly options?: EmbedOptions;
}

export interface EmbedVideoFramesPipelineInput {
  readonly carrier: VideoFrameCarrier;
  readonly message: string;
  readonly password: string;
  readonly hint?: string;
  readonly kdf?: KdfParams;
  readonly options?: EmbedOptions;
}

export interface ExtractAndDecryptVideoFramesInput {
  readonly stegoCarrier: VideoFrameCarrier;
  readonly password: string;
  readonly options?: EmbedOptions;
}

const defaultTextCodec = new ZeroWidthTextCodec();
const defaultWavCodec = new WavLsbCodec();
const defaultVideoCodec = new VideoFrameLsbCodec();

export async function embedIntoText(
  input: EmbedTextPipelineInput,
  codec: ZeroWidthTextCodec = defaultTextCodec,
): Promise<string> {
  if (input.options?.signal?.aborted) {
    throw new DOMException("Operation cancelled", "AbortError");
  }

  const maxBytes = codec.capacity(input.carrierText);
  if (maxBytes <= 0) {
    throw new RangeError("Text carrier has zero available capacity.");
  }

  input.options?.onProgress?.(10, "Deriving key and encrypting message");
  const envelope = await encryptToEnvelope({
    message: input.message,
    password: input.password,
    medium: "text",
    ...(input.hint !== undefined ? { hint: input.hint } : {}),
    ...(input.kdf !== undefined ? { kdf: input.kdf } : {}),
  });

  if (envelope.length > maxBytes) {
    throw new RangeError(
      `Encrypted envelope (${envelope.length} bytes) exceeds carrier capacity (${maxBytes} bytes).`,
    );
  }

  input.options?.onProgress?.(65, "Embedding envelope into text carrier");
  return codec.embed(input.carrierText, envelope, {
    ...(input.options?.signal !== undefined ? { signal: input.options.signal } : {}),
    ...(input.options?.onProgress !== undefined
      ? {
          onProgress: (pct, stage) => {
            const scaled = 65 + Math.round((pct / 100) * 35);
            input.options?.onProgress?.(scaled, stage);
          },
        }
      : {}),
  });
}

export async function detectTextPayload(
  carrierText: string,
  codec: ZeroWidthTextCodec = defaultTextCodec,
): Promise<DetectionResult> {
  return codec.detect(carrierText);
}

export async function extractAndDecryptText(
  input: ExtractAndDecryptTextInput,
  codec: ZeroWidthTextCodec = defaultTextCodec,
): Promise<DecryptMessageResult> {
  if (input.options?.signal?.aborted) {
    throw new DOMException("Operation cancelled", "AbortError");
  }

  input.options?.onProgress?.(20, "Extracting zero-width payload envelope");
  const envelope = await codec.extract(input.stegoText, {
    ...(input.options?.signal !== undefined ? { signal: input.options.signal } : {}),
  });

  if (input.options?.signal?.aborted) {
    throw new DOMException("Operation cancelled", "AbortError");
  }

  input.options?.onProgress?.(60, "Verifying authentication tag and decrypting");
  const decrypted = await decryptEnvelope(envelope, input.password);
  input.options?.onProgress?.(100, "Decryption complete");
  return decrypted;
}

export async function embedIntoWav(
  input: EmbedWavPipelineInput,
  codec: WavLsbCodec = defaultWavCodec,
): Promise<Uint8Array> {
  if (input.options?.signal?.aborted) {
    throw new DOMException("Operation cancelled", "AbortError");
  }

  const parsed = parseWavBytes(input.wavBytes);
  const maxBytes = codec.capacity(parsed);
  if (maxBytes <= 0) {
    throw new RangeError("WAV carrier has zero available sample capacity.");
  }

  input.options?.onProgress?.(10, "Deriving key and encrypting message");
  const envelope = await encryptToEnvelope({
    message: input.message,
    password: input.password,
    medium: "audio",
    ...(input.hint !== undefined ? { hint: input.hint } : {}),
    ...(input.kdf !== undefined ? { kdf: input.kdf } : {}),
  });

  if (envelope.length > maxBytes) {
    throw new RangeError(
      `Encrypted envelope (${envelope.length} bytes) exceeds WAV capacity (${maxBytes} bytes).`,
    );
  }

  input.options?.onProgress?.(60, "Embedding envelope into PCM sample LSBs");
  const updatedCarrier = await codec.embed(parsed, envelope, {
    ...(input.options?.signal !== undefined ? { signal: input.options.signal } : {}),
    ...(input.options?.onProgress !== undefined
      ? {
          onProgress: (pct, stage) => {
            const scaled = 60 + Math.round((pct / 100) * 35);
            input.options?.onProgress?.(scaled, stage);
          },
        }
      : {}),
  });

  input.options?.onProgress?.(98, "Assembling WAV container");
  const wavOut = buildWavBytes(updatedCarrier, updatedCarrier.pcmData);
  input.options?.onProgress?.(100, "WAV embedding complete");
  return wavOut;
}

export async function detectWavPayload(
  wavBytes: Uint8Array,
  codec: WavLsbCodec = defaultWavCodec,
): Promise<DetectionResult> {
  try {
    const parsed = parseWavBytes(wavBytes);
    return codec.detect(parsed);
  } catch (err) {
    return {
      detected: false,
      reason: err instanceof Error ? err.message : "Invalid WAV container.",
    };
  }
}

export async function extractAndDecryptWav(
  input: ExtractAndDecryptWavInput,
  codec: WavLsbCodec = defaultWavCodec,
): Promise<DecryptMessageResult> {
  if (input.options?.signal?.aborted) {
    throw new DOMException("Operation cancelled", "AbortError");
  }

  const parsed = parseWavBytes(input.stegoWavBytes);
  input.options?.onProgress?.(20, "Extracting payload envelope from WAV samples");
  const envelope = await codec.extract(parsed, {
    ...(input.options?.signal !== undefined ? { signal: input.options.signal } : {}),
  });

  if (input.options?.signal?.aborted) {
    throw new DOMException("Operation cancelled", "AbortError");
  }

  input.options?.onProgress?.(60, "Verifying authentication tag and decrypting");
  const decrypted = await decryptEnvelope(envelope, input.password);
  input.options?.onProgress?.(100, "Decryption complete");
  return decrypted;
}

export async function embedIntoVideoFrames(
  input: EmbedVideoFramesPipelineInput,
  codec: VideoFrameLsbCodec = defaultVideoCodec,
): Promise<VideoFrameCarrier> {
  if (input.options?.signal?.aborted) {
    throw new DOMException("Operation cancelled", "AbortError");
  }

  const maxBytes = codec.capacity(input.carrier);
  if (maxBytes <= 0) {
    throw new RangeError("Video frame carrier has zero available capacity.");
  }

  input.options?.onProgress?.(10, "Deriving key and encrypting message");
  const envelope = await encryptToEnvelope({
    message: input.message,
    password: input.password,
    medium: "video",
    ...(input.hint !== undefined ? { hint: input.hint } : {}),
    ...(input.kdf !== undefined ? { kdf: input.kdf } : {}),
  });

  if (envelope.length > maxBytes) {
    throw new RangeError(
      `Encrypted envelope (${envelope.length} bytes) exceeds video capacity (${maxBytes} bytes).`,
    );
  }

  input.options?.onProgress?.(60, "Embedding envelope across video frames");
  return codec.embed(input.carrier, envelope, {
    ...(input.options?.signal !== undefined ? { signal: input.options.signal } : {}),
    ...(input.options?.onProgress !== undefined
      ? {
          onProgress: (pct, stage) => {
            const scaled = 60 + Math.round((pct / 100) * 40);
            input.options?.onProgress?.(scaled, stage);
          },
        }
      : {}),
  });
}

export async function detectVideoFramesPayload(
  carrier: VideoFrameCarrier,
  codec: VideoFrameLsbCodec = defaultVideoCodec,
): Promise<DetectionResult> {
  try {
    return codec.detect(carrier);
  } catch (err) {
    return {
      detected: false,
      reason: err instanceof Error ? err.message : "Invalid video frame carrier.",
    };
  }
}

export async function extractAndDecryptVideoFrames(
  input: ExtractAndDecryptVideoFramesInput,
  codec: VideoFrameLsbCodec = defaultVideoCodec,
): Promise<DecryptMessageResult> {
  if (input.options?.signal?.aborted) {
    throw new DOMException("Operation cancelled", "AbortError");
  }

  input.options?.onProgress?.(20, "Extracting payload envelope from video frames");
  const envelope = await codec.extract(input.stegoCarrier, {
    ...(input.options?.signal !== undefined ? { signal: input.options.signal } : {}),
  });

  if (input.options?.signal?.aborted) {
    throw new DOMException("Operation cancelled", "AbortError");
  }

  input.options?.onProgress?.(60, "Verifying authentication tag and decrypting");
  const decrypted = await decryptEnvelope(envelope, input.password);
  input.options?.onProgress?.(100, "Decryption complete");
  return decrypted;
}
