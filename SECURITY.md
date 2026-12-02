# Whisper Pixels — Security Model & Threat Model

## Core Guarantees
1. **100% Client-Side Execution:** All encryption, decryption, and steganographic embedding run locally in the browser. No user files, messages, passwords, or hints are transmitted to any server.
2. **Zero Secret Persistence:** Passwords and plaintext messages are never stored in `localStorage`, `sessionStorage`, IndexedDB, or cookies.
3. **No Password Recovery:** Whisper Pixels has no accounts or backend recovery system. A forgotten password means permanent inability to decrypt the payload.
4. **Authenticated Encryption (AEAD):** Keys are derived with **Argon2id** (default: `64 MiB` memory, `3` iterations, `p=1`) and payloads are encrypted with **AES-256-GCM** with envelope header fields bound as Additional Authenticated Data (AAD), plus a trailing CRC32 integrity check.

## Hint Visibility Warning
The optional **hint** is stored in the envelope header so recipients can read it before entering a password. Anyone with access to the carrier file can read the hint. Never place passwords, keys, or confidential secrets inside a hint.

## Fail-Closed Error Handling
- Wrong passwords or tampered ciphertext/AAD fail closed via AES-GCM authentication (`INVALID_PASSWORD` / `TAMPERED_PAYLOAD`) without releasing partial plaintext.
- Truncated, malformed, or unsupported-version envelopes throw typed `WhisperCryptoError` codes (`CORRUPTED_ENVELOPE`, `UNSUPPORTED_VERSION`, `INVALID_INPUT`).
