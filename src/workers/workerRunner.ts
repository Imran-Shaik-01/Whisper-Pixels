import type { DecryptMessageResult, KdfParams } from "../crypto";
import type { DetectionResult } from "../stego";
import type { WorkerRequest, WorkerResponse } from "./protocol";

export interface RunWorkerOptions {
  readonly signal?: AbortSignal;
  readonly onProgress?: (percent: number, stage: string) => void;
}

function copyToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function createStegoWorker(): Worker {
  return new Worker(new URL("./stego.worker.ts", import.meta.url), {
    type: "module",
  });
}

function executeWorkerRequest<TResult>(
  buildRequest: (id: string) => { request: WorkerRequest; transfer?: Transferable[] },
  matchDone: (msg: WorkerResponse) => { matched: true; value: TResult } | { matched: false },
  options?: RunWorkerOptions,
): Promise<TResult> {
  if (options?.signal?.aborted) {
    return Promise.reject(new DOMException("Operation cancelled", "AbortError"));
  }

  return new Promise<TResult>((resolve, reject) => {
    const worker = createStegoWorker();
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    let settled = false;

    const cleanup = () => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      if (options?.signal) {
        options.signal.removeEventListener("abort", onAbort);
      }
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException("Operation cancelled", "AbortError"));
    };

    if (options?.signal) {
      options.signal.addEventListener("abort", onAbort, { once: true });
    }

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (!msg || msg.id !== requestId || settled) return;

      if (msg.kind === "progress") {
        options?.onProgress?.(msg.percent, msg.stage);
        return;
      }

      if (msg.kind === "error") {
        settled = true;
        cleanup();
        const err = new Error(msg.message);
        err.name = msg.errorCode ?? msg.errorName;
        reject(err);
        return;
      }

      const done = matchDone(msg);
      if (done.matched) {
        settled = true;
        cleanup();
        resolve(done.value);
      }
    };

    worker.onerror = (event: ErrorEvent) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(event.message || "Web Worker execution failed"));
    };

    const { request, transfer } = buildRequest(requestId);
    if (transfer && transfer.length > 0) {
      worker.postMessage(request, transfer);
    } else {
      worker.postMessage(request);
    }
  });
}

export function runTextEmbedInWorker(
  params: {
    carrierText: string;
    message: string;
    password: string;
    hint?: string;
    kdf?: KdfParams;
  },
  options?: RunWorkerOptions,
): Promise<string> {
  return executeWorkerRequest<string>(
    (id) => ({
      request: {
        id,
        type: "TEXT_EMBED",
        carrierText: params.carrierText,
        message: params.message,
        password: params.password,
        ...(params.hint !== undefined ? { hint: params.hint } : {}),
        ...(params.kdf !== undefined ? { kdf: params.kdf } : {}),
      },
    }),
    (msg) =>
      msg.kind === "embed_done" ? { matched: true, value: msg.stegoText } : { matched: false },
    options,
  );
}

export function runTextDetectInWorker(
  carrierText: string,
  options?: RunWorkerOptions,
): Promise<DetectionResult> {
  return executeWorkerRequest<DetectionResult>(
    (id) => ({
      request: {
        id,
        type: "TEXT_DETECT",
        carrierText,
      },
    }),
    (msg) =>
      msg.kind === "detect_done" ? { matched: true, value: msg.result } : { matched: false },
    options,
  );
}

export function runTextDecryptInWorker(
  params: {
    stegoText: string;
    password: string;
  },
  options?: RunWorkerOptions,
): Promise<DecryptMessageResult> {
  return executeWorkerRequest<DecryptMessageResult>(
    (id) => ({
      request: {
        id,
        type: "TEXT_DECRYPT",
        stegoText: params.stegoText,
        password: params.password,
      },
    }),
    (msg) =>
      msg.kind === "decrypt_done" ? { matched: true, value: msg.result } : { matched: false },
    options,
  );
}

export function runWavEmbedInWorker(
  params: {
    wavBytes: Uint8Array;
    message: string;
    password: string;
    hint?: string;
    kdf?: KdfParams;
  },
  options?: RunWorkerOptions,
): Promise<Uint8Array> {
  const copied = copyToArrayBuffer(params.wavBytes);
  return executeWorkerRequest<Uint8Array>(
    (id) => ({
      request: {
        id,
        type: "WAV_EMBED",
        wavBuffer: copied,
        message: params.message,
        password: params.password,
        ...(params.hint !== undefined ? { hint: params.hint } : {}),
        ...(params.kdf !== undefined ? { kdf: params.kdf } : {}),
      },
      transfer: [copied],
    }),
    (msg) =>
      msg.kind === "wav_embed_done"
        ? { matched: true, value: new Uint8Array(msg.stegoWavBuffer) }
        : { matched: false },
    options,
  );
}

export function runWavDetectInWorker(
  wavBytes: Uint8Array,
  options?: RunWorkerOptions,
): Promise<DetectionResult> {
  const copied = copyToArrayBuffer(wavBytes);
  return executeWorkerRequest<DetectionResult>(
    (id) => ({
      request: {
        id,
        type: "WAV_DETECT",
        wavBuffer: copied,
      },
      transfer: [copied],
    }),
    (msg) =>
      msg.kind === "detect_done" ? { matched: true, value: msg.result } : { matched: false },
    options,
  );
}

export function runWavDecryptInWorker(
  params: {
    stegoWavBytes: Uint8Array;
    password: string;
  },
  options?: RunWorkerOptions,
): Promise<DecryptMessageResult> {
  const copied = copyToArrayBuffer(params.stegoWavBytes);
  return executeWorkerRequest<DecryptMessageResult>(
    (id) => ({
      request: {
        id,
        type: "WAV_DECRYPT",
        stegoWavBuffer: copied,
        password: params.password,
      },
      transfer: [copied],
    }),
    (msg) =>
      msg.kind === "decrypt_done" ? { matched: true, value: msg.result } : { matched: false },
    options,
  );
}
