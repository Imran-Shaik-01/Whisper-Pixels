import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Unlock, KeyRound, ShieldAlert, CheckCircle2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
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
    title: "Scan header & detect envelope",
    detail: "Inspecting carrier structure and public header locally",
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
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [fileBytes, setFileBytes] = React.useState<Uint8Array | null>(null);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const [scanSteps, setScanSteps] = React.useState<TimelineStep[]>([...SCAN_STEPS]);
  const [detection, setDetection] = React.useState<DetectedPayloadState | null>(null);
  const [revealedMessage, setRevealedMessage] = React.useState<string | null>(null);
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [isDecrypting, setIsDecrypting] = React.useState(false);

  const form = useForm<DecryptPasswordValues>({
    resolver: zodResolver(decryptPasswordSchema),
    defaultValues: { password: "" },
  });

  const resetAll = () => {
    setFileName(null);
    setFileBytes(null);
    setUploadError(null);
    setScanning(false);
    setIsDecrypting(false);
    setScanSteps([...SCAN_STEPS]);
    setDetection(null);
    setRevealedMessage(null);
    setAuthError(null);
    form.reset();
  };

  const handleFileSelect = async (file: File) => {
    if (file.size === 0) {
      setUploadError("File is empty (0 bytes).");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError("File exceeds the 25 MB UI limit.");
      return;
    }

    resetAll();
    setFileName(file.name);
    setScanning(true);
    setScanSteps([
      { ...SCAN_STEPS[0]!, status: "running" },
      { ...SCAN_STEPS[1]!, status: "pending" },
    ]);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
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

      setDetection(result);
      setScanSteps([
        { ...SCAN_STEPS[0]!, status: "done" },
        { ...SCAN_STEPS[1]!, status: "pending" },
      ]);
      toast.info(
        result.hasPayload
          ? "Whisper Pixels payload header detected."
          : "No Whisper Pixels payload detected in this carrier.",
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to inspect file.";
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setScanning(false);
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
      toast.success("Message authenticated and decrypted.");
    } catch {
      setAuthError(
        "Decryption failed: Invalid password or tampered payload. Nothing was revealed.",
      );
      setScanSteps([
        { ...SCAN_STEPS[0]!, status: "done" },
        { ...SCAN_STEPS[1]!, status: "error" },
      ]);
      form.setValue("password", "");
      toast.error("Decryption failed.");
    } finally {
      setIsDecrypting(false);
    }
  });

  const passwordError = form.formState.errors.password?.message;

  return (
    <Card className="workbench-surface space-y-6">
      <CardHeader className="border-b border-[var(--border-subtle)] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-indigo-400">
              STAGE 02 // INSPECT &amp; DECRYPT
            </p>
            <CardTitle className="mt-1 flex items-center gap-2 font-display text-lg">
              <Unlock className="h-4 w-4 text-indigo-400" />
              Detect &amp; Decrypt
            </CardTitle>
            <CardDescription className="text-xs">
              Scan public headers and hints first, then authenticate and decrypt locally.
            </CardDescription>
          </div>
          {fileName && (
            <Button type="button" variant="ghost" size="sm" onClick={resetAll}>
              <RotateCcw className="h-3.5 w-3.5" />
              Clear
            </Button>
          )}
        </div>

        {/* Scanner Status Readout */}
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 p-2.5 font-mono text-[11px]">
          <div>
            <span className="block text-[9px] text-[var(--text-muted)]">TARGET</span>
            <span className="truncate block text-[var(--text-primary)]">
              {fileName ?? "STANDBY"}
            </span>
          </div>
          <div>
            <span className="block text-[9px] text-[var(--text-muted)]">ENVELOPE</span>
            <span
              className={
                detection?.hasPayload
                  ? "text-emerald-400"
                  : detection
                    ? "text-amber-300"
                    : "text-[var(--text-secondary)]"
              }
            >
              {detection ? (detection.hasPayload ? "DETECTED" : "NONE") : "UNSCANNED"}
            </span>
          </div>
          <div>
            <span className="block text-[9px] text-[var(--text-muted)]">TAG AUTH</span>
            <span className="text-indigo-300">
              {revealedMessage !== null ? "VERIFIED" : "GCM-256"}
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <FileDropzone
          label="Drop a carrier file to inspect for hidden payloads"
          helperText="Header scan runs locally — nothing is uploaded"
          onFileSelect={handleFileSelect}
        />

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
              detection.reason ?? `"${fileName}" does not contain a valid Whisper Pixels payload.`
            }
          />
        )}

        {!scanning && detection?.hasPayload && (
          <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-emerald-400">● PAYLOAD HEADER DETECTED</span>
              <span className="text-[var(--text-secondary)]">
                MEDIUM: {detection.medium.toUpperCase()}
              </span>
            </div>

            {detection.header?.hint && (
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-xs">
                <p className="font-mono uppercase tracking-wider text-cyan-300">Public Hint</p>
                <p className="mt-1 text-[var(--text-primary)]">{detection.header.hint}</p>
              </div>
            )}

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
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-mono text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>DECRYPTED MESSAGE</span>
                </div>
                <p className="font-mono text-xs leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
                  {revealedMessage}
                </p>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
