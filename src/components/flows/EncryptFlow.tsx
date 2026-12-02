import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Lock,
  AlertTriangle,
  Eye,
  CheckCircle2,
  Download,
  RotateCcw,
  FileCheck2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { encryptToEnvelope } from "../../crypto";
import {
  encryptFormSchema,
  evaluatePasswordStrength,
  validateCarrierFile,
  type EncryptFormValues,
} from "../../lib/schemas";
import type { CarrierMedium } from "../../mocks/stegoMock";
import { evaluateAudioFormat } from "../../stego/audio";
import { computeImagePsnrDb, evaluateImageFormat, ImageLsbCodec } from "../../stego/image";
import {
  computeVideoMeanPsnrDb,
  evaluateVideoContainer,
  VideoFrameLsbCodec,
} from "../../stego/video";
import { runTextEmbedInWorker, runWavEmbedInWorker } from "../../workers/workerRunner";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { FileDropzone } from "../ui/file-dropzone";
import { Input } from "../ui/input";
import { ProgressTimeline, type TimelineStep } from "../ui/progress-timeline";
import { Stepper } from "../ui/stepper";
import { ToastBanner } from "../ui/toast";

const WIZARD_STEPS = [
  { id: "medium", label: "Medium & File" },
  { id: "secret", label: "Message & Key" },
  { id: "review", label: "Review & Embed" },
] as const;

const MEDIUM_OPTIONS: readonly { id: CarrierMedium; label: string; accept: string }[] = [
  {
    id: "image",
    label: "Image",
    accept: "image/png,image/bmp,image/webp,image/jpeg,.png,.bmp,.webp,.jpg,.jpeg",
  },
  {
    id: "audio",
    label: "Audio",
    accept: "audio/wav,audio/mpeg,audio/mp4,audio/ogg,.wav,.mp3,.aac,.ogg",
  },
  {
    id: "video",
    label: "Video",
    accept: "video/mp4,video/webm,video/quicktime,video/x-msvideo,.mp4,.webm,.mov,.avi",
  },
  { id: "text", label: "Text", accept: "text/plain,text/markdown,.txt,.md,.markdown" },
];

const BASE_ENCODE_STEPS: readonly TimelineStep[] = [
  {
    id: "validate",
    title: "Validate carrier & format policy",
    detail: "Checking lossless fidelity and payload capacity locally",
    status: "pending",
  },
  {
    id: "encrypt",
    title: "Derive key & encrypt payload",
    detail: "Argon2id + AES-256-GCM authenticated envelope",
    status: "pending",
  },
  {
    id: "embed",
    title: "Embed into carrier medium",
    detail: "Preserving carrier structure in browser memory",
    status: "pending",
  },
];

interface PreparedArtifact {
  readonly fileName: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
  readonly fidelityNote?: string;
}

const imageCodec = new ImageLsbCodec();
const videoCodec = new VideoFrameLsbCodec();

let activeEmbedController: AbortController | null = null;

function createEmbedSignal(): AbortSignal {
  activeEmbedController?.abort();
  const controller = new AbortController();
  activeEmbedController = controller;
  return controller.signal;
}

function clearEmbedSignal(): void {
  activeEmbedController = null;
}

function abortEmbedSignal(): void {
  activeEmbedController?.abort();
  activeEmbedController = null;
}

function toArrayBufferCopy(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function decodeImageFileToRgba(file: File): Promise<{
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
      throw new Error("2D canvas context unavailable for image decoding.");
    }
    ctx.drawImage(bitmap, 0, 0);
    const imgData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return {
      width: bitmap.width,
      height: bitmap.height,
      data: imgData.data,
    };
  } finally {
    bitmap.close();
  }
}

async function encodeRgbaToPngBytes(
  width: number,
  height: number,
  data: Uint8ClampedArray,
): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("2D canvas context unavailable for PNG encoding.");
  }
  const copy = new Uint8ClampedArray(data.length);
  copy.set(data);
  const imgData = new ImageData(copy, width, height);
  ctx.putImageData(imgData, 0, 0);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), "image/png");
  });
  if (!blob) {
    throw new Error("Failed to encode stego image as PNG.");
  }
  return new Uint8Array(await blob.arrayBuffer());
}

async function extractVideoFramesFromFile(file: File): Promise<{
  width: number;
  height: number;
  fps: number;
  frames: Uint8ClampedArray[];
}> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Unable to decode video metadata in browser."));
    });

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) {
      throw new Error("Video dimensions could not be determined.");
    }

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0.25;
    const fps = 12;
    const targetFrameCount = Math.min(24, Math.max(2, Math.ceil(duration * fps)));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("2D canvas context unavailable for video frame extraction.");
    }

    const frames: Uint8ClampedArray[] = [];
    for (let i = 0; i < targetFrameCount; i += 1) {
      const targetTime =
        targetFrameCount === 1 ? 0 : Math.min(duration, (i / (targetFrameCount - 1)) * duration);
      video.currentTime = targetTime;
      await new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve();
        video.onerror = () => reject(new Error("Failed while seeking video frames."));
      });
      ctx.drawImage(video, 0, 0, width, height);
      frames.push(ctx.getImageData(0, 0, width, height).data);
    }

    return { width, height, fps, frames };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function createSampleCarrierFile(kind: CarrierMedium): Promise<File> {
  if (kind === "text") {
    const content = "Whisper Pixels sample carrier note.\nLine two of public text.\n";
    return new File([content], "sample-carrier.txt", { type: "text/plain;charset=utf-8" });
  }
  if (kind === "audio") {
    const sampleRate = 8000;
    const numSamples = 4000;
    const bytesPerSample = 2;
    const dataSize = numSamples * bytesPerSample;
    const buf = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buf);
    const writeAscii = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeAscii(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeAscii(8, "WAVE");
    writeAscii(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * bytesPerSample, true);
    view.setUint16(32, bytesPerSample, true);
    view.setUint16(34, 16, true);
    writeAscii(36, "data");
    view.setUint32(40, dataSize, true);
    for (let i = 0; i < numSamples; i += 1) {
      const sample = Math.round(Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 4000);
      view.setInt16(44 + i * 2, sample, true);
    }
    return new File([buf], "sample-tone.wav", { type: "audio/wav" });
  }
  if (kind === "video") {
    const width = 32;
    const height = 32;
    const frameCount = 3;
    const frameBytes = width * height * 4;
    const packed = new Uint8Array(frameCount * frameBytes);
    for (let f = 0; f < frameCount; f += 1) {
      for (let p = 0; p < width * height; p += 1) {
        const idx = f * frameBytes + p * 4;
        packed[idx] = (p * 7 + f * 30) & 255;
        packed[idx + 1] = (p * 13 + f * 15) & 255;
        packed[idx + 2] = (p * 19 + f * 45) & 255;
        packed[idx + 3] = 255;
      }
    }
    return new File([packed], "sample-frames.rgba", { type: "application/octet-stream" });
  }
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 120;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 160, 120);
    grad.addColorStop(0, "#18181b");
    grad.addColorStop(1, "#3f3f46");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 160, 120);
  }
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas export failed"))), "image/png");
  });
  return new File([blob], "sample-carrier.png", { type: "image/png" });
}

export function EncryptFlow() {
  const [stepIndex, setStepIndex] = React.useState(0);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [fileWarning, setFileWarning] = React.useState<string | null>(null);
  const [allowLossyOverride, setAllowLossyOverride] = React.useState(false);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [steps, setSteps] = React.useState<TimelineStep[]>([...BASE_ENCODE_STEPS]);
  const [artifact, setArtifact] = React.useState<PreparedArtifact | null>(null);

  const form = useForm<EncryptFormValues>({
    resolver: zodResolver(encryptFormSchema),
    mode: "onChange",
    defaultValues: {
      medium: "image",
      message: "",
      password: "",
      confirmPassword: "",
      hint: "",
      acknowledgeNoRecovery: false,
    },
  });

  const medium = useWatch({ control: form.control, name: "medium" });
  const messageVal = useWatch({ control: form.control, name: "message" });
  const hintVal = useWatch({ control: form.control, name: "hint" });
  const password = useWatch({ control: form.control, name: "password" });
  const acknowledgeNoRecovery = useWatch({ control: form.control, name: "acknowledgeNoRecovery" });
  const strength = evaluatePasswordStrength(password);
  const activeMediumConfig = MEDIUM_OPTIONS.find((opt) => opt.id === medium) ?? MEDIUM_OPTIONS[0]!;
  const utf8Bytes = React.useMemo(
    () => new TextEncoder().encode(messageVal ?? "").length,
    [messageVal],
  );

  React.useEffect(() => {
    return () => {
      abortEmbedSignal();
    };
  }, []);

  const updateStepAt = (index: number, status: TimelineStep["status"], detail?: string) => {
    setSteps((prev) =>
      prev.map((step, idx) =>
        idx === index ? { ...step, status, ...(detail !== undefined ? { detail } : {}) } : step,
      ),
    );
  };

  const handleFileChosen = (file: File) => {
    const check = validateCarrierFile(file, medium);
    if (!check.ok) {
      setSelectedFile(null);
      setFileWarning(null);
      setAllowLossyOverride(false);
      setFileError(check.error);
      toast.error(check.error);
      return;
    }
    setFileError(null);
    setFileWarning(check.warning ?? null);
    setAllowLossyOverride(false);
    setSelectedFile(file);
    toast.success(`Loaded "${file.name}" in browser memory.`);
  };

  const handleMediumChange = (nextMedium: CarrierMedium) => {
    form.setValue("medium", nextMedium, { shouldValidate: true });
    setAllowLossyOverride(false);
    if (selectedFile) {
      const check = validateCarrierFile(selectedFile, nextMedium);
      if (!check.ok) {
        setSelectedFile(null);
        setFileWarning(null);
        setFileError(check.error);
      } else {
        setFileError(null);
        setFileWarning(check.warning ?? null);
      }
    }
  };

  const handleCancelRun = () => {
    abortEmbedSignal();
    setIsProcessing(false);
    setProgress(0);
    setSteps([...BASE_ENCODE_STEPS]);
    toast.info("Embedding cancelled.");
  };

  const handleResetAll = () => {
    abortEmbedSignal();
    setIsProcessing(false);
    setProgress(0);
    setArtifact(null);
    setSelectedFile(null);
    setFileError(null);
    setFileWarning(null);
    setAllowLossyOverride(false);
    setSteps([...BASE_ENCODE_STEPS]);
    setStepIndex(0);
    form.reset();
  };

  const executeEmbed = React.useCallback(
    async (values: EncryptFormValues) => {
      if (!selectedFile) {
        setFileError("Please select a carrier file before encrypting.");
        setStepIndex(0);
        return;
      }

      const signal = createEmbedSignal();
      setArtifact(null);
      setFileError(null);
      setProgress(10);
      setSteps([
        { ...BASE_ENCODE_STEPS[0]!, status: "running" },
        { ...BASE_ENCODE_STEPS[1]!, status: "pending" },
        { ...BASE_ENCODE_STEPS[2]!, status: "pending" },
      ]);
      setIsProcessing(true);

      try {
        const rawBuffer = new Uint8Array(await selectedFile.arrayBuffer());
        if (signal.aborted) {
          throw new DOMException("Operation cancelled", "AbortError");
        }

        const trimmedHint = values.hint?.trim();

        if (values.medium === "text") {
          updateStepAt(0, "done");
          updateStepAt(1, "running", "Running Argon2id + AES-256-GCM in worker");
          const carrierText = new TextDecoder().decode(rawBuffer);
          const stegoText = await runTextEmbedInWorker(
            {
              carrierText,
              message: values.message,
              password: values.password,
              ...(trimmedHint ? { hint: trimmedHint } : {}),
            },
            {
              signal,
              onProgress: (pct, stage) => {
                setProgress(pct);
                if (pct < 60) {
                  updateStepAt(1, "running", stage);
                } else {
                  updateStepAt(1, "done");
                  updateStepAt(2, "running", stage);
                }
              },
            },
          );
          updateStepAt(2, "done");
          setProgress(100);
          setArtifact({
            fileName: selectedFile.name,
            mimeType: selectedFile.type || "text/plain;charset=utf-8",
            bytes: new TextEncoder().encode(stegoText),
          });
        } else if (values.medium === "audio") {
          const policy = evaluateAudioFormat(rawBuffer, selectedFile.type, allowLossyOverride);
          if (policy.requiresConsentOrRejection) {
            throw new Error(
              policy.reason ??
                "Lossy audio format requires explicit override or a PCM WAV carrier.",
            );
          }
          updateStepAt(0, "done");
          updateStepAt(1, "running", "Encrypting payload and embedding into WAV PCM");
          const stegoWav = await runWavEmbedInWorker(
            {
              wavBytes: rawBuffer,
              message: values.message,
              password: values.password,
              ...(trimmedHint ? { hint: trimmedHint } : {}),
            },
            {
              signal,
              onProgress: (pct, stage) => {
                setProgress(pct);
                if (pct < 55) {
                  updateStepAt(1, "running", stage);
                } else {
                  updateStepAt(1, "done");
                  updateStepAt(2, "running", stage);
                }
              },
            },
          );
          updateStepAt(2, "done");
          setProgress(100);
          setArtifact({
            fileName: selectedFile.name.toLowerCase().endsWith(".wav")
              ? selectedFile.name
              : `${selectedFile.name.replace(/\.[^.]+$/, "")}.wav`,
            mimeType: "audio/wav",
            bytes: stegoWav,
          });
        } else if (values.medium === "image") {
          const formatCheck = evaluateImageFormat(rawBuffer, selectedFile.type, allowLossyOverride);
          if (formatCheck.requiresConsentOrRejection) {
            throw new Error(
              formatCheck.reason ?? "Lossy image format requires explicit PNG conversion consent.",
            );
          }
          const rgba = await decodeImageFileToRgba(selectedFile);
          const maxBytes = imageCodec.capacity(rgba);
          updateStepAt(0, "done", `Capacity: ${maxBytes.toLocaleString()} bytes`);
          updateStepAt(1, "running", "Deriving key & encrypting envelope");

          const envelope = await encryptToEnvelope({
            message: values.message,
            password: values.password,
            medium: "image",
            ...(trimmedHint ? { hint: trimmedHint } : {}),
          });
          if (envelope.length > maxBytes) {
            throw new RangeError(
              `Encrypted payload (${envelope.length} bytes) exceeds image capacity (${maxBytes} bytes).`,
            );
          }

          updateStepAt(1, "done");
          updateStepAt(2, "running", "Embedding envelope into RGB LSBs");
          const stegoRgba = await imageCodec.embed(rgba, envelope, {
            mode: "adaptive",
            signal,
            onProgress: (pct, stage) => {
              setProgress(50 + Math.round(pct * 0.35));
              updateStepAt(2, "running", stage);
            },
          });
          const psnr = computeImagePsnrDb(rgba.data, stegoRgba.data, rgba.width, rgba.height);
          const pngBytes = await encodeRgbaToPngBytes(
            stegoRgba.width,
            stegoRgba.height,
            stegoRgba.data,
          );
          updateStepAt(2, "done");
          setProgress(100);
          setArtifact({
            fileName: selectedFile.name.toLowerCase().endsWith(".png")
              ? selectedFile.name
              : `${selectedFile.name.replace(/\.[^.]+$/, "")}.png`,
            mimeType: "image/png",
            bytes: pngBytes,
            fidelityNote: Number.isFinite(psnr)
              ? `PSNR ${psnr.toFixed(1)} dB`
              : "Lossless identity",
          });
        } else {
          const containerCheck = evaluateVideoContainer(
            rawBuffer,
            selectedFile.type,
            allowLossyOverride,
          );
          if (containerCheck.requiresConsentOrRejection) {
            throw new Error(
              containerCheck.reason ??
                "Video container requires explicit warning acknowledgment before frame embedding.",
            );
          }
          const carrier = await extractVideoFramesFromFile(selectedFile);
          const maxBytes = videoCodec.capacity(carrier);
          updateStepAt(0, "done", `${carrier.frames.length} frames · ${maxBytes} bytes max`);
          updateStepAt(1, "running", "Deriving key & encrypting envelope");

          const envelope = await encryptToEnvelope({
            message: values.message,
            password: values.password,
            medium: "video",
            ...(trimmedHint ? { hint: trimmedHint } : {}),
          });
          if (envelope.length > maxBytes) {
            throw new RangeError(
              `Encrypted payload (${envelope.length} bytes) exceeds frame capacity (${maxBytes} bytes).`,
            );
          }

          updateStepAt(1, "done");
          updateStepAt(2, "running", "Embedding across video frame sequence");
          const stegoCarrier = await videoCodec.embed(carrier, envelope, {
            signal,
            onProgress: (pct) => setProgress(55 + Math.round(pct * 0.4)),
          });
          const meanPsnr = computeVideoMeanPsnrDb(
            carrier.frames,
            stegoCarrier.frames,
            carrier.width,
            carrier.height,
          );
          const packedFrames = new Uint8Array(
            stegoCarrier.frames.reduce((sum, f) => sum + f.length, 0),
          );
          let writePos = 0;
          for (const frame of stegoCarrier.frames) {
            packedFrames.set(frame, writePos);
            writePos += frame.length;
          }
          updateStepAt(2, "done");
          setProgress(100);
          setArtifact({
            fileName: `${selectedFile.name.replace(/\.[^.]+$/, "")}.rgba`,
            mimeType: "application/octet-stream",
            bytes: packedFrames,
            fidelityNote: Number.isFinite(meanPsnr)
              ? `Mean Frame PSNR ${meanPsnr.toFixed(1)} dB`
              : "Lossless identity",
          });
        }

        form.setValue("password", "");
        form.setValue("confirmPassword", "");
        form.setValue("message", "");
        toast.success("Payload encrypted and embedded. Secret fields cleared.");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Embedding failed.";
        setFileError(msg);
        toast.error(msg);
        setSteps((prev) =>
          prev.map((s) => (s.status === "running" ? { ...s, status: "error", detail: msg } : s)),
        );
      } finally {
        clearEmbedSignal();
        setIsProcessing(false);
      }
    },
    [allowLossyOverride, form, selectedFile],
  );

  const handleDownloadArtifact = () => {
    if (!artifact) return;
    const blob = new Blob([toArrayBufferCopy(artifact.bytes)], { type: artifact.mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = artifact.fileName;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded "${artifact.fileName}".`);
  };

  const passwordError = form.formState.errors.password?.message;
  const confirmPasswordError = form.formState.errors.confirmPassword?.message;
  const hintError = form.formState.errors.hint?.message;

  return (
    <Card className="workbench-surface space-y-6">
      <CardHeader className="border-b border-[var(--border-subtle)] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-widest text-cyan-400">
              STAGE 01 // ENCRYPT &amp; WEAVE
            </p>
            <CardTitle className="mt-1 flex items-center gap-2 font-display text-lg">
              <Lock className="h-4 w-4 text-cyan-400" />
              Encrypt &amp; Embed
            </CardTitle>
            <CardDescription className="text-xs">
              Local browser execution — plaintext, passwords, and hints never leave this tab.
            </CardDescription>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={handleResetAll}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
        </div>

        {/* Live Payload & Carrier Readout Strip */}
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 p-2.5 font-mono text-[11px]">
          <div>
            <span className="block text-[9px] text-[var(--text-muted)]">PAYLOAD</span>
            <span className="text-cyan-300">{utf8Bytes} B</span>
          </div>
          <div>
            <span className="block text-[9px] text-[var(--text-muted)]">CODEC</span>
            <span className="uppercase text-[var(--text-primary)]">{medium}</span>
          </div>
          <div>
            <span className="block text-[9px] text-[var(--text-muted)]">HINT</span>
            <span className="text-indigo-300">{hintVal?.trim() ? "ATTACHED" : "NONE"}</span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        <Stepper steps={WIZARD_STEPS} currentStep={stepIndex} />

        {artifact ? (
          <div className="space-y-4 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.07] p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div className="space-y-1">
                <h4 className="font-display font-semibold text-[var(--text-primary)]">
                  Payload Embedded &amp; Sealed
                </h4>
                <p className="text-sm text-[var(--text-secondary)]">
                  Ready to export as{" "}
                  <span className="font-mono text-cyan-300">{artifact.fileName}</span> (
                  {(artifact.bytes.length / 1024).toFixed(1)} KB
                  {artifact.fidelityNote ? ` · ${artifact.fidelityNote}` : ""}). Secret fields have
                  been wiped.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button type="button" onClick={handleDownloadArtifact}>
                <Download className="h-4 w-4" />
                Download Carrier
              </Button>
              <Button type="button" variant="secondary" onClick={handleResetAll}>
                Start Another
              </Button>
            </div>
          </div>
        ) : isProcessing ? (
          <div className="space-y-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-5">
            <ProgressTimeline steps={steps} percent={progress} />
            <div className="flex justify-end">
              <Button type="button" variant="danger" size="sm" onClick={handleCancelRun}>
                <XCircle className="h-4 w-4" />
                Cancel Run
              </Button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={form.handleSubmit((values) => {
              void executeEmbed(values);
            })}
            className="space-y-6"
            noValidate
          >
            {stepIndex === 0 && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                    1. Select Carrier Medium
                  </span>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {MEDIUM_OPTIONS.map((opt) => {
                      const active = opt.id === medium;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleMediumChange(opt.id)}
                          aria-pressed={active}
                          className={`rounded-xl border px-3.5 py-2.5 text-left font-mono text-xs font-medium transition-all cursor-pointer ${
                            active
                              ? "border-cyan-400 bg-cyan-400/15 text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.12)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 text-[var(--text-secondary)] hover:border-slate-500"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Sample Inputs
                  </span>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        { id: "image", label: "Sample Image" },
                        { id: "video", label: "Sample Video" },
                        { id: "audio", label: "Sample Audio" },
                        { id: "text", label: "Sample Text" },
                      ] as const
                    ).map((sample) => (
                      <Button
                        key={sample.id}
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={async () => {
                          const file = await createSampleCarrierFile(sample.id);
                          const url = URL.createObjectURL(file);
                          const link = document.createElement("a");
                          link.href = url;
                          link.download = file.name;
                          link.click();
                          URL.revokeObjectURL(url);
                          toast.success(`Downloaded "${file.name}". Upload it manually below.`);
                        }}
                      >
                        {sample.label}
                      </Button>
                    ))}
                  </div>
                </div>

                <FileDropzone
                  accept={activeMediumConfig.accept}
                  label={`Drop a ${activeMediumConfig.label.toLowerCase()} file or click to select`}
                  helperText="Processed locally in browser — never uploaded"
                  onFileSelect={handleFileChosen}
                />

                {fileError && (
                  <p role="alert" className="font-mono text-xs text-rose-400">
                    {fileError}
                  </p>
                )}

                {fileWarning && (
                  <div className="space-y-2.5">
                    <ToastBanner
                      variant="warning"
                      title="Carrier Format Notice"
                      description={fileWarning}
                    />
                    {(medium === "image" || medium === "audio" || medium === "video") && (
                      <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowLossyOverride}
                          onChange={(e) => setAllowLossyOverride(e.target.checked)}
                          className="h-4 w-4 rounded accent-cyan-400"
                        />
                        <span>
                          I understand potential lossy compression risk and want to proceed with
                          this carrier.
                        </span>
                      </label>
                    )}
                  </div>
                )}

                {selectedFile && (
                  <div className="flex items-center justify-between rounded-xl border border-cyan-400/25 bg-[var(--bg-canvas)]/80 px-4 py-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileCheck2 className="h-4 w-4 shrink-0 text-cyan-400" />
                      <span className="truncate font-mono text-[var(--text-primary)]">
                        {selectedFile.name}
                      </span>
                    </div>
                    <span className="ml-3 shrink-0 font-mono text-cyan-300">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </span>
                  </div>
                )}

                <div className="flex justify-end">
                  <Button type="button" disabled={!selectedFile} onClick={() => setStepIndex(1)}>
                    Continue to Message &amp; Key
                  </Button>
                </div>
              </div>
            )}

            {stepIndex === 1 && (
              <div className="space-y-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="encrypt-message"
                    className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]"
                  >
                    Secret Message
                  </label>
                  <textarea
                    id="encrypt-message"
                    rows={4}
                    placeholder="Write the secret message to embed inside the carrier..."
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-3.5 font-mono text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-cyan-400/70 focus:outline-none"
                    {...form.register("message")}
                  />
                  {form.formState.errors.message && (
                    <p role="alert" className="font-mono text-xs text-rose-400">
                      {form.formState.errors.message.message}
                    </p>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Input
                      id="encrypt-password"
                      type="password"
                      autoComplete="new-password"
                      label="Encryption Password"
                      placeholder="At least 8 characters"
                      {...(passwordError !== undefined ? { error: passwordError } : {})}
                      {...form.register("password")}
                    />
                    <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                      Strength: <span className="text-cyan-300">{strength.label}</span> (
                      {strength.score}/4)
                    </p>
                  </div>

                  <Input
                    id="encrypt-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    label="Confirm Password"
                    placeholder="Re-enter password"
                    {...(confirmPasswordError !== undefined ? { error: confirmPasswordError } : {})}
                    {...form.register("confirmPassword")}
                  />
                </div>

                <div className="space-y-2">
                  <Input
                    id="encrypt-hint"
                    type="text"
                    label="Optional Hint (Visible Before Password)"
                    placeholder="e.g., First word of our meeting spot"
                    {...(hintError !== undefined ? { error: hintError } : {})}
                    {...form.register("hint")}
                  />
                  <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <Eye className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span>
                      The hint is visible to anyone who receives this file. Do not put the password
                      or the secret in the hint.
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <Button type="button" variant="secondary" onClick={() => setStepIndex(0)}>
                    Back
                  </Button>
                  <Button
                    type="button"
                    onClick={async () => {
                      const valid = await form.trigger([
                        "message",
                        "password",
                        "confirmPassword",
                        "hint",
                      ]);
                      if (valid) setStepIndex(2);
                    }}
                  >
                    Review &amp; Confirm
                  </Button>
                </div>
              </div>
            )}

            {stepIndex === 2 && (
              <div className="space-y-5">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-4 text-xs space-y-2 font-mono">
                  <p className="text-[var(--text-secondary)]">
                    CARRIER MEDIUM:{" "}
                    <span className="text-[var(--text-primary)] uppercase">{medium}</span>
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    SOURCE FILE:{" "}
                    <span className="text-[var(--text-primary)]">
                      {selectedFile?.name ?? "None selected"}
                    </span>
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    MESSAGE LENGTH:{" "}
                    <span className="text-cyan-300">
                      {form.getValues("message").length} chars ({utf8Bytes} B)
                    </span>
                  </p>
                  <p className="text-[var(--text-secondary)]">
                    HINT PRESENT:{" "}
                    <span className="text-cyan-300">
                      {form.getValues("hint")?.trim() ? "Yes (public header)" : "No"}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 space-y-3">
                  <div className="flex items-start gap-2.5 text-xs text-rose-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <p>
                      If you lose this password, the message cannot be recovered. Whisper Pixels has
                      no server and no reset.
                    </p>
                  </div>
                  <label className="flex items-center gap-2.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded accent-cyan-400"
                      {...form.register("acknowledgeNoRecovery")}
                    />
                    <span>I understand there is no password recovery if I forget my key.</span>
                  </label>
                  {form.formState.errors.acknowledgeNoRecovery && (
                    <p role="alert" className="font-mono text-xs text-rose-400">
                      {form.formState.errors.acknowledgeNoRecovery.message}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <Button type="button" variant="secondary" onClick={() => setStepIndex(1)}>
                    Back
                  </Button>
                  <Button type="submit" disabled={!acknowledgeNoRecovery}>
                    <Lock className="h-4 w-4" />
                    Encrypt &amp; Embed Now
                  </Button>
                </div>
              </div>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  );
}
