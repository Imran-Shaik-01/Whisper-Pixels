<p align="center">
  <img src="src/assets/hero.png" alt="Layered pixel artwork representing Whisper Pixels" width="150" />
</p>

<h1 align="center">Whisper Pixels</h1>

<p align="center">
  <strong>Hide a secret in plain sight.</strong><br />
  Encrypt a message, then tuck it inside an everyday text, image, audio, or video carrier.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 6" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Processing-Browser--only-7C3AED?style=flat-square" alt="Browser-only processing" />
</p>

<p align="center">
  <a href="#what-makes-it-different">Highlights</a> ·
  <a href="#supported-carriers">Carriers</a> ·
  <a href="#security-model">Security</a> ·
  <a href="#getting-started">Get started</a> ·
  <a href="#testing">Tests</a>
</p>

Whisper Pixels is a privacy-first, browser-based steganography workspace for encrypting a message and embedding its authenticated payload into text, image, audio, or video carriers. Encryption, key derivation, carrier processing, and decryption happen locally in the browser—there is no backend, account system, or secret-upload flow.

> Steganography reduces obvious detectability; it does not make a carrier mathematically invisible or provide anonymity. Always use a strong password and preserve a lossless copy of the carrier.

---

## Screens at a glance

| Hide a secret | Reveal a secret | Inspect the journey |
| --- | --- | --- |
| Choose a carrier, enter a message and password, and weave an encrypted envelope into the file. | Select a carrier containing a Whisper envelope and authenticate it with the password. | Compare the original and encoded carriers, inspect the envelope, and verify what changed. |

The interface includes a landing experience, Hide, Reveal, and Inception workspaces, animated progress timelines, drag-and-drop carrier selection, and downloadable output artifacts.

---

## What makes it different

- **Zero-knowledge by design** — Plaintext, passwords, hints, and carrier files stay in the browser.
- **Authenticated encryption** — Argon2id derives an AES-256-GCM key; tampering and wrong passwords fail closed.
- **Multiple carrier mediums** — Text, PNG/BMP/WebP/JPEG images, PCM WAV audio, and video frame workflows.
- **Envelope-first architecture** — Every secret is wrapped in a versioned, inspectable binary envelope.
- **Fidelity-aware embedding** — Lossy carriers receive warnings or require explicit lossless fidelity safeguards.
- **Detectable and bounded** — Carrier capacity is checked before encryption, and payload sizes are guarded.
- **Transparent security model** — Optional hints are visible in the header and must never contain secrets.

---

## Supported carriers

| Medium | UI-accepted formats | Implementation notes |
| --- | --- | --- |
| Text | `.txt`, `.md`, `.markdown` | Encodes the envelope using four Unicode zero-width glyphs with a recognizable start marker. Copy-paste and editor normalization can remove hidden characters. |
| Image | PNG, BMP, WebP, JPEG | LSB workflows operate on decoded pixels. PNG and BMP are the safest choices; JPEG and lossy WebP can destroy hidden bits. |
| Audio | WAV, MP3, AAC, OGG | PCM WAV is the supported lossless embedding path. 16-bit and 24-bit PCM samples are supported by the codec. |
| Video | MP4, WebM, MOV, AVI | The implementation uses raw RGBA frame buffers and a pseudo-random LSB distribution. Container formats must not be re-encoded after embedding. |

### Recommended workflow

1. Use a **PNG/BMP**, **PCM WAV**, or a lossless conversion of a video for maximum reliability.
2. Keep the original dimensions and export settings unchanged.
3. Download or export the result without taking a screenshot, transcoding, or re-compressing it.
4. Test extraction immediately with the original output file.

Lossy transformations such as social-media uploads, screenshots, format conversion, and video transcoding may alter the least-significant bits and make recovery impossible.

---

## How it works

```text
Secret message
      │
      ▼
Random 16-byte salt + 12-byte nonce
      │
      ▼
Argon2id(password, salt) ──► 256-bit AES key
      │
      ▼
AES-256-GCM authenticated encryption
      │
      ▼
WHSP envelope = header + hint + ciphertext/tag + CRC32
      │
      ▼
Medium-specific steganography codec
      │
      ▼
Carrier with hidden payload
```

### Envelope format

Whisper Pixels uses a versioned `WHSP` envelope:

- Magic: `WHSP`
- Format version
- Payload medium
- Argon2id parameters
- 16-byte salt
- 12-byte nonce
- Optional hint
- AES-GCM ciphertext and authentication tag
- Trailing CRC32 integrity check

Header fields are included as AES-GCM Additional Authenticated Data (AAD), so an altered header or hint causes authentication to fail.

---

## Security model

### Guarantees

- All cryptographic and carrier operations run in the browser.
- Passwords and plaintext are not sent to a server or persisted by Whisper Pixels.
- AES-GCM provides confidentiality and authenticated integrity.
- Argon2id uses a 64 MiB memory setting, 3 iterations, and parallelism `1` by default.
- The UI enforces a 25 MB carrier preview limit and a 50,000-character message limit.
- Encryption payloads are bounded to 4 MiB.
- Wrong passwords, unsupported versions, truncation, and tampering produce typed failure states.

### Important limitations

- **No password recovery:** Without the exact password, the ciphertext cannot be recovered.
- **Hints are public metadata:** The hint is readable in the envelope. Never put a password or confidential information inside it.
- **Steganography is not invisibility:** A sophisticated analyzer may detect statistical changes or distribution patterns.
- **Carrier fidelity matters:** Compression and editing can destroy embedded bits.
- **Text can be normalized:** Many editors and messaging platforms remove or replace zero-width characters.
- **Browser integrity matters:** Run trusted code over HTTPS and keep the browser and operating system updated.

Review the security model and limitations above before using the tool.

---

## Technology stack

- **React 19** — Interactive workspace and landing experience
- **TypeScript 6** — Typed application and codec interfaces
- **Vite 8** — Development server and production bundling
- **Tailwind CSS 4** — Utility-first design system
- **Radix UI + Lucide** — Accessible primitives and interface icons
- **Motion** — Animation and transition effects
- **Web Crypto API** — Native AES-GCM cryptography
- **hash-wasm** — Argon2id password-based key derivation
- **Zod** — Form and input validation
- **Vitest** — Unit and property-oriented codec tests

The main application and codec modules are outlined in the project structure below.

---

## Project structure

```text
src/
├── App.tsx                 # Hash/session state and page routing
├── components/
│   ├── flows/              # Hide and reveal interaction flows
│   ├── layout/             # Application shell and navigation
│   ├── pages/              # Landing, workspace, and inception pages
│   └── ui/                 # Reusable interface primitives
├── crypto/
│   ├── engine.ts           # Argon2id + AES-GCM implementation
│   ├── envelope.ts         # Versioned binary envelope format
│   └── crc32.ts            # Integrity checksum
├── pipeline/
│   └── payloadPipeline.ts  # End-to-end encrypt/embed/decrypt flows
├── stego/
│   ├── audio/              # WAV parsing and PCM LSB codec
│   ├── image/              # Format policy and pixel LSB codec
│   ├── video/              # RGBA frame codec and frame export
│   └── zeroWidthTextCodec.ts
├── workers/
│   ├── protocol.ts         # Worker request/response contract
│   ├── stego.worker.ts     # Off-main-thread execution entry
│   └── workerRunner.ts     # Worker lifecycle helper
└── lib/
    └── schemas.ts          # Carrier and form validation
```

---

## Getting started

### Prerequisites

- A modern Node.js Long-Term Support release
- npm
- A browser with Web Crypto support

### Installation

```bash
git clone https://github.com/Imran-Shaik-01/Whisper-Pixels.git
cd Whisper-Pixels
npm install
```

### Start the development server

```bash
npm run dev
```

Open the local URL printed by Vite.

### Production build

```bash
npm run build
npm run preview
```

The production bundle is generated in `dist/`.

---

## Available scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server with hot reload |
| `npm run build` | Run TypeScript project builds and create a production bundle |
| `npm run preview` | Preview the built application locally |
| `npm run typecheck` | Check TypeScript types without emitting output |
| `npm run lint` | Run ESLint across the project |
| `npm test` | Run the Vitest test suite once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run format` | Format source files and design documentation |
| `npm run format:check` | Check formatting without changing files |

---

## Using the workspace

### Hide

1. Open **Hide** from the workspace.
2. Select an image, WAV, video, or text carrier.
3. Enter the secret message and a strong password.
4. Add an optional hint if the recipient needs a non-sensitive clue.
5. Review capacity and fidelity warnings.
6. Generate the output and download or export the carrier.

### Reveal

1. Open **Reveal**.
2. Choose the carrier containing the Whisper envelope.
3. Read any visible hint, then enter the password.
4. Authenticate, decrypt, and copy or save the recovered plaintext.

### Inception

Use Inception to inspect an original carrier and an encoded output side by side. It can expose envelope metadata, ciphertext samples, dimensions, changed pixels, channel differences, and LSB changes where image comparison is available.

---

## Try the bundled samples

The repository includes ready-made carrier files:

- [public/samples/sample-carrier.png](public/samples/sample-carrier.png)
- [public/samples/sample-carrier.wav](public/samples/sample-carrier.wav)
- [public/samples/sample-carrier.txt](public/samples/sample-carrier.txt)
- [public/samples/sample-carrier.mp4](public/samples/sample-carrier.mp4)

The sample files are intended as carriers, not as pre-encoded secret messages.

---

## Testing

Run the complete suite:

```bash
npm test
```

The repository contains codec, crypto, and payload pipeline tests, including image, audio, video, text, and envelope behavior. Keep the suite green before changing the envelope format or carrier logic.

For a focused build and lint validation:

```bash
npm run typecheck
npm run lint
npm run build
```

---

## Privacy and responsible use

Whisper Pixels is intended for lawful personal privacy, educational experimentation, digital art, and authorized security research.

- Do not use it to conceal illegal activity or bypass system protections.
- Do not embed passwords or confidential hints for recipients to read.
- Verify that modifying, distributing, or embedding content in a carrier does not violate copyright or policy.
- Never share a carrier and password through the same insecure channel.

---

## Contributing

Contributions are welcome. Good areas include carrier fidelity improvements, larger format support, accessibility, test coverage, and documentation.

Before opening a change:

1. Preserve the envelope and security invariants.
2. Add or update focused tests.
3. Run `npm run typecheck`, `npm run lint`, and `npm test`.
4. Verify a real embed/decrypt round trip for carrier changes.
5. Document format or security behavior changes.

---

## Repository

- **Project:** [Whisper Pixels](https://github.com/Imran-Shaik-01/Whisper-Pixels)

---

<p align="center">
  <strong>Keep the message quiet. Keep the carrier honest.</strong>
</p>
