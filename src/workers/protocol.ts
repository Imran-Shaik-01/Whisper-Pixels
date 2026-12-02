import type { DecryptMessageResult, KdfParams } from "../crypto";
import type { DetectionResult } from "../stego";

export type WorkerRequest =
  | {
      readonly id: string;
      readonly type: "TEXT_EMBED";
      readonly carrierText: string;
      readonly message: string;
      readonly password: string;
      readonly hint?: string;
      readonly kdf?: KdfParams;
    }
  | {
      readonly id: string;
      readonly type: "TEXT_DETECT";
      readonly carrierText: string;
    }
  | {
      readonly id: string;
      readonly type: "TEXT_DECRYPT";
      readonly stegoText: string;
      readonly password: string;
    }
  | {
      readonly id: string;
      readonly type: "WAV_EMBED";
      readonly wavBuffer: ArrayBuffer;
      readonly message: string;
      readonly password: string;
      readonly hint?: string;
      readonly kdf?: KdfParams;
    }
  | {
      readonly id: string;
      readonly type: "WAV_DETECT";
      readonly wavBuffer: ArrayBuffer;
    }
  | {
      readonly id: string;
      readonly type: "WAV_DECRYPT";
      readonly stegoWavBuffer: ArrayBuffer;
      readonly password: string;
    };

export type WorkerResponse =
  | {
      readonly id: string;
      readonly kind: "progress";
      readonly percent: number;
      readonly stage: string;
    }
  | {
      readonly id: string;
      readonly kind: "embed_done";
      readonly stegoText: string;
    }
  | {
      readonly id: string;
      readonly kind: "detect_done";
      readonly result: DetectionResult;
    }
  | {
      readonly id: string;
      readonly kind: "decrypt_done";
      readonly result: DecryptMessageResult;
    }
  | {
      readonly id: string;
      readonly kind: "wav_embed_done";
      readonly stegoWavBuffer: ArrayBuffer;
    }
  | {
      readonly id: string;
      readonly kind: "error";
      readonly errorName: string;
      readonly errorCode?: string;
      readonly message: string;
    };
