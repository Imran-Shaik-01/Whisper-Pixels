import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Lock,
  FileCheck2,
  XCircle,
  Loader2,
  FileUp,
  Download,
  ClipboardCopy,
  ClipboardCheck,
} from "lucide-react";
import { encryptToEnvelope } from "../../crypto";
import { encryptFormSchema, validateCarrierFile, type EncryptFormValues } from "../../lib/schemas";
import type { CarrierMedium } from "../../mocks/stegoMock";
import { evaluateAudioFormat } from "../../stego/audio";
import { computeImagePsnrDb, evaluateImageFormat, ImageLsbCodec } from "../../stego/image";
import { evaluateVideoContainer } from "../../stego/video";
import { runTextEmbedInWorker, runWavEmbedInWorker } from "../../workers/workerRunner";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { FileDropzone } from "../ui/file-dropzone";
import { Input } from "../ui/input";
import { ProgressTimeline, type TimelineStep } from "../ui/progress-timeline";
import { ToastBanner } from "../ui/toast";

const SAMPLE_FILES: readonly {
  id: CarrierMedium;
  label: string;
  fileName: string;
  href: string;
}[] = [
  {
    id: "image",
    label: "Sample Image",
    fileName: "sample-image.png",
    href: "/samples/sample-carrier.png",
  },
  {
    id: "audio",
    label: "Sample Audio",
    fileName: "sample-audio.wav",
    href: "/samples/sample-carrier.wav",
  },
  {
    id: "video",
    label: "Sample Video",
    fileName: "sample-video.mp4",
    href: "/samples/sample-carrier.mp4",
  },
  {
    id: "text",
    label: "Sample Text",
    fileName: "sample-text.txt",
    href: "/samples/sample-carrier.txt",
  },
];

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
    title: "Validate file & format",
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
    title: "Embed into selected media",
    detail: "Preserving the selected file in browser memory",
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

function removeCarrierWord(value: string): string {
  return value.replace(/\bcarrier\b/gi, "file");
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

export function EncryptFlow() {
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [fileWarning, setFileWarning] = React.useState<string | null>(null);
  const [carrierText, setCarrierText] = React.useState("");
  const [clipboardFallback, setClipboardFallback] = React.useState<string | null>(null);
  const [clipboardCopied, setClipboardCopied] = React.useState(false);
  const [dropzoneRevision, setDropzoneRevision] = React.useState(0);
  const [allowLossyOverride, setAllowLossyOverride] = React.useState(false);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [steps, setSteps] = React.useState<TimelineStep[]>([...BASE_ENCODE_STEPS]);
  const changeFileInputRef = React.useRef<HTMLInputElement>(null);
  const carrierTextReadRef = React.useRef(0);

  const form = useForm<EncryptFormValues>({
    resolver: zodResolver(encryptFormSchema),
    mode: "onChange",
    defaultValues: {
      medium: "image",
      message: "",
      password: "",
      hint: "",
    },
  });

  const medium = useWatch({ control: form.control, name: "medium" });
  const activeMediumConfig = MEDIUM_OPTIONS.find((opt) => opt.id === medium) ?? MEDIUM_OPTIONS[0]!;
  const previewUrl = React.useMemo(
    () => (selectedFile ? URL.createObjectURL(selectedFile) : null),
    [selectedFile],
  );
  React.useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  React.useEffect(() => {
    return () => {
      abortEmbedSignal();
    };
  }, []);

  const updateStepAt = (index: number, status: TimelineStep["status"], detail?: string) => {
    setSteps((prev) =>
      prev.map((step, idx) =>
        idx === index
          ? {
              ...step,
              status,
              ...(detail !== undefined ? { detail: removeCarrierWord(detail) } : {}),
            }
          : step,
      ),
    );
  };

  const handleFileChosen = (file: File, nextMedium: CarrierMedium = medium) => {
    const textReadId = ++carrierTextReadRef.current;
    const check = validateCarrierFile(file, nextMedium);
    if (!check.ok) {
      setSelectedFile(null);
      setCarrierText("");
      setFileWarning(null);
      setAllowLossyOverride(false);
      setFileError(removeCarrierWord(check.error));
      return;
    }
    setFileError(
      nextMedium === "video"
        ? "Video files are not currently supported because encrypted output cannot be returned in the original format without risking the hidden message."
        : null,
    );
    setFileWarning(
      nextMedium === "video" || nextMedium === "text"
        ? null
        : check.warning
          ? removeCarrierWord(check.warning)
          : null,
    );
    setAllowLossyOverride(false);
    setSelectedFile(file);
    setCarrierText("");
    if (nextMedium === "text") {
      void file
        .text()
        .then((text) => {
          if (carrierTextReadRef.current === textReadId) setCarrierText(text);
        })
        .catch((err: unknown) => {
          if (carrierTextReadRef.current === textReadId) {
            setFileError(
              removeCarrierWord(
                err instanceof Error ? err.message : "Could not read the text file.",
              ),
            );
          }
        });
    }
  };

  const handleMediumChange = (nextMedium: CarrierMedium) => {
    if (nextMedium === medium) return;
    carrierTextReadRef.current += 1;
    form.setValue("medium", nextMedium, { shouldValidate: true });
    setSelectedFile(null);
    setCarrierText("");
    setFileError(null);
    setFileWarning(null);
    setAllowLossyOverride(false);
  };

  const handleCancelRun = () => {
    abortEmbedSignal();
    setIsProcessing(false);
    setProgress(0);
    setSteps([...BASE_ENCODE_STEPS]);
  };

  const resetForm = form.reset;
  const handleResetAll = React.useCallback(() => {
    abortEmbedSignal();
    setIsProcessing(false);
    setProgress(0);
    setSelectedFile(null);
    setCarrierText("");
    setClipboardFallback(null);
    setClipboardCopied(false);
    setFileError(null);
    setFileWarning(null);
    setAllowLossyOverride(false);
    setDropzoneRevision((revision) => revision + 1);
    setSteps([...BASE_ENCODE_STEPS]);
    resetForm();
  }, [resetForm]);

  const executeEmbed = React.useCallback(
    async (values: EncryptFormValues) => {
      const carrierFile =
        values.medium === "text" && !selectedFile
          ? new File([carrierText], "text-input.txt", { type: "text/plain;charset=utf-8" })
          : selectedFile;
      if (!carrierFile || (values.medium === "text" && !carrierText.trim())) {
        setFileError(
          values.medium === "text"
            ? "Enter some text or upload a TXT file before encrypting."
            : "Please select a file before encrypting.",
        );
        return;
      }

      const startedAt = Date.now();
      const signal = createEmbedSignal();
      setFileError(null);
      setClipboardFallback(null);
      setClipboardCopied(false);
      setProgress(10);
      setSteps([
        { ...BASE_ENCODE_STEPS[0]!, status: "running" },
        { ...BASE_ENCODE_STEPS[1]!, status: "pending" },
        { ...BASE_ENCODE_STEPS[2]!, status: "pending" },
      ]);
      setIsProcessing(true);

      try {
        const rawBuffer =
          values.medium === "text"
            ? new TextEncoder().encode(carrierText)
            : new Uint8Array(await carrierFile.arrayBuffer());
        if (signal.aborted) {
          throw new DOMException("Operation cancelled", "AbortError");
        }

        const trimmedHint = values.hint?.trim();
        let generatedArtifact: PreparedArtifact | null = null;
        let generatedText: string | null = null;

        if (values.medium === "text") {
          updateStepAt(0, "done");
          updateStepAt(1, "running", "Running Argon2id + AES-256-GCM in worker");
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
          if (selectedFile) {
            generatedArtifact = {
              fileName: selectedFile.name,
              mimeType: selectedFile.type || "text/plain;charset=utf-8",
              bytes: new TextEncoder().encode(stegoText),
            };
          } else {
            generatedText = stegoText;
          }
        } else if (values.medium === "audio") {
          const policy = evaluateAudioFormat(rawBuffer, carrierFile.type, allowLossyOverride);
          if (policy.requiresConsentOrRejection) {
            throw new Error(
              policy.reason ?? "Lossy audio format requires explicit override or a PCM WAV file.",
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
          generatedArtifact = {
            fileName: carrierFile.name.toLowerCase().endsWith(".wav")
              ? carrierFile.name
              : `${carrierFile.name.replace(/\.[^.]+$/, "")}.wav`,
            mimeType: "audio/wav",
            bytes: stegoWav,
          };
        } else if (values.medium === "image") {
          const formatCheck = evaluateImageFormat(rawBuffer, carrierFile.type, allowLossyOverride);
          if (formatCheck.requiresConsentOrRejection) {
            throw new Error(
              formatCheck.reason ?? "Lossy image format requires explicit PNG conversion consent.",
            );
          }
          const rgba = await decodeImageFileToRgba(carrierFile);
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
          generatedArtifact = {
            fileName: carrierFile.name.toLowerCase().endsWith(".png")
              ? carrierFile.name
              : `${carrierFile.name.replace(/\.[^.]+$/, "")}.png`,
            mimeType: "image/png",
            bytes: pngBytes,
            fidelityNote: Number.isFinite(psnr)
              ? `PSNR ${psnr.toFixed(1)} dB`
              : "Lossless identity",
          };
        } else {
          const containerCheck = evaluateVideoContainer(rawBuffer, carrierFile.type);
          if (!containerCheck.supported) {
            throw new Error(containerCheck.reason ?? "Video output is not currently supported.");
          }
        }

        if (!generatedArtifact && generatedText === null) {
          throw new Error("The encrypted file could not be prepared for download.");
        }
        await new Promise<void>((resolve) =>
          window.setTimeout(resolve, Math.max(0, 3500 - (Date.now() - startedAt))),
        );
        if (signal.aborted) return;
        if (generatedText !== null) {
          try {
            await navigator.clipboard.writeText(generatedText);
            setClipboardCopied(true);
            await new Promise<void>((resolve) => window.setTimeout(resolve, 1400));
          } catch {
            setClipboardFallback(generatedText);
            setClipboardCopied(false);
            throw new Error(
              "Could not copy the encrypted text automatically. Use the copy option below.",
            );
          }
        } else if (generatedArtifact) {
          const blob = new Blob([toArrayBufferCopy(generatedArtifact.bytes)], {
            type: generatedArtifact.mimeType,
          });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = generatedArtifact.fileName;
          document.body.append(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
        handleResetAll();
      } catch (err) {
        if (signal.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
        const msg = removeCarrierWord(err instanceof Error ? err.message : "Embedding failed.");
        setFileError(msg);
        setSteps((prev) =>
          prev.map((s) => (s.status === "running" ? { ...s, status: "error", detail: msg } : s)),
        );
      } finally {
        clearEmbedSignal();
        setIsProcessing(false);
      }
    },
    [allowLossyOverride, carrierText, handleResetAll, selectedFile],
  );

  const passwordError = form.formState.errors.password?.message;
  const hintError = form.formState.errors.hint?.message;
  const handleCopyFallback = async () => {
    if (!clipboardFallback) return;
    try {
      await navigator.clipboard.writeText(clipboardFallback);
      setClipboardCopied(true);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 1400));
      handleResetAll();
    } catch (err) {
      setFileError(
        removeCarrierWord(
          err instanceof Error ? err.message : "Clipboard access failed. Please try again.",
        ),
      );
    }
  };

  return (
    <div className="space-y-6">
      <Card className="workbench-surface">
        <CardContent className="space-y-5">
          {clipboardCopied ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4 text-sm text-emerald-200"
            >
              <ClipboardCheck className="h-4 w-4 shrink-0" />
              Encrypted text copied to clipboard.
            </div>
          ) : isProcessing ? (
            <div className="space-y-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-5">
              <div className="flex items-center gap-2 text-sm font-medium text-cyan-200">
                <Loader2 className="h-4 w-4 animate-spin" />
                Securing your message and preparing the file…
              </div>
              <ProgressTimeline steps={steps} percent={progress} />
              <div className="flex justify-end">
                <Button type="button" variant="danger" size="sm" onClick={handleCancelRun}>
                  <XCircle className="h-4 w-4" />
                  Cancel Run
                </Button>
              </div>
            </div>
          ) : clipboardFallback ? (
            <div className="space-y-4 rounded-xl border border-amber-500/30 bg-[var(--bg-canvas)]/80 p-5">
              <p className="text-sm text-[var(--text-secondary)]">
                Automatic copying was blocked. Copy the encrypted text below instead.
              </p>
              <textarea
                aria-label="Encrypted text"
                readOnly
                value={clipboardFallback}
                rows={7}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-black/60 p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)]"
              />
              {fileError && (
                <p role="alert" className="font-mono text-xs text-rose-400">
                  {fileError}
                </p>
              )}
              <Button type="button" onClick={() => void handleCopyFallback()}>
                <ClipboardCopy className="h-4 w-4" />
                Copy encrypted text
              </Button>
            </div>
          ) : (
            <form
              onSubmit={form.handleSubmit((values) => {
                void executeEmbed(values);
              })}
              className="space-y-6"
              noValidate
            >
              <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
                <div className="space-y-3">
                  <div className="space-y-2">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                      Media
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

                  <input
                    ref={changeFileInputRef}
                    type="file"
                    accept={activeMediumConfig.accept}
                    hidden
                    aria-hidden="true"
                    tabIndex={-1}
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      if (file) handleFileChosen(file);
                      event.currentTarget.value = "";
                    }}
                  />

                  {medium === "text" ? (
                    <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <label
                            htmlFor="text-content"
                            className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]"
                          >
                            Text
                          </label>
                          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                            Type or paste text to copy the encrypted result, or upload a TXT file to
                            download it.
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          {selectedFile && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedFile(null);
                                setFileError(null);
                                setFileWarning(null);
                              }}
                            >
                              Type instead
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => changeFileInputRef.current?.click()}
                          >
                            <FileUp className="h-3.5 w-3.5" />
                            {selectedFile ? "Change TXT" : "Upload TXT"}
                          </Button>
                        </div>
                      </div>
                      {selectedFile && (
                        <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                          <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                          <span className="truncate font-mono">{selectedFile.name}</span>
                          <span className="shrink-0">
                            {(selectedFile.size / 1024).toFixed(1)} KB
                          </span>
                        </div>
                      )}
                      <textarea
                        id="text-content"
                        rows={7}
                        value={carrierText}
                        onChange={(event) => {
                          carrierTextReadRef.current += 1;
                          setCarrierText(event.target.value);
                        }}
                        placeholder="Type or paste text here…"
                        className="w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-black/60 p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-cyan-400/70 focus:outline-none"
                      />
                    </div>
                  ) : selectedFile && previewUrl ? (
                    <div className="space-y-3 rounded-xl border border-cyan-400/25 bg-[var(--bg-canvas)]/80 p-3">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileCheck2 className="h-4 w-4 shrink-0 text-cyan-400" />
                          <span className="truncate font-mono text-[var(--text-primary)]">
                            {selectedFile.name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <span className="font-mono text-cyan-300">
                            {(selectedFile.size / 1024).toFixed(1)} KB
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => changeFileInputRef.current?.click()}
                          >
                            Change
                          </Button>
                        </div>
                      </div>
                      {medium === "image" && (
                        <img
                          src={previewUrl}
                          alt="Selected file preview"
                          className="max-h-56 w-full rounded-lg bg-black object-contain"
                        />
                      )}
                      {medium === "audio" && <audio src={previewUrl} controls className="w-full" />}
                      {medium === "video" && (
                        <video
                          src={previewUrl}
                          controls
                          className="max-h-56 w-full rounded-lg bg-black"
                        />
                      )}
                    </div>
                  ) : (
                    <FileDropzone
                      key={dropzoneRevision}
                      accept={activeMediumConfig.accept}
                      label={`Drop your ${activeMediumConfig.label.toLowerCase()} file or click to browse`}
                      helperText={`Choose ${medium === "image" ? "an" : "a"} ${activeMediumConfig.label.toLowerCase()} file`}
                      onFileSelect={(file) => {
                        handleFileChosen(file);
                        setDropzoneRevision((revision) => revision + 1);
                      }}
                    />
                  )}

                  {fileError && (
                    <p role="alert" className="font-mono text-xs text-rose-400">
                      {fileError}
                    </p>
                  )}

                  {fileWarning && (
                    <div className="space-y-2.5">
                      <ToastBanner
                        variant="warning"
                        title="File Format Notice"
                        description={fileWarning}
                      />
                      {(medium === "image" || medium === "audio") && (
                        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={allowLossyOverride}
                            onChange={(e) => setAllowLossyOverride(e.target.checked)}
                            className="h-4 w-4 rounded accent-cyan-400"
                          />
                          <span>
                            I understand potential lossy compression risk and want to proceed with
                            this file.
                          </span>
                        </label>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="encrypt-message"
                      className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)]"
                    >
                      Message
                    </label>
                    <textarea
                      id="encrypt-message"
                      rows={6}
                      placeholder="Write the secret message to embed..."
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-3.5 font-mono text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-cyan-400/70 focus:outline-none"
                      {...form.register("message")}
                    />
                    {form.formState.errors.message && (
                      <p role="alert" className="font-mono text-xs text-rose-400">
                        {form.formState.errors.message.message}
                      </p>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      id="encrypt-password"
                      type="password"
                      autoComplete="new-password"
                      label="Password"
                      placeholder="Enter a password"
                      {...(passwordError !== undefined ? { error: passwordError } : {})}
                      {...form.register("password")}
                    />

                    <Input
                      id="encrypt-hint"
                      type="text"
                      label="Hint (optional)"
                      placeholder="Enter a hint"
                      {...(hintError !== undefined ? { error: hintError } : {})}
                      {...form.register("hint")}
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={medium === "text" ? !carrierText.trim() : !selectedFile}
                    className="w-full"
                  >
                    <Lock className="h-4 w-4" />
                    Encrypt
                  </Button>
                </div>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card className="workbench-surface space-y-4">
        <div>
          <h3 className="text-sm font-medium text-[var(--text-primary)]">Sample files</h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Download an example, then upload it above when you are ready.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SAMPLE_FILES.map((sample) => (
            <div
              key={sample.id}
              className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70"
            >
              <div className="flex h-28 items-center justify-center bg-black">
                {sample.id === "image" && (
                  <img
                    src={sample.href}
                    alt={sample.label}
                    className="h-full w-full object-cover"
                  />
                )}
                {sample.id === "audio" && <audio src={sample.href} controls className="w-[90%]" />}
                {sample.id === "video" && (
                  <video
                    src={sample.href}
                    muted
                    playsInline
                    controls
                    className="h-full w-full object-cover"
                  />
                )}
                {sample.id === "text" && (
                  <pre className="h-full w-full overflow-hidden p-3 font-mono text-[10px] leading-relaxed text-zinc-400">
                    Whisper Pixels sample note. This text stays visible...
                  </pre>
                )}
              </div>
              <div className="space-y-2 border-t border-[var(--border-subtle)] px-3 py-2.5">
                <div>
                  <p className="text-xs font-medium text-[var(--text-primary)]">{sample.label}</p>
                  <p className="font-mono text-[10px] text-[var(--text-muted)]">
                    {sample.fileName}
                  </p>
                </div>
                <a
                  href={sample.href}
                  download={sample.fileName}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 text-xs text-[var(--text-primary)] transition-colors hover:border-cyan-400/60 hover:bg-cyan-400/10"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
