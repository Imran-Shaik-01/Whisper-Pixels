import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, ShieldAlert, CheckCircle2, RotateCcw, FileCheck2 } from "lucide-react";
import { decryptEnvelope, type ParsedEnvelopeHeader } from "../../crypto";
import {
  decryptPasswordSchema,
  MAX_FILE_BYTES,
  type DecryptPasswordValues,
} from "../../lib/schemas";
import { detectWavPayload, extractAndDecryptWav } from "../../pipeline/payloadPipeline";
import type { CarrierMedium } from "../../mocks/stegoMock";
import { ImageLsbCodec } from "../../stego/image";
import { VideoFrameLsbCodec } from "../../stego/video";
import { ZeroWidthTextCodec } from "../../stego";
import { runWavDecryptInWorker } from "../../workers/workerRunner";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { FileDropzone } from "../ui/file-dropzone";
import { Input } from "../ui/input";
import { ProgressTimeline, type TimelineStep } from "../ui/progress-timeline";
import { ToastBanner } from "../ui/toast";

interface DetectedPayloadState {
  readonly hasPayload: boolean;
  readonly medium: CarrierMedium;
  readonly header?: ParsedEnvelopeHeader;
  readonly reason?: string;
}

const SCAN_STEPS: readonly TimelineStep[] = [
  {
    id: "scan",
    title: "Scan file & detect payload",
    detail: "Inspecting file structure",
    status: "pending",
  },
  {
    id: "decrypt",
    title: "Verify tag & decrypt payload",
    detail: "Argon2id key derivation + AES-256-GCM authentication",
    status: "pending",
  },
];

const textCodec = new ZeroWidthTextCodec();
const imageCodec = new ImageLsbCodec();
const videoCodec = new VideoFrameLsbCodec();

function toArrayBufferCopy(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function decodeImageFileForExtract(file: File): Promise<{
  width: number;
  height: number;
  data: Uint8ClampedArray;
}> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("2D canvas context unavailable.");
    }
    ctx.drawImage(bitmap, 0, 0);
    return {
      width: bitmap.width,
      height: bitmap.height,
      data: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data,
    };
  } finally {
    bitmap.close();
  }
}

export function DecryptFlow() {
  const [inputMode, setInputMode] = React.useState<"file" | "text">("file");
  const [pastedText, setPastedText] = React.useState("");
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [fileBytes, setFileBytes] = React.useState<Uint8Array | null>(null);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const [scanSteps, setScanSteps] = React.useState<TimelineStep[]>([...SCAN_STEPS]);
  const [detection, setDetection] = React.useState<DetectedPayloadState | null>(null);
  const [revealedMessage, setRevealedMessage] = React.useState<string | null>(null);
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = React.useState(false);
  const [dropzoneRevision, setDropzoneRevision] = React.useState(0);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const scanRunRef = React.useRef(0);

  const form = useForm<DecryptPasswordValues>({
    resolver: zodResolver(decryptPasswordSchema),
    defaultValues: { password: "" },
  });
  const previewUrl = React.useMemo(
    () => (selectedFile ? URL.createObjectURL(selectedFile) : null),
    [selectedFile],
  );

  React.useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const resetAll = () => {
    scanRunRef.current += 1;
    setSelectedFile(null);
    setFileName(null);
    setFileBytes(null);
    setUploadError(null);
    setScanning(false);
    setIsDecrypting(false);
    setScanSteps([...SCAN_STEPS]);
    setDetection(null);
    setRevealedMessage(null);
    setAuthError(null);
    setDropzoneRevision((revision) => revision + 1);
    form.reset();
  };

  const handleFileSelect = async (file: File) => {
    resetAll();
    setInputMode("file");
    const scanRunId = ++scanRunRef.current;
    setDropzoneRevision((revision) => revision + 1);
    if (file.size === 0) {
      setUploadError("File is empty (0 bytes).");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError("File exceeds the 25 MB UI limit.");
      return;
    }

    setSelectedFile(file);
    setFileName(file.name);
    setScanning(true);
    setScanSteps([
      { ...SCAN_STEPS[0]!, status: "running" },
      { ...SCAN_STEPS[1]!, status: "pending" },
    ]);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (scanRunRef.current !== scanRunId) return;
      setFileBytes(bytes);

      const lower = file.name.toLowerCase();
      let result: DetectedPayloadState = {
        hasPayload: false,
        medium: "image",
        reason: "No payload detected.",
      };

      if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".markdown")) {
        const text = new TextDecoder().decode(bytes);
        const det = await textCodec.detect(text);
        result = {
          hasPayload: det.detected,
          medium: "text",
          ...(det.header ? { header: det.header } : {}),
          ...(det.reason ? { reason: det.reason } : {}),
        };
      } else if (lower.endsWith(".wav")) {
        const det = await detectWavPayload(bytes);
        result = {
          hasPayload: det.detected,
          medium: "audio",
          ...(det.header ? { header: det.header } : {}),
          ...(det.reason ? { reason: det.reason } : {}),
        };
      } else if (lower.endsWith(".rgba")) {
        const side = Math.floor(Math.sqrt(bytes.length / 4));
        if (side > 0 && side * side * 4 === bytes.length) {
          const det = await videoCodec.detect({
            width: side,
            height: side,
            fps: 24,
            frames: [new Uint8ClampedArray(bytes)],
          });
          result = {
            hasPayload: det.detected,
            medium: "video",
            ...(det.header ? { header: det.header } : {}),
            ...(det.reason ? { reason: det.reason } : {}),
          };
        }
      } else {
        const rgba = await decodeImageFileForExtract(file);
        const det = await imageCodec.detect(rgba);
        result = {
          hasPayload: det.detected,
          medium: "image",
          ...(det.header ? { header: det.header } : {}),
          ...(det.reason ? { reason: det.reason } : {}),
        };
      }

      if (scanRunRef.current !== scanRunId) return;
      setDetection(result);
      setScanSteps([
        { ...SCAN_STEPS[0]!, status: "done" },
        { ...SCAN_STEPS[1]!, status: "pending" },
      ]);
    } catch (err) {
      if (scanRunRef.current !== scanRunId) return;
      const msg = err instanceof Error ? err.message : "Failed to inspect file.";
      setUploadError(msg);
    } finally {
      if (scanRunRef.current === scanRunId) setScanning(false);
    }
  };

  const handlePastedTextScan = async () => {
    resetAll();
    const scanRunId = ++scanRunRef.current;
    const bytes = new TextEncoder().encode(pastedText);
    if (bytes.length === 0) {
      setUploadError("Paste the encrypted text before scanning.");
      return;
    }
    if (bytes.length > MAX_FILE_BYTES) {
      setUploadError("Text exceeds the 25 MB UI limit.");
      return;
    }

    setFileName("Pasted encrypted text");
    setFileBytes(bytes);
    setScanning(true);
    setScanSteps([
      { ...SCAN_STEPS[0]!, status: "running" },
      { ...SCAN_STEPS[1]!, status: "pending" },
    ]);

    try {
      const det = await textCodec.detect(pastedText);
      if (scanRunRef.current !== scanRunId) return;
      setDetection({
        hasPayload: det.detected,
        medium: "text",
        ...(det.header ? { header: det.header } : {}),
        ...(det.reason ? { reason: det.reason } : {}),
      });
      setScanSteps([
        { ...SCAN_STEPS[0]!, status: "done" },
        { ...SCAN_STEPS[1]!, status: "pending" },
      ]);
    } catch (err) {
      if (scanRunRef.current !== scanRunId) return;
      setUploadError(err instanceof Error ? err.message : "Failed to inspect pasted text.");
    } finally {
      if (scanRunRef.current === scanRunId) setScanning(false);
    }
  };

  const onUnlockSubmit = form.handleSubmit(async ({ password }) => {
    if (!fileBytes || !detection?.hasPayload) return;

    setAuthError(null);
    setRevealedMessage(null);
    setIsDecrypting(true);
    setScanSteps([
      { ...SCAN_STEPS[0]!, status: "done" },
      { ...SCAN_STEPS[1]!, status: "running" },
    ]);

    try {
      let plaintext = "";
      if (detection.medium === "text") {
        const envelope = await textCodec.extract(new TextDecoder().decode(fileBytes));
        const res = await decryptEnvelope(envelope, password);
        plaintext = res.plaintext;
      } else if (detection.medium === "audio") {
        const res =
          typeof Worker !== "undefined"
            ? await runWavDecryptInWorker({ stegoWavBytes: fileBytes, password })
            : await extractAndDecryptWav({ stegoWavBytes: fileBytes, password });
        plaintext = res.plaintext;
      } else if (detection.medium === "video") {
        const side = Math.floor(Math.sqrt(fileBytes.length / 4));
        const envelope = await videoCodec.extract({
          width: side,
          height: side,
          fps: 24,
          frames: [new Uint8ClampedArray(fileBytes)],
        });
        const res = await decryptEnvelope(envelope, password);
        plaintext = res.plaintext;
      } else if (fileName) {
        const rgba = await decodeImageFileForExtract(
          new File([toArrayBufferCopy(fileBytes)], fileName),
        );
        const envelope = await imageCodec.extract(rgba);
        const res = await decryptEnvelope(envelope, password);
        plaintext = res.plaintext;
      }

      setScanSteps([
        { ...SCAN_STEPS[0]!, status: "done" },
        { ...SCAN_STEPS[1]!, status: "done" },
      ]);
      setRevealedMessage(plaintext);
      form.setValue("password", "");
    } catch {
      setAuthError(
        "Decryption failed: Invalid password or tampered payload. Nothing was revealed.",
      );
      setScanSteps([
        { ...SCAN_STEPS[0]!, status: "done" },
        { ...SCAN_STEPS[1]!, status: "error" },
      ]);
      form.setValue("password", "");
    } finally {
      setIsDecrypting(false);
    }
  });

  const passwordError = form.formState.errors.password?.message;
  const fileExtension = fileName?.toLowerCase().split(".").pop() ?? "";
  const isImageFile =
    selectedFile?.type.startsWith("image/") ||
    ["png", "jpg", "jpeg", "webp", "bmp"].includes(fileExtension);
  const isAudioFile =
    selectedFile?.type.startsWith("audio/") || ["wav", "mp3", "aac", "ogg"].includes(fileExtension);
  const isVideoFile =
    selectedFile?.type.startsWith("video/") ||
    ["mp4", "webm", "mov", "avi"].includes(fileExtension);
  const isTextFile = ["txt", "md", "markdown"].includes(fileExtension);
  const hasResultsPanel = Boolean(fileName || uploadError || scanning || isDecrypting || detection);

  return (
    <Card className="workbench-surface">
      <CardContent className="space-y-5">
        <div
          className={`grid gap-5 ${
            hasResultsPanel ? "min-[600px]:grid-cols-2 lg:items-start" : ""
          }`}
        >
          <div
            role="tablist"
            aria-label="Choose Reveal input"
            className={`inline-flex w-fit rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 ${
              hasResultsPanel ? "min-[600px]:col-span-2" : ""
            }`}
          >
            {(["file", "text"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={inputMode === mode}
                disabled={isDecrypting}
                onClick={() => {
                  if (inputMode !== mode) {
                    resetAll();
                    setInputMode(mode);
                  }
                }}
                className={`rounded-lg px-4 py-2 text-sm transition-colors ${
                  inputMode === mode
                    ? "bg-cyan-400/15 text-cyan-200"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {mode === "file" ? "Upload a file" : "Paste encrypted text"}
              </button>
            ))}
          </div>
          <div className="space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              aria-hidden="true"
              tabIndex={-1}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) void handleFileSelect(file);
                event.currentTarget.value = "";
              }}
            />
            {inputMode === "text" ? (
              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-4 sm:p-5">
                <div>
                  <label
                    htmlFor="encrypted-text-input"
                    className="text-sm font-medium text-[var(--text-primary)]"
                  >
                    Encrypted text
                  </label>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Paste the complete encrypted message copied from Hide Message.
                  </p>
                </div>
                <textarea
                  id="encrypted-text-input"
                  value={pastedText}
                  onChange={(event) => {
                    setPastedText(event.currentTarget.value);
                    setUploadError(null);
                    if (fileName || detection) resetAll();
                  }}
                  placeholder="Paste encrypted text here"
                  rows={7}
                  disabled={isDecrypting}
                  className="w-full resize-y rounded-xl border border-[var(--border-subtle)] bg-black/30 px-3.5 py-3 font-mono text-xs leading-relaxed text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-secondary)] focus:border-cyan-400/60"
                />
                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={() => void handlePastedTextScan()}
                    disabled={scanning || isDecrypting}
                  >
                    Scan text
                  </Button>
                </div>
              </div>
            ) : selectedFile && previewUrl ? (
              <div className="space-y-3 rounded-xl border border-cyan-400/25 bg-[var(--bg-canvas)]/80 p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileCheck2 className="h-4 w-4 shrink-0 text-cyan-400" />
                    <span className="truncate font-mono text-xs text-[var(--text-primary)]">
                      {selectedFile.name}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-[11px] text-cyan-300">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isDecrypting}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Change
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isDecrypting}
                      onClick={resetAll}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Clear
                    </Button>
                  </div>
                </div>

                {isImageFile && (
                  <img
                    src={previewUrl}
                    alt={`Preview of ${selectedFile.name}`}
                    className="max-h-80 w-full rounded-lg bg-black object-contain"
                  />
                )}
                {isAudioFile && <audio src={previewUrl} controls className="w-full" />}
                {isVideoFile && (
                  <video
                    src={previewUrl}
                    controls
                    className="max-h-80 w-full rounded-lg bg-black"
                  />
                )}
                {isTextFile && (
                  <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-black/60 p-3 font-mono text-xs leading-relaxed text-[var(--text-secondary)]">
                    {fileBytes
                      ? new TextDecoder().decode(fileBytes.subarray(0, 1200))
                      : "Preparing text preview…"}
                  </pre>
                )}
                {!isImageFile && !isAudioFile && !isVideoFile && !isTextFile && (
                  <div className="rounded-lg bg-black/60 p-4 text-xs text-[var(--text-secondary)]">
                    Preview is not available for this file type.
                  </div>
                )}
              </div>
            ) : (
              <FileDropzone
                key={dropzoneRevision}
                label="Drop a file to scan or click to browse"
                helperText="Choose an image, audio, video, or text file"
                onFileSelect={(file) => void handleFileSelect(file)}
              />
            )}
          </div>

          {hasResultsPanel && (
            <div className="min-w-0 space-y-4">
              {uploadError && (
                <p role="alert" className="font-mono text-xs text-rose-400">
                  {uploadError}
                </p>
              )}

              {(scanning || isDecrypting) && (
                <ProgressTimeline steps={scanSteps} percent={scanning ? 45 : 75} />
              )}

              {!scanning && detection && !detection.hasPayload && (
                <ToastBanner
                  variant="warning"
                  title="No Payload Detected"
                  description={
                    detection.reason ??
                    `"${fileName}" does not contain a valid Whisper Pixels payload.`
                  }
                />
              )}

              {!scanning && detection?.hasPayload && (
                <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span className="text-emerald-400">● HIDDEN MESSAGE DETECTED</span>
                    <span className="text-[var(--text-secondary)]">
                      TYPE: {detection.medium.toUpperCase()}
                    </span>
                  </div>

                  {detection.header?.hint && (
                    <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-xs">
                      <p className="font-mono uppercase tracking-wider text-cyan-300">
                        Public Hint
                      </p>
                      <p className="mt-1 text-[var(--text-primary)]">{detection.header.hint}</p>
                    </div>
                  )}

                  {revealedMessage === null && (
                    <form onSubmit={onUnlockSubmit} className="space-y-4" noValidate>
                      <Input
                        id="decrypt-password"
                        type="password"
                        autoComplete="current-password"
                        label="Password"
                        placeholder="Enter password to decrypt"
                        {...(passwordError !== undefined ? { error: passwordError } : {})}
                        {...form.register("password")}
                      />
                      <Button type="submit" disabled={isDecrypting}>
                        <KeyRound className="h-4 w-4" />
                        {isDecrypting ? "Decrypting..." : "Decrypt Message"}
                      </Button>
                    </form>
                  )}

                  {authError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200"
                    >
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      <span>{authError}</span>
                    </div>
                  )}

                  {revealedMessage !== null && (
                    <div className="space-y-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                      <div className="flex items-center gap-2 text-xs font-mono text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>DECRYPTED MESSAGE</span>
                      </div>
                      <p className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--text-primary)]">
                        {revealedMessage}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
