import * as React from "react";
import {
  CheckCircle2,
  FileCheck2,
  FileUp,
  Layers,
  Loader2,
  Lock,
  RotateCcw,
  ScanSearch,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";
import { deserializeEnvelope, type ParsedEnvelopeHeader } from "../../crypto";
import { MAX_FILE_BYTES } from "../../lib/schemas";
import type { CarrierMedium } from "../../mocks/stegoMock";
import { parseWavBytes, WavLsbCodec } from "../../stego/audio";
import { ImageLsbCodec } from "../../stego/image";
import { ZeroWidthTextCodec } from "../../stego";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { FileDropzone } from "../ui/file-dropzone";

const MEDIA_ACCEPT =
  "image/*,audio/*,video/*,text/plain,text/markdown,.png,.jpg,.jpeg,.webp,.bmp,.wav,.mp3,.aac,.ogg,.mp4,.webm,.mov,.avi,.txt,.md,.markdown";

const imageCodec = new ImageLsbCodec();
const wavCodec = new WavLsbCodec();
const textCodec = new ZeroWidthTextCodec();

interface MediaFileFieldProps {
  readonly title: string;
  readonly eyebrow: string;
  readonly description: string;
  readonly file: File | null;
  readonly disabled: boolean;
  readonly onSelect: (file: File) => void;
  readonly onClear: () => void;
}

interface InspectionResult {
  readonly medium: CarrierMedium;
  readonly header: ParsedEnvelopeHeader;
  readonly envelopeBytes: number;
  readonly ciphertextBytes: number;
  readonly ciphertextSample: string;
  readonly imageDifference?: ImageDifference;
}

interface ImageDifference {
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly encryptedWidth: number;
  readonly encryptedHeight: number;
  readonly dimensionsMatch: boolean;
  readonly changedPixels: number | null;
  readonly changedChannels: number | null;
  readonly lsbFlips: number | null;
  readonly sample: readonly boolean[];
}

interface JourneyStep {
  readonly title: string;
  readonly detail: string;
  readonly icon: LucideIcon;
}

function getFileMedium(file: File): CarrierMedium | null {
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();

  if (mime.startsWith("image/") || /\.(png|jpe?g|webp|bmp)$/.test(name)) return "image";
  if (mime.startsWith("audio/") || /\.(wav|mp3|aac|ogg|m4a)$/.test(name)) return "audio";
  if (mime.startsWith("video/") || /\.(mp4|webm|mov|avi)$/.test(name)) return "video";
  if (mime.startsWith("text/") || /\.(txt|md|markdown)$/.test(name)) return "text";
  return null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function bytesToHexSample(bytes: Uint8Array, limit = 32): string {
  return Array.from(bytes.subarray(0, Math.min(bytes.length, limit)))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join(" ");
}

function TextPreview({ file }: { readonly file: File }) {
  const [preview, setPreview] = React.useState<{
    file: File;
    text?: string;
    error?: string;
  } | null>(null);

  React.useEffect(() => {
    let active = true;
    void file
      .text()
      .then((contents) => {
        if (active) setPreview({ file, text: contents.slice(0, 900) });
      })
      .catch((reason: unknown) => {
        if (active) {
          setPreview({
            file,
            error: reason instanceof Error ? reason.message : "Could not read the text preview.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [file]);

  const currentPreview = preview?.file === file ? preview : null;
  if (currentPreview?.error) {
    return (
      <p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">
        {currentPreview.error}
      </p>
    );
  }

  return (
    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/50 p-3 font-mono text-xs leading-relaxed text-[var(--text-secondary)]">
      {currentPreview?.text ?? "Preparing text preview…"}
    </pre>
  );
}

function MediaPreview({ file, medium }: { readonly file: File; readonly medium: CarrierMedium }) {
  const imageRef = React.useRef<HTMLImageElement>(null);
  const audioRef = React.useRef<HTMLAudioElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);

  React.useEffect(() => {
    const node =
      medium === "image"
        ? imageRef.current
        : medium === "audio"
          ? audioRef.current
          : medium === "video"
            ? videoRef.current
            : null;
    if (!node) return;

    const url = URL.createObjectURL(file);
    node.src = url;
    return () => {
      node.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [file, medium]);

  if (medium === "text") return <TextPreview file={file} />;

  if (medium === "image") {
    return (
      <img
        ref={imageRef}
        alt={`Preview of ${file.name}`}
        className="max-h-56 w-full rounded-lg bg-black/50 object-contain"
      />
    );
  }
  if (medium === "audio") return <audio ref={audioRef} controls className="w-full" />;
  if (medium === "video") {
    return (
      <video
        ref={videoRef}
        controls
        playsInline
        className="max-h-56 w-full rounded-lg bg-black/50"
      />
    );
  }
  return null;
}

function MediaFileField({
  title,
  eyebrow,
  description,
  file,
  disabled,
  onSelect,
  onClear,
}: MediaFileFieldProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const medium = file ? getFileMedium(file) : null;

  return (
    <Card className="workbench-surface h-full">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-300">
              {eyebrow}
            </p>
            <CardTitle className="text-base">{title}</CardTitle>
            <CardDescription className="text-xs">{description}</CardDescription>
          </div>
          <FileCheck2 className="mt-1 h-4 w-4 shrink-0 text-cyan-300" />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <input
          ref={inputRef}
          type="file"
          accept={MEDIA_ACCEPT}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          disabled={disabled}
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            if (selected) onSelect(selected);
            event.currentTarget.value = "";
          }}
        />
        {file && medium ? (
          <div className="space-y-3 rounded-xl border border-cyan-400/25 bg-black/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs text-[var(--text-primary)]">{file.name}</p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                  {medium} · {formatBytes(file.size)}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  onClick={() => inputRef.current?.click()}
                >
                  Change
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  onClick={onClear}
                >
                  Clear
                </Button>
              </div>
            </div>
            <MediaPreview file={file} medium={medium} />
          </div>
        ) : (
          <FileDropzone
            accept={MEDIA_ACCEPT}
            disabled={disabled}
            label={`Drop ${title.toLowerCase()} here or click to browse`}
            helperText="Image, audio, video, or text file"
            className="min-h-56"
            onFileSelect={onSelect}
          />
        )}
      </CardContent>
    </Card>
  );
}

async function decodeImageFile(file: File): Promise<{
  width: number;
  height: number;
  data: Uint8ClampedArray;
}> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not create an image preview canvas.");

    context.drawImage(bitmap, 0, 0);
    return {
      width: bitmap.width,
      height: bitmap.height,
      data: context.getImageData(0, 0, bitmap.width, bitmap.height).data,
    };
  } finally {
    bitmap.close();
  }
}

function compareImages(
  source: { width: number; height: number; data: Uint8ClampedArray },
  encrypted: { width: number; height: number; data: Uint8ClampedArray },
): ImageDifference {
  const dimensionsMatch = source.width === encrypted.width && source.height === encrypted.height;
  if (!dimensionsMatch) {
    return {
      sourceWidth: source.width,
      sourceHeight: source.height,
      encryptedWidth: encrypted.width,
      encryptedHeight: encrypted.height,
      dimensionsMatch: false,
      changedPixels: null,
      changedChannels: null,
      lsbFlips: null,
      sample: [],
    };
  }

  const pixelCount = source.width * source.height;
  let changedPixels = 0;
  let changedChannels = 0;
  let lsbFlips = 0;
  const sample = Array<boolean>(256).fill(false);

  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const offset = pixel * 4;
    let pixelChanged = false;
    for (let channel = 0; channel < 3; channel += 1) {
      const sourceValue = source.data[offset + channel]!;
      const encryptedValue = encrypted.data[offset + channel]!;
      if (sourceValue !== encryptedValue) {
        changedChannels += 1;
        pixelChanged = true;
      }
      if ((sourceValue & 1) !== (encryptedValue & 1)) lsbFlips += 1;
    }
    if (pixelChanged) {
      changedPixels += 1;
      const x = pixel % source.width;
      const y = Math.floor(pixel / source.width);
      const sampleX = Math.min(15, Math.floor((x * 16) / source.width));
      const sampleY = Math.min(15, Math.floor((y * 16) / source.height));
      sample[sampleY * 16 + sampleX] = true;
    }
  }

  return {
    sourceWidth: source.width,
    sourceHeight: source.height,
    encryptedWidth: encrypted.width,
    encryptedHeight: encrypted.height,
    dimensionsMatch: true,
    changedPixels,
    changedChannels,
    lsbFlips,
    sample,
  };
}

async function extractEnvelope(file: File, medium: CarrierMedium): Promise<Uint8Array> {
  if (medium === "image") {
    return imageCodec.extract(await decodeImageFile(file));
  }
  if (medium === "audio") {
    const bytes = new Uint8Array(await file.arrayBuffer());
    return wavCodec.extract(parseWavBytes(bytes));
  }
  if (medium === "text") {
    return textCodec.extract(await file.text());
  }
  throw new Error(
    "Video payload extraction is unavailable until lossless video export is supported.",
  );
}

function getStorageDescription(medium: CarrierMedium): string {
  switch (medium) {
    case "image":
      return "Encrypted bytes are spread through RGB least-significant bits in selected pixels; alpha is left untouched.";
    case "audio":
      return "Encrypted bytes are placed in the least-significant bits of PCM samples in a lossless WAV.";
    case "text":
      return "Encrypted bytes are encoded as zero-width Unicode glyphs alongside the readable text.";
    case "video":
      return "Video extraction is unavailable until lossless video export is supported.";
  }
}

function getExtractionDescription(medium: CarrierMedium): string {
  switch (medium) {
    case "image":
      return "The image preamble and seeded channel order locate the envelope in RGB pixels.";
    case "audio":
      return "The WAV preamble and sample order locate the envelope in PCM data.";
    case "text":
      return "The zero-width marker identifies and decodes the hidden envelope.";
    case "video":
      return "Compressed video is not traced because re-encoding can destroy embedded bits.";
  }
}

function getJourneySteps(medium: CarrierMedium): readonly JourneyStep[] {
  return [
    {
      title: "Original media",
      detail: "The left file is the unmodified reference carrier.",
      icon: FileUp,
    },
    {
      title: "Encrypt",
      detail:
        "Argon2id derives a key; AES-256-GCM seals the message and adds an authentication tag.",
      icon: Lock,
    },
    {
      title: "Embed ciphertext",
      detail: getStorageDescription(medium),
      icon: Layers,
    },
    {
      title: "Extract",
      detail: getExtractionDescription(medium),
      icon: ScanSearch,
    },
    {
      title: "Ciphertext",
      detail: "The hidden envelope is recovered; its message stays encrypted without the password.",
      icon: ShieldCheck,
    },
  ];
}

function ImageDifferenceView({ difference }: { readonly difference: ImageDifference }) {
  if (!difference.dimensionsMatch) {
    return (
      <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.05] p-4 text-xs leading-relaxed text-amber-100">
        Pixel-by-pixel comparison needs matching dimensions. Original: {difference.sourceWidth} ×{" "}
        {difference.sourceHeight}; encrypted: {difference.encryptedWidth} ×{" "}
        {difference.encryptedHeight}.
      </div>
    );
  }

  return (
    <div className="grid gap-4 rounded-xl border border-[var(--border-subtle)] bg-black/20 p-4 sm:grid-cols-[auto_1fr] sm:items-center">
      <div
        role="img"
        aria-label={`Pixel difference map: ${difference.changedPixels} of ${difference.sourceWidth * difference.sourceHeight} pixels changed`}
        className="grid w-36 grid-cols-16 gap-1"
      >
        {difference.sample.map((changed, index) => (
          <span
            key={index}
            aria-hidden="true"
            className={`aspect-square rounded-[2px] ${
              changed ? "bg-cyan-300 shadow-[0_0_6px_rgba(103,232,249,0.35)]" : "bg-white/10"
            }`}
          />
        ))}
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-[var(--text-primary)]">
          Pixel-difference map · {difference.sourceWidth} × {difference.sourceHeight}
        </p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
          <dt>Changed pixels</dt>
          <dd className="text-right text-cyan-200">{difference.changedPixels?.toLocaleString()}</dd>
          <dt>Changed RGB channels</dt>
          <dd className="text-right text-cyan-200">
            {difference.changedChannels?.toLocaleString()}
          </dd>
          <dt>LSB flips</dt>
          <dd className="text-right text-cyan-200">{difference.lsbFlips?.toLocaleString()}</dd>
        </dl>
        <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">
          Cyan marks image regions with changed pixels after decoding. Format conversion may also
          change pixel values.
        </p>
      </div>
    </div>
  );
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

function describeFailure(reason: unknown): string {
  return reason instanceof Error ? reason.message : "Could not inspect the encrypted file.";
}

export function InceptionPage() {
  const [normalFile, setNormalFile] = React.useState<File | null>(null);
  const [encryptedFile, setEncryptedFile] = React.useState<File | null>(null);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [activeStage, setActiveStage] = React.useState<number | null>(null);
  const [errorText, setErrorText] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<InspectionResult | null>(null);

  const normalMedium = normalFile ? getFileMedium(normalFile) : null;
  const encryptedMedium = encryptedFile ? getFileMedium(encryptedFile) : null;
  const hasBothFiles = Boolean(normalFile && encryptedFile);
  const sameMedium = hasBothFiles && normalMedium !== null && normalMedium === encryptedMedium;
  const isVideoPair = sameMedium && encryptedMedium === "video";
  const encryptedAudioIsWav =
    encryptedFile?.name.toLowerCase().endsWith(".wav") ||
    encryptedFile?.type.toLowerCase().includes("wav") ||
    false;
  const unsupportedAudioPair = sameMedium && encryptedMedium === "audio" && !encryptedAudioIsWav;

  const clearTrace = () => {
    setErrorText(null);
    setResult(null);
    setActiveStage(null);
  };

  const runWalkthrough = async (source: File, encrypted: File) => {
    const medium = getFileMedium(encrypted);
    if (!medium || getFileMedium(source) !== medium || medium === "video") return;
    if (
      medium === "audio" &&
      !(
        encrypted.name.toLowerCase().endsWith(".wav") ||
        encrypted.type.toLowerCase().includes("wav")
      )
    ) {
      return;
    }

    setErrorText(null);
    setResult(null);
    setIsProcessing(true);
    try {
      setActiveStage(0);
      await wait(400);
      setActiveStage(1);
      await wait(500);
      setActiveStage(2);

      let imageDifference: ImageDifference | undefined;
      let envelope: Uint8Array;
      if (medium === "image") {
        const [sourcePixels, encryptedPixels] = await Promise.all([
          decodeImageFile(source),
          decodeImageFile(encrypted),
        ]);
        imageDifference = compareImages(sourcePixels, encryptedPixels);
        envelope = await imageCodec.extract(encryptedPixels);
      } else {
        envelope = await extractEnvelope(encrypted, medium);
      }

      setActiveStage(3);
      const envelopeData = deserializeEnvelope(envelope);
      if (envelopeData.medium !== medium) {
        throw new Error(
          `The envelope is marked for ${envelopeData.medium}, but the uploaded media is ${medium}.`,
        );
      }

      await wait(400);
      setActiveStage(4);
      setResult({
        medium,
        header: envelopeData,
        envelopeBytes: envelope.length,
        ciphertextBytes: envelopeData.ciphertext.length,
        ciphertextSample: bytesToHexSample(envelopeData.ciphertext),
        ...(imageDifference ? { imageDifference } : {}),
      });
    } catch (reason) {
      setErrorText(describeFailure(reason));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileSelect = (role: "normal" | "encrypted", file: File) => {
    clearTrace();
    if (file.size === 0) {
      setErrorText("The selected file is empty.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorText(`Files must be no larger than ${formatBytes(MAX_FILE_BYTES)}.`);
      return;
    }
    if (!getFileMedium(file)) {
      setErrorText("Choose an image, audio, video, or text file.");
      return;
    }

    const nextNormalFile = role === "normal" ? file : normalFile;
    const nextEncryptedFile = role === "encrypted" ? file : encryptedFile;
    if (role === "normal") setNormalFile(file);
    else setEncryptedFile(file);

    if (nextNormalFile && nextEncryptedFile) {
      void runWalkthrough(nextNormalFile, nextEncryptedFile);
    }
  };

  const handleClearFile = (role: "normal" | "encrypted") => {
    clearTrace();
    if (role === "normal") setNormalFile(null);
    else setEncryptedFile(null);
  };

  const handleReset = () => {
    setNormalFile(null);
    setEncryptedFile(null);
    setIsProcessing(false);
    setActiveStage(null);
    setErrorText(null);
    setResult(null);
  };

  const mediaPairError =
    hasBothFiles && !sameMedium
      ? "The original and encrypted files must be the same media type."
      : null;
  const journeyMedium = result?.medium ?? (sameMedium ? encryptedMedium : null);
  const journeySteps = journeyMedium ? getJourneySteps(journeyMedium) : [];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Inspection Lab
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Compare the original and encrypted files, then watch the hidden ciphertext get traced.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isProcessing}
          onClick={handleReset}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
      </div>

      <div className="grid gap-5 min-[600px]:grid-cols-2">
        <MediaFileField
          title="Normal input"
          eyebrow="01 / ORIGINAL"
          description="The source media before the hidden payload is added."
          file={normalFile}
          disabled={isProcessing}
          onSelect={(file) => handleFileSelect("normal", file)}
          onClear={() => handleClearFile("normal")}
        />
        <MediaFileField
          title="Encrypted input"
          eyebrow="02 / ENCRYPTED"
          description="The media file containing the encrypted message."
          file={encryptedFile}
          disabled={isProcessing}
          onSelect={(file) => handleFileSelect("encrypted", file)}
          onClear={() => handleClearFile("encrypted")}
        />
      </div>

      {mediaPairError && (
        <p
          role="alert"
          className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200"
        >
          {mediaPairError}
        </p>
      )}

      {isVideoPair && (
        <p
          role="status"
          className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200"
        >
          Video previews are available, but this lab cannot extract video payloads yet. Re-encoding
          compressed video can destroy hidden bits, so it will not show a false success.
        </p>
      )}

      {unsupportedAudioPair && (
        <p
          role="status"
          className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200"
        >
          Audio extraction requires the encrypted file to be a lossless PCM WAV. The original file
          can still be another audio format.
        </p>
      )}

      {errorText && (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-200"
        >
          {errorText}
        </p>
      )}

      {(isProcessing || result) && journeyMedium && (
        <motion.section
          initial={{ opacity: 0, scale: 0.99 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3 }}
          className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-4 sm:p-5"
          aria-label="Message journey"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Visual encryption walkthrough
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Follow the encrypted payload from the original carrier into its hidden bits.
              </p>
            </div>
            {result && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Envelope extracted
              </span>
            )}
            {result && normalFile && encryptedFile && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isProcessing}
                onClick={() => void runWalkthrough(normalFile, encryptedFile)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Replay
              </Button>
            )}
          </div>

          <div className="flex gap-1.5" aria-hidden="true">
            {journeySteps.slice(0, -1).map((step, index) => (
              <span
                key={step.title}
                className={`h-1 flex-1 rounded-full transition-colors duration-500 ${
                  activeStage !== null && activeStage > index ? "bg-cyan-300" : "bg-white/10"
                }`}
              />
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {journeySteps.map((step, index) => {
              const isActive = activeStage === index;
              const isComplete = activeStage !== null && index < activeStage;
              const Icon = step.icon;

              return (
                <motion.div
                  key={step.title}
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.25, delay: index * 0.06 }}
                  className={`relative rounded-xl border p-3.5 transition-colors duration-300 ${
                    isActive
                      ? "border-cyan-300/60 bg-cyan-300/10 shadow-[0_0_24px_rgba(34,211,238,0.1)]"
                      : isComplete
                        ? "border-emerald-400/30 bg-emerald-400/[0.04]"
                        : "border-[var(--border-subtle)] bg-black/20"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                        isActive
                          ? "bg-cyan-300/15 text-cyan-200"
                          : isComplete
                            ? "bg-emerald-400/10 text-emerald-300"
                            : "bg-white/[0.04] text-[var(--text-secondary)]"
                      }`}
                    >
                      {isComplete ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <Icon className="h-4 w-4" />
                      )}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                      0{index + 1}
                    </span>
                  </div>
                  <h3 className="mt-3 text-xs font-semibold text-[var(--text-primary)]">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {step.detail}
                  </p>
                  {isActive && (
                    <motion.span
                      layoutId="inspection-active-indicator"
                      className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-cyan-300"
                    />
                  )}
                </motion.div>
              );
            })}
          </div>

          {isProcessing && (
            <p role="status" className="flex items-center gap-2 text-xs text-cyan-200">
              <Loader2 className="h-4 w-4 animate-spin" />
              Inspecting the encrypted file…
            </p>
          )}

          {result && (
            <div className="space-y-4 border-t border-[var(--border-subtle)] pt-5">
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(260px,0.9fr)]">
                {result.imageDifference && (
                  <ImageDifferenceView difference={result.imageDifference} />
                )}

                <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-black/20 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
                    <ShieldCheck className="h-4 w-4 text-cyan-300" />
                    Encryption details
                  </div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
                    <dt className="text-[var(--text-secondary)]">Cipher</dt>
                    <dd className="text-right font-mono text-[var(--text-primary)]">AES-256-GCM</dd>
                    <dt className="text-[var(--text-secondary)]">Key derivation</dt>
                    <dd className="text-right font-mono text-[var(--text-primary)]">
                      Argon2id · {Math.pow(2, result.header.kdf.memoryLog2) / 1024} MiB
                    </dd>
                    <dt className="text-[var(--text-secondary)]">Embedded in</dt>
                    <dd className="text-right font-mono capitalize text-[var(--text-primary)]">
                      {result.header.medium}
                    </dd>
                    <dt className="text-[var(--text-secondary)]">Ciphertext</dt>
                    <dd className="text-right font-mono text-[var(--text-primary)]">
                      {formatBytes(result.ciphertextBytes)}
                    </dd>
                    <dt className="text-[var(--text-secondary)]">Envelope</dt>
                    <dd className="text-right font-mono text-[var(--text-primary)]">
                      {formatBytes(result.envelopeBytes)}
                    </dd>
                    {result.header.hint && (
                      <>
                        <dt className="text-[var(--text-secondary)]">Public hint</dt>
                        <dd className="text-right text-[var(--text-primary)]">
                          {result.header.hint}
                        </dd>
                      </>
                    )}
                  </dl>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-cyan-300/20 bg-cyan-300/[0.04] p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-cyan-200">
                    Extracted encrypted message · ciphertext bytes
                  </p>
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                    {result.ciphertextBytes.toLocaleString()} bytes
                  </span>
                </div>
                <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-cyan-100">
                  {result.ciphertextSample}
                </pre>
                <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">
                  This is the encrypted payload, not the original message. Revealing plaintext
                  requires its password; this inspection view does not request or infer it.
                </p>
              </div>
            </div>
          )}
        </motion.section>
      )}
    </div>
  );
}
