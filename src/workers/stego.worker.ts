/// <reference lib="webworker" />

import { WhisperCryptoError } from "../crypto";
import {
  detectTextPayload,
  detectWavPayload,
  embedIntoText,
  embedIntoWav,
  extractAndDecryptText,
  extractAndDecryptWav,
} from "../pipeline/payloadPipeline";
import type { WorkerRequest, WorkerResponse } from "./protocol";

const workerScope = self as DedicatedWorkerGlobalScope;

function toTransferableArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function postReply(msg: WorkerResponse, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    workerScope.postMessage(msg, transfer);
  } else {
    workerScope.postMessage(msg);
  }
}

workerScope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  if (!req || typeof req !== "object" || typeof req.id !== "string") {
    return;
  }

  try {
    if (req.type === "TEXT_EMBED") {
      const stegoText = await embedIntoText({
        carrierText: req.carrierText,
        message: req.message,
        password: req.password,
        ...(req.hint !== undefined ? { hint: req.hint } : {}),
        ...(req.kdf !== undefined ? { kdf: req.kdf } : {}),
        options: {
          onProgress: (percent, stage) => {
            postReply({ id: req.id, kind: "progress", percent, stage });
          },
        },
      });
      postReply({ id: req.id, kind: "embed_done", stegoText });
      return;
    }

    if (req.type === "TEXT_DETECT") {
      const result = await detectTextPayload(req.carrierText);
      postReply({ id: req.id, kind: "detect_done", result });
      return;
    }

    if (req.type === "TEXT_DECRYPT") {
      const result = await extractAndDecryptText({
        stegoText: req.stegoText,
        password: req.password,
        options: {
          onProgress: (percent, stage) => {
            postReply({ id: req.id, kind: "progress", percent, stage });
          },
        },
      });
      postReply({ id: req.id, kind: "decrypt_done", result });
      return;
    }

    if (req.type === "WAV_EMBED") {
      const stegoWavBytes = await embedIntoWav({
        wavBytes: new Uint8Array(req.wavBuffer),
        message: req.message,
        password: req.password,
        ...(req.hint !== undefined ? { hint: req.hint } : {}),
        ...(req.kdf !== undefined ? { kdf: req.kdf } : {}),
        options: {
          onProgress: (percent, stage) => {
            postReply({ id: req.id, kind: "progress", percent, stage });
          },
        },
      });
      const outBuffer = toTransferableArrayBuffer(stegoWavBytes);
      postReply({ id: req.id, kind: "wav_embed_done", stegoWavBuffer: outBuffer }, [outBuffer]);
      return;
    }

    if (req.type === "WAV_DETECT") {
      const result = await detectWavPayload(new Uint8Array(req.wavBuffer));
      postReply({ id: req.id, kind: "detect_done", result });
      return;
    }

    if (req.type === "WAV_DECRYPT") {
      const result = await extractAndDecryptWav({
        stegoWavBytes: new Uint8Array(req.stegoWavBuffer),
        password: req.password,
        options: {
          onProgress: (percent, stage) => {
            postReply({ id: req.id, kind: "progress", percent, stage });
          },
        },
      });
      postReply({ id: req.id, kind: "decrypt_done", result });
    }
  } catch (err) {
    const isCryptoErr = err instanceof WhisperCryptoError;
    postReply({
      id: req.id,
      kind: "error",
      errorName: err instanceof Error ? err.name : "Error",
      ...(isCryptoErr ? { errorCode: err.code } : {}),
      message: err instanceof Error ? err.message : "Unknown worker error",
    });
  }
};
