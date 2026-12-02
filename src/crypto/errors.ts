export type CryptoErrorCode =
  | "INVALID_PASSWORD"
  | "TAMPERED_PAYLOAD"
  | "CORRUPTED_ENVELOPE"
  | "UNSUPPORTED_VERSION"
  | "INVALID_INPUT";

export class WhisperCryptoError extends Error {
  public readonly code: CryptoErrorCode;

  constructor(code: CryptoErrorCode, message: string) {
    super(message);
    this.name = "WhisperCryptoError";
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
