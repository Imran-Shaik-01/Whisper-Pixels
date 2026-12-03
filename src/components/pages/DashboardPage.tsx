import * as React from "react";
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "motion/react";
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  EyeOff,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Layers,
  Lock,
  Pause,
  Play,
  Terminal,
  Unlock,
} from "lucide-react";

export type AppPageId = "landing" | "workspace";
export type WorkspaceTabId = "hide" | "reveal" | "inception";
export type LandingSlideIndex = 0 | 1 | 2 | 3;

export interface DashboardPageProps {
  onGetStarted: () => void;
  activeSlide?: LandingSlideIndex;
  onSlideChange?: (slide: LandingSlideIndex) => void;
  onIntroChange?: (active: boolean) => void;
}

type MediaKind = "image" | "audio" | "video" | "text";
type ProcessMode = "encrypt" | "decrypt";
type WorkspaceModeKey = "hide" | "reveal" | "inception";

interface StarSpec {
  readonly id: number;
  readonly top: string;
  readonly left: string;
  readonly size: number;
  readonly minOpacity: number;
  readonly maxOpacity: number;
  readonly durationSec: number;
  readonly delaySec: number;
  readonly hasSpikes?: boolean;
}

const NATURAL_STARS: readonly StarSpec[] = [
  {
    id: 1,
    top: "12%",
    left: "7%",
    size: 8,
    minOpacity: 0.22,
    maxOpacity: 0.78,
    durationSec: 3.4,
    delaySec: 0.2,
  },
  {
    id: 2,
    top: "21%",
    left: "32.5%",
    size: 22,
    minOpacity: 0.3,
    maxOpacity: 0.96,
    durationSec: 4.1,
    delaySec: 0.9,
    hasSpikes: true,
  },
  {
    id: 3,
    top: "18.5%",
    left: "68%",
    size: 6,
    minOpacity: 0.18,
    maxOpacity: 0.68,
    durationSec: 3.0,
    delaySec: 1.8,
  },
  {
    id: 4,
    top: "37%",
    left: "95%",
    size: 20,
    minOpacity: 0.26,
    maxOpacity: 0.92,
    durationSec: 3.8,
    delaySec: 0.6,
    hasSpikes: true,
  },
  {
    id: 5,
    top: "42.5%",
    left: "19%",
    size: 5,
    minOpacity: 0.16,
    maxOpacity: 0.62,
    durationSec: 2.8,
    delaySec: 2.2,
  },
  {
    id: 6,
    top: "70.5%",
    left: "7.5%",
    size: 10,
    minOpacity: 0.22,
    maxOpacity: 0.84,
    durationSec: 3.5,
    delaySec: 1.3,
  },
  {
    id: 7,
    top: "82%",
    left: "86%",
    size: 7,
    minOpacity: 0.18,
    maxOpacity: 0.72,
    durationSec: 3.2,
    delaySec: 2.0,
  },
  {
    id: 8,
    top: "97.5%",
    left: "36%",
    size: 24,
    minOpacity: 0.28,
    maxOpacity: 0.94,
    durationSec: 4.3,
    delaySec: 0.4,
    hasSpikes: true,
  },
];

function RealisticStar({ star }: { star: StarSpec }) {
  const coreGradId = `star-core-${star.id}`;
  const vSpikeGradId = `star-vspike-${star.id}`;
  const hSpikeGradId = `star-hspike-${star.id}`;

  return (
    <motion.div
      aria-hidden="true"
      style={{
        top: star.top,
        left: star.left,
        width: `${star.size}px`,
        height: `${star.size}px`,
      }}
      initial={{ opacity: star.minOpacity }}
      animate={{
        opacity: [star.minOpacity, star.maxOpacity],
      }}
      transition={{
        duration: star.durationSec,
        delay: star.delaySec,
        repeat: Infinity,
        repeatType: "mirror",
        ease: "easeInOut",
      }}
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
    >
      <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
        <defs>
          <radialGradient id={coreGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
            <stop offset="22%" stopColor="#f8fafc" stopOpacity="0.92" />
            <stop offset="52%" stopColor="#cbd5e1" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={vSpikeGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="42%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="58%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={hSpikeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="42%" stopColor="#ffffff" stopOpacity="0.4" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0.78" />
            <stop offset="58%" stopColor="#ffffff" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>

        {star.hasSpikes && (
          <>
            <rect x="49.1" y="4" width="1.8" height="92" fill={`url(#${vSpikeGradId})`} />
            <rect x="8" y="49.2" width="84" height="1.6" fill={`url(#${hSpikeGradId})`} />
          </>
        )}

        <circle cx="50" cy="50" r="46" fill={`url(#${coreGradId})`} />
        <circle cx="50" cy="50" r="6.5" fill="#ffffff" />
      </svg>
    </motion.div>
  );
}

const PIPELINE_STAGES = [
  {
    step: "01",
    title: "Argon2id Key Derivation",
    detail:
      "Your passphrase is stretched with memory-hard Argon2id parameters, forging a fresh cryptographic key per secret.",
  },
  {
    step: "02",
    title: "AES-256-GCM Authenticated Envelope",
    detail:
      "Plaintext is compressed, locked inside a 256-bit GCM cipher, and paired with an integrity tag and optional public hint.",
  },
  {
    step: "03",
    title: "Carrier-Aware Bit Embedding",
    detail:
      "Ciphertext bits are woven into lossless image pixels, PCM audio samples, video frame channels, or zero-width Unicode sequences.",
  },
] as const;

const SUPPORTED_CARRIERS = [
  { label: "Lossless Images", sub: "PNG / RGBA LSB", icon: FileImage },
  { label: "Waveform Audio", sub: "16-bit PCM WAV", icon: FileAudio },
  { label: "Frame Streams", sub: "Multi-frame RGBA", icon: FileVideo },
  { label: "Unicode Text", sub: "Zero-width glyphs", icon: FileText },
] as const;

const ARCHITECTURE_LAYERS = [
  {
    title: "Web Worker Compute Pipeline",
    detail:
      "Encoding, decoding, and capacity inspection run inside dedicated Web Workers so the UI remains responsive.",
  },
  {
    title: "Authenticated Tamper Detection",
    detail:
      "Every envelope carries integrity checks and GCM authentication tags—corrupted carriers or wrong passphrases are securely rejected.",
  },
  {
    title: "Hash-Synced Route Navigation",
    detail:
      "Workspace view state persists across reloads via URL hash and session storage while sensitive inputs remain strictly in memory.",
  },
] as const;

const WORKSPACE_MODES_INFO: Record<
  WorkspaceModeKey,
  {
    readonly title: string;
    readonly subtitle: string;
    readonly spotlight: string;
    readonly icon: React.ComponentType<{ className?: string }>;
  }
> = {
  hide: {
    title: "Hide Message",
    subtitle: "Encrypt payloads, check carrier capacity, and export stego media.",
    spotlight: "Best when turning a note or payload into a quiet carrier file before sharing.",
    icon: Layers,
  },
  reveal: {
    title: "Reveal Message",
    subtitle: "Scan carrier media, inspect optional hints, and unlock on demand.",
    spotlight: "Extracts hidden bits, verifies the GCM tag, and restores your original message.",
    icon: EyeOff,
  },
  inception: {
    title: "Inception Lab",
    subtitle: "Compare normal input side by side against the sealed envelope.",
    spotlight: "Gives a direct visual contrast between raw input and encrypted structure.",
    icon: Terminal,
  },
};

interface MediaStorySpec {
  readonly label: string;
  readonly methodName: string;
  readonly secretMessage: string;
  readonly bits: string;
  readonly plainExplanation: string;
  readonly whereItLives: string;
  readonly icon: React.ComponentType<{ className?: string }>;
}

const MEDIA_STORIES: Record<MediaKind, MediaStorySpec> = {
  image: {
    label: "Image",
    methodName: "RGB Least-Significant Bit (LSB)",
    secretMessage: "KEY-ALPHA-42",
    bits: "10110100110100101011010011010010",
    plainExplanation:
      "Each pixel has Red, Green, and Blue numbers (0–255). Nudging only the final bit (the LSB) shifts a channel by at most 1 out of 255—invisible to the eye while storing hidden bits.",
    whereItLives: "Inside the last bit of pixel R / G / B channels",
    icon: FileImage,
  },
  audio: {
    label: "Audio",
    methodName: "PCM Sample LSB Modulation",
    secretMessage: "DROP-AT-NOON",
    bits: "01101011100101100110101110010110",
    plainExplanation:
      "Digital sound is thousands of amplitude snapshots per second. Setting the lowest bit of selected audio samples stores hidden bits without changing how the track sounds.",
    whereItLives: "Inside the lowest bit of WAV PCM amplitude samples",
    icon: FileAudio,
  },
  video: {
    label: "Video",
    methodName: "Multi-Frame Pixel Block Embedding",
    secretMessage: "SECTOR-07-OK",
    bits: "11001010011101011100101001110101",
    plainExplanation:
      "Video is a sequence of frames. Spreading encrypted chunks across sequential frames means no single frame holds the entire secret.",
    whereItLives: "Spread across sequential frames F-01 to F-04",
    icon: FileVideo,
  },
  text: {
    label: "Text",
    methodName: "Zero-Width Unicode Glyphs",
    secretMessage: "MEET-AT-DAWN",
    bits: "10011100101001111001110010100111",
    plainExplanation:
      "Unicode includes invisible zero-width characters (like U+200C and U+200D). They sit between visible words without adding spaces or changing how the sentence reads.",
    whereItLives: "Hidden inside zero-width slots between words",
    icon: FileText,
  },
};

const MEDIA_ORDER: readonly MediaKind[] = ["image", "audio", "video", "text"];
const WORKSPACE_ORDER: readonly WorkspaceModeKey[] = ["hide", "reveal", "inception"];

const SLIDE_LABELS: Record<LandingSlideIndex, string> = {
  0: "Hero slide",
  1: "About slide",
  2: "Workspace slide",
  3: "Visualizer slide",
};

const SMOOTH_SLIDE_EASE = [0.19, 1, 0.22, 1] as const;
const SLOW_BLUR_EASE = [0.22, 1, 0.36, 1] as const;

const DOT_COUNT = 5;
const DOT_STEP_MS = 220;

const HERO_TITLE_CHARS = Array.from("Whisper Pixels");

function HeroTitle({ animateChars }: { animateChars: boolean }) {
  return (
    <h1 className="flex items-center justify-center py-1 text-4xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl">
      {HERO_TITLE_CHARS.map((ch, i) => (
        <span
          key={`${ch}-${i}`}
          className={`${ch === " " ? "w-3 sm:w-3.5" : "inline-block"} ${
            animateChars ? "whisper-title-intro-char" : ""
          }`}
          style={animateChars ? { animationDelay: `${i * 0.035}s` } : undefined}
        >
          {ch === " " ? "\u00A0" : ch}
        </span>
      ))}
    </h1>
  );
}

function CurvedDepthGrid() {
  const columns = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
  const rows = [0.16, 0.26, 0.38, 0.52, 0.68, 0.86, 1.05];

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-80"
    >
      <defs>
        <radialGradient id="whisperDepthFade" cx="50%" cy="50%" r="68%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="65%" stopColor="#ffffff" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <mask id="whisperGridMask">
          <rect width="1440" height="900" fill="url(#whisperDepthFade)" />
        </mask>
      </defs>

      <g
        transform="translate(720 450) scale(0.5) translate(-720 -450)"
        mask="url(#whisperGridMask)"
        fill="none"
        stroke="rgba(255,255,255,0.34)"
        strokeWidth="1.25"
      >
        {rows.map((factor, rIdx) => {
          const baseY = 230 + Math.pow(factor, 1.55) * 610;
          const curveSag = 26 + factor * 52;
          return (
            <path
              key={`lat-${rIdx}`}
              d={`M -80 ${baseY - curveSag * 0.45} Q 720 ${baseY + curveSag} 1520 ${baseY - curveSag * 0.45}`}
            />
          );
        })}

        {columns.map((col) => {
          const topX = 720 + col * 58;
          const bottomX = 720 + col * 168;
          const midX = 720 + col * 102 + Math.sin(col * 0.5) * 14;
          return <path key={`lon-${col}`} d={`M ${topX} 165 Q ${midX} 510 ${bottomX} 920`} />;
        })}
      </g>
    </svg>
  );
}

function useRealTimeProgress(active: boolean, durationMs = 7000): number {
  const [progress, setProgress] = React.useState(0.45);

  React.useEffect(() => {
    if (!active) return;
    let rafId = 0;
    let startTime: number | null = null;

    const tick = (now: number) => {
      if (startTime === null) startTime = now;
      const elapsed = (now - startTime) % durationMs;
      setProgress(elapsed / durationMs);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, durationMs]);

  return progress;
}

function FocusedCarrierStageCanvas({
  media,
  mode,
  progress,
}: {
  media: MediaKind;
  mode: ProcessMode;
  progress: number;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const story = MEDIA_STORIES[media];

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 620;
    const height = 164;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#070709";
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "rgba(255,255,255,0.045)";
    ctx.lineWidth = 1;
    for (let x = 24; x < width; x += 31) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    const totalSteps = 16;
    const activeStep = Math.floor(progress * totalSteps) % totalSteps;

    if (media === "image") {
      const cols = 8;
      const rows = 2;
      const boxW = 38;
      const boxH = 38;
      const gapX = 6;
      const gapY = 10;
      const startX = 22;
      const startY = 34;

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText("PIXEL MATRIX (8x2) · LAST BIT = HIDDEN BIT", startX, 20);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const x = startX + c * (boxW + gapX);
          const y = startY + r * (boxH + gapY);
          const bit = story.bits[idx % story.bits.length] ?? "0";
          const isCurrent = idx === activeStep;
          const hasBit = mode === "encrypt" ? idx <= activeStep : idx >= activeStep;

          const hueShift = (r * 45 + c * 22) % 90;
          ctx.fillStyle = hasBit
            ? `rgba(228, 228, 231, ${isCurrent ? 0.28 : 0.14})`
            : `rgba(${68 + hueShift * 0.4}, ${76 + hueShift * 0.3}, 96, 0.25)`;
          ctx.fillRect(x, y, boxW, boxH);

          ctx.strokeStyle = isCurrent
            ? "#ffffff"
            : hasBit
              ? "rgba(255,255,255,0.35)"
              : "rgba(255,255,255,0.12)";
          ctx.lineWidth = isCurrent ? 2 : 1;
          ctx.strokeRect(x, y, boxW, boxH);

          ctx.fillStyle = "#71717a";
          ctx.font = "500 8px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.fillText(`P${idx + 1}`, x + 5, y + 12);

          ctx.fillStyle = isCurrent ? "#ffffff" : "#d4d4d8";
          ctx.font = "700 12px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.fillText(bit, x + 15, y + 29);
        }
      }

      const rx = 416;
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.lineWidth = 1;
      ctx.fillRect(rx, 24, 182, 116);
      ctx.strokeRect(rx, 24, 182, 116);

      const curBit = story.bits[activeStep % story.bits.length] ?? "0";
      ctx.fillStyle = "#71717a";
      ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(mode === "encrypt" ? "EMBEDDING INTO PIXEL" : "READING FROM PIXEL", rx + 12, 42);

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 13px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(`Pixel #${activeStep + 1} -> Bit ${curBit}`, rx + 12, 66);

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(`8-bit R: 1011011${curBit}`, rx + 12, 90);
      ctx.fillText("Color delta: 0 or 1", rx + 12, 108);
      ctx.fillText("Image looks identical", rx + 12, 126);
    } else if (media === "audio") {
      const startX = 22;
      const waveW = 374;
      const midY = 84;

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText("PCM WAVEFORM · SAMPLE AMPLITUDE BITS", startX, 20);

      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath();
      ctx.moveTo(startX, midY);
      ctx.lineTo(startX + waveW, midY);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255,255,255,0.52)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const t = i / 64;
        const x = startX + t * waveW;
        const y = midY + Math.sin(t * Math.PI * 4 + progress * Math.PI * 2) * 44;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      for (let s = 0; s < totalSteps; s++) {
        const t = s / (totalSteps - 1);
        const sx = startX + t * waveW;
        const sy = midY + Math.sin(t * Math.PI * 4 + progress * Math.PI * 2) * 44;
        const isCur = s === activeStep;
        const bit = story.bits[s % story.bits.length] ?? "0";

        ctx.beginPath();
        ctx.arc(sx, sy, isCur ? 6 : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = isCur ? "#ffffff" : "rgba(228,228,231,0.55)";
        ctx.fill();

        if (isCur) {
          ctx.fillStyle = "#ffffff";
          ctx.font = "700 10px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.fillText(`b=${bit}`, sx - 9, sy - 11);
        }
      }

      const rx = 416;
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.fillRect(rx, 24, 182, 116);
      ctx.strokeRect(rx, 24, 182, 116);

      const curBit = story.bits[activeStep % story.bits.length] ?? "0";
      ctx.fillStyle = "#71717a";
      ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(mode === "encrypt" ? "MODULATING SAMPLE" : "SAMPLING WAVEFORM", rx + 12, 42);

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 13px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(`Sample #${activeStep + 1} -> Bit ${curBit}`, rx + 12, 66);

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(
        `Time: ${(activeStep * 6 + 6).toString().padStart(2, "0")}ms slice`,
        rx + 12,
        90,
      );
      ctx.fillText("16-bit PCM low bit", rx + 12, 108);
      ctx.fillText("No audible distortion", rx + 12, 126);
    } else if (media === "video") {
      const startX = 22;
      const frameCount = 4;
      const activeFrame = Math.floor(progress * frameCount) % frameCount;
      const fw = 84;
      const fh = 96;
      const gap = 12;

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText("VIDEO FRAME SEQUENCE · CHUNKS SPREAD ACROSS FRAMES", startX, 20);

      for (let f = 0; f < frameCount; f++) {
        const fx = startX + f * (fw + gap);
        const fy = 34;
        const isCur = f === activeFrame;
        const processed = mode === "encrypt" ? f <= activeFrame : f >= activeFrame;

        ctx.fillStyle = isCur
          ? "rgba(255,255,255,0.16)"
          : processed
            ? "rgba(255,255,255,0.06)"
            : "rgba(255,255,255,0.02)";
        ctx.strokeStyle = isCur ? "#ffffff" : "rgba(255,255,255,0.18)";
        ctx.lineWidth = isCur ? 2 : 1;
        ctx.fillRect(fx, fy, fw, fh);
        ctx.strokeRect(fx, fy, fw, fh);

        ctx.fillStyle = "#ffffff";
        ctx.font = "700 11px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(`FRAME 0${f + 1}`, fx + 10, fy + 18);

        ctx.fillStyle = processed ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.07)";
        ctx.fillRect(fx + 10, fy + 28, fw - 20, 32);

        const chunk = story.bits.slice(f * 8, f * 8 + 8);
        ctx.fillStyle = isCur ? "#ffffff" : "#a1a1aa";
        ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(chunk.slice(0, 4), fx + 14, fy + 42);
        ctx.fillText(chunk.slice(4, 8), fx + 14, fy + 54);

        ctx.fillStyle = "#a1a1aa";
        ctx.font = "500 9px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(processed ? "CARRIED" : "PENDING", fx + 10, fy + 82);
      }

      const rx = 416;
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.fillRect(rx, 24, 182, 116);
      ctx.strokeRect(rx, 24, 182, 116);

      const curChunk = story.bits.slice(activeFrame * 8, activeFrame * 8 + 8);
      ctx.fillStyle = "#71717a";
      ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(mode === "encrypt" ? "DISTRIBUTING CHUNK" : "COLLECTING CHUNK", rx + 12, 42);

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 13px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(`Active: Frame 0${activeFrame + 1}`, rx + 12, 66);

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(`Block: ${curChunk}`, rx + 12, 90);
      ctx.fillText("4-frame stripe set", rx + 12, 108);
      ctx.fillText("Frame motion intact", rx + 12, 126);
    } else {
      const startX = 22;
      const words = ["Open", "notes", "stay", "clear"];
      const activeWord = Math.floor(progress * words.length) % words.length;

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText("VISIBLE WORDS + ZERO-WIDTH UNICODE MARKERS", startX, 20);

      words.forEach((word, idx) => {
        const wx = startX + idx * 94;
        const wy = 56;
        const isCur = idx === activeWord;

        ctx.fillStyle = isCur ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.03)";
        ctx.strokeStyle = isCur ? "#ffffff" : "rgba(255,255,255,0.16)";
        ctx.lineWidth = isCur ? 1.8 : 1;
        ctx.fillRect(wx, wy, 76, 30);
        ctx.strokeRect(wx, wy, 76, 30);

        ctx.fillStyle = "#ffffff";
        ctx.font = "600 12px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(word, wx + 12, wy + 19);

        const b1 = story.bits[(idx * 2) % story.bits.length] ?? "1";
        const b2 = story.bits[(idx * 2 + 1) % story.bits.length] ?? "0";
        ctx.fillStyle = isCur ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.07)";
        ctx.fillRect(wx, wy + 38, 76, 24);
        ctx.strokeStyle = isCur ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.12)";
        ctx.strokeRect(wx, wy + 38, 76, 24);

        ctx.fillStyle = isCur ? "#ffffff" : "#a1a1aa";
        ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillText(`ZW[${b1}${b2}]`, wx + 18, wy + 53);
      });

      const rx = 416;
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.fillRect(rx, 24, 182, 116);
      ctx.strokeRect(rx, 24, 182, 116);

      const gb1 = story.bits[(activeWord * 2) % story.bits.length] ?? "1";
      ctx.fillStyle = "#71717a";
      ctx.font = "600 9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(mode === "encrypt" ? "INSERTING GLYPH" : "READING GLYPH", rx + 12, 42);

      ctx.fillStyle = "#ffffff";
      ctx.font = "700 13px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(gb1 === "1" ? "U+200D -> Bit 1" : "U+200C -> Bit 0", rx + 12, 66);

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(`After "${words[activeWord]}"`, rx + 12, 90);
      ctx.fillText("0px display width", rx + 12, 108);
      ctx.fillText("Text reads normally", rx + 12, 126);
    }
  }, [media, mode, progress, story.bits]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`${story.label} ${mode} visual diagram`}
      className="h-[164px] w-full rounded-xl border border-white/12"
    />
  );
}

function FocusedVisualizerPanel({
  media,
  mode,
  progress,
}: {
  media: MediaKind;
  mode: ProcessMode;
  progress: number;
}) {
  const story = MEDIA_STORIES[media];
  const activePhase = progress < 0.34 ? 0 : progress < 0.68 ? 1 : 2;
  const revealedChars = Math.max(1, Math.ceil(progress * story.secretMessage.length));
  const shownMessage =
    mode === "decrypt" ? story.secretMessage.slice(0, revealedChars) : story.secretMessage;
  const activeBitCount = Math.max(4, Math.floor(progress * story.bits.length));

  const steps =
    mode === "encrypt"
      ? [
          { title: "1. Secret Message", value: shownMessage },
          { title: "2. AES-256-GCM Bits", value: story.bits.slice(0, activeBitCount) },
          { title: "3. Carrier Storage", value: story.whereItLives },
        ]
      : [
          { title: "1. Carrier Extract", value: story.whereItLives },
          { title: "2. GCM Tag Check", value: "VERIFIED (256-bit)" },
          { title: "3. Secret Restored", value: shownMessage },
        ];

  return (
    <div className="rounded-2xl border border-white/12 bg-white/[0.025] p-5 backdrop-blur-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {mode === "encrypt" ? (
            <Lock className="h-4 w-4 text-white" />
          ) : (
            <Unlock className="h-4 w-4 text-white" />
          )}
          <h3 className="text-sm font-semibold text-white">
            {mode === "encrypt"
              ? "How Encryption Hides the Message"
              : "How Decryption Recovers the Message"}
          </h3>
        </div>
        <span className="font-mono text-[11px] text-zinc-400">{story.methodName}</span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 font-mono text-[11px]">
        {steps.map((s, idx) => {
          const isCurrent = activePhase === idx;
          return (
            <div
              key={s.title}
              className={`rounded-xl border p-3 transition-all duration-300 ${
                isCurrent
                  ? "border-white/55 bg-white/10 text-white shadow-[0_0_20px_rgba(255,255,255,0.08)]"
                  : "border-white/10 bg-black/50 text-zinc-400"
              }`}
            >
              <p className="text-[10px] text-zinc-500">{s.title}</p>
              <p className="mt-1 truncate font-medium">{s.value}</p>
            </div>
          );
        })}
      </div>

      <svg viewBox="0 0 600 18" className="h-4 w-full overflow-visible" aria-hidden="true">
        <line
          x1="12"
          y1="9"
          x2="588"
          y2="9"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <circle
          cx={12 + (mode === "encrypt" ? progress : 1 - progress) * 576}
          cy="9"
          r="5"
          fill="#ffffff"
        />
      </svg>

      <FocusedCarrierStageCanvas media={media} mode={mode} progress={progress} />

      <div className="rounded-xl border border-white/8 bg-black/50 p-3.5">
        <p className="text-xs leading-relaxed text-zinc-300">{story.plainExplanation}</p>
      </div>
    </div>
  );
}

export function DashboardPage({
  onGetStarted,
  activeSlide: controlledSlide,
  onSlideChange,
  onIntroChange,
}: DashboardPageProps) {
  const [internalSlide, setInternalSlide] = React.useState<LandingSlideIndex>(0);
  const activeSlide = controlledSlide ?? internalSlide;
  const prevSlideRef = React.useRef<LandingSlideIndex>(activeSlide);

  const [showIntro, setShowIntro] = React.useState(true);
  const [introFinished, setIntroFinished] = React.useState(false);
  const [filledDots, setFilledDots] = React.useState(0);
  const [isExitingToWorkspace, setIsExitingToWorkspace] = React.useState(false);
  const [direction, setDirection] = React.useState<1 | -1>(1);
  const [phasePulseKey, setPhasePulseKey] = React.useState(0);
  const [selectedStageIdx, setSelectedStageIdx] = React.useState<0 | 1 | 2>(0);
  const [selectedWorkspaceMode, setSelectedWorkspaceMode] =
    React.useState<WorkspaceModeKey>("hide");
  const [selectedMedia, setSelectedMedia] = React.useState<MediaKind>("image");
  const [processMode, setProcessMode] = React.useState<ProcessMode>("encrypt");
  const [playingVisual, setPlayingVisual] = React.useState(true);
  const lockRef = React.useRef(false);
  const touchStartYRef = React.useRef<number | null>(null);

  const visualProgress = useRealTimeProgress(activeSlide === 3 && playingVisual, 7000);

  const handleIntroComplete = React.useCallback(() => {
    setShowIntro(false);
    setIntroFinished(true);
    onIntroChange?.(false);
  }, [onIntroChange]);

  React.useEffect(() => {
    onIntroChange?.(showIntro);
  }, [onIntroChange, showIntro]);

  React.useEffect(() => {
    if (!showIntro) return;
    const timers: number[] = [];
    for (let i = 1; i <= DOT_COUNT; i += 1) {
      timers.push(
        window.setTimeout(() => {
          setFilledDots(i);
        }, i * DOT_STEP_MS),
      );
    }
    timers.push(window.setTimeout(() => handleIntroComplete(), DOT_COUNT * DOT_STEP_MS + 280));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [handleIntroComplete, showIntro]);

  const handleGetStartedClick = React.useCallback(() => {
    if (isExitingToWorkspace) return;
    setIsExitingToWorkspace(true);
    window.setTimeout(() => {
      onGetStarted();
    }, 340);
  }, [isExitingToWorkspace, onGetStarted]);

  React.useEffect(() => {
    if (activeSlide !== prevSlideRef.current) {
      setDirection(activeSlide > prevSlideRef.current ? 1 : -1);
      prevSlideRef.current = activeSlide;
      setPhasePulseKey((k) => k + 1);
    }
  }, [activeSlide]);

  const rawMouseX = useMotionValue(0.65);
  const rawMouseY = useMotionValue(0.25);
  const smoothMouseX = useSpring(rawMouseX, { stiffness: 110, damping: 28, mass: 0.75 });
  const smoothMouseY = useSpring(rawMouseY, { stiffness: 110, damping: 28, mass: 0.75 });
  const auraBackground = useTransform(
    [smoothMouseX, smoothMouseY],
    ([x, y]: number[]) =>
      `radial-gradient(640px circle at ${(x ?? 0.65) * 100}% ${(y ?? 0.25) * 100}%, rgba(255,255,255,0.08), transparent 72%)`,
  );

  const commitSlide = React.useCallback(
    (next: LandingSlideIndex, dir: 1 | -1) => {
      lockRef.current = true;
      setDirection(dir);
      prevSlideRef.current = next;
      setInternalSlide(next);
      onSlideChange?.(next);
      setPhasePulseKey((k) => k + 1);
      window.setTimeout(() => {
        lockRef.current = false;
      }, 500);
    },
    [onSlideChange],
  );

  const goToSlide = React.useCallback(
    (target: LandingSlideIndex) => {
      if (target === activeSlide || lockRef.current) return;
      commitSlide(target, target > activeSlide ? 1 : -1);
    },
    [activeSlide, commitSlide],
  );

  const stepSlide = React.useCallback(
    (delta: 1 | -1) => {
      if (showIntro || lockRef.current) return;
      const next = Math.min(3, Math.max(0, activeSlide + delta)) as LandingSlideIndex;
      if (next === activeSlide) return;
      commitSlide(next, delta);
    },
    [activeSlide, commitSlide, showIntro],
  );

  React.useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 16) return;
      e.preventDefault();
      if (e.deltaY > 0) {
        stepSlide(1);
      } else {
        stepSlide(-1);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        stepSlide(1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        stepSlide(-1);
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch) touchStartYRef.current = touch.clientY;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (touchStartYRef.current === null) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      const deltaY = touchStartYRef.current - touch.clientY;
      touchStartYRef.current = null;
      if (Math.abs(deltaY) < 32) return;
      if (deltaY > 0) {
        stepSlide(1);
      } else {
        stepSlide(-1);
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchend", handleTouchEnd);
    };
  }, [stepSlide]);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    rawMouseX.set((e.clientX - rect.left) / rect.width);
    rawMouseY.set((e.clientY - rect.top) / rect.height);
  };

  const activeWorkspaceDetail = WORKSPACE_MODES_INFO[selectedWorkspaceMode];
  const ActiveWorkspaceIcon = activeWorkspaceDetail.icon;

  return (
    <motion.div
      animate={
        isExitingToWorkspace
          ? { opacity: 0, scale: 1.03, filter: "blur(10px)" }
          : { opacity: 1, scale: 1, filter: "blur(0px)" }
      }
      transition={{ duration: 0.34, ease: SMOOTH_SLIDE_EASE }}
      className="relative h-dvh w-full overflow-hidden bg-black select-none"
    >
      {phasePulseKey > 0 && (
        <motion.div
          key={`phase-beam-${phasePulseKey}`}
          aria-hidden="true"
          initial={{
            top: direction > 0 ? "94%" : "6%",
            opacity: 0,
          }}
          animate={{
            top: direction > 0 ? "6%" : "94%",
            opacity: [0, 0.55, 0.55, 0],
          }}
          transition={{ duration: 0.48, times: [0, 0.2, 0.78, 1], ease: SMOOTH_SLIDE_EASE }}
          className="pointer-events-none fixed left-0 right-0 z-40 h-[1px] bg-gradient-to-r from-transparent via-white/80 to-transparent"
        />
      )}

      <div
        aria-label="Slide navigation"
        className={`fixed right-5 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-center gap-2.5 sm:flex ${showIntro ? "opacity-0 pointer-events-none" : ""}`}
      >
        <button
          type="button"
          aria-label="Previous slide"
          disabled={activeSlide === 0}
          onClick={() => stepSlide(-1)}
          className="flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-black/70 text-zinc-300 transition-colors hover:border-white/40 hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </button>

        <div className="flex flex-col items-center gap-2">
          {([0, 1, 2, 3] as const).map((idx) => {
            const active = activeSlide === idx;
            return (
              <button
                key={idx}
                type="button"
                aria-label={SLIDE_LABELS[idx]}
                aria-current={active ? "true" : undefined}
                onClick={() => goToSlide(idx)}
                className={`rounded-full transition-all duration-300 ease-out cursor-pointer ${
                  active
                    ? "h-6 w-1.5 bg-white shadow-[0_0_12px_rgba(255,255,255,0.65)]"
                    : "h-1.5 w-1.5 bg-white/25 hover:bg-white/55"
                }`}
              />
            );
          })}
        </div>

        <button
          type="button"
          aria-label="Next slide"
          disabled={activeSlide === 3}
          onClick={() => stepSlide(1)}
          className="flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-black/70 text-zinc-300 transition-colors hover:border-white/40 hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>

      <AnimatePresence mode="wait" initial={false} custom={direction}>
        {activeSlide === 0 && (
          <motion.section
            key="slide-hero"
            custom={direction}
            initial={{ opacity: 0, scale: 1.008, y: direction > 0 ? 16 : -16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.992, y: direction > 0 ? -18 : 18 }}
            transition={{ duration: 0.48, ease: SMOOTH_SLIDE_EASE }}
            className="whisper-landing-bg space-3d-stage relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-4"
          >
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0, filter: "blur(24px)", scale: 1.05 }}
              animate={
                introFinished
                  ? { opacity: 1, filter: "blur(0px)", scale: 1 }
                  : { opacity: 0, filter: "blur(24px)", scale: 1.05 }
              }
              transition={{ duration: 1.25, ease: SLOW_BLUR_EASE }}
              className="pointer-events-none absolute inset-0"
            >
              <CurvedDepthGrid />

              <div className="pointer-events-none absolute inset-0">
                {NATURAL_STARS.map((star) => (
                  <RealisticStar key={star.id} star={star} />
                ))}
              </div>
            </motion.div>

            <motion.div
              animate={
                isExitingToWorkspace
                  ? { opacity: 0, y: -14, scale: 0.96 }
                  : { opacity: 1, y: 0, scale: 1 }
              }
              transition={{ duration: 0.28, ease: SMOOTH_SLIDE_EASE }}
              className="relative z-10 flex max-w-xl flex-col items-center text-center"
            >
              <div className="relative">
                <HeroTitle animateChars={!introFinished} />
                <AnimatePresence>
                  {showIntro && (
                    <motion.div
                      key="intro-dots"
                      initial={{ opacity: 1 }}
                      exit={{
                        opacity: 0,
                        filter: "blur(12px)",
                        transition: { duration: 0.55, ease: SLOW_BLUR_EASE },
                      }}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1/2 top-full mt-4 flex -translate-x-1/2 items-center justify-center gap-2.5"
                    >
                      {Array.from({ length: DOT_COUNT }).map((_, idx) => {
                        const isFilled = idx < filledDots;
                        return (
                          <span
                            key={idx}
                            className={`h-2 w-2 rounded-full border border-white/60 transition-all duration-200 ${
                              isFilled
                                ? "scale-110 bg-white shadow-[0_0_10px_rgba(255,255,255,0.75)]"
                                : "scale-100 bg-transparent"
                            }`}
                          />
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 12, filter: "blur(16px)" }}
                animate={
                  introFinished
                    ? { opacity: 1, y: 0, filter: "blur(0px)" }
                    : { opacity: 0, y: 12, filter: "blur(16px)" }
                }
                transition={{ duration: 1.15, delay: 0.14, ease: SLOW_BLUR_EASE }}
                className="flex flex-col items-center"
              >
                <p className="mt-2.5 text-xs font-normal tracking-wide text-[var(--text-secondary)] sm:text-sm">
                  Steganography &amp; Encryption Platform
                </p>
                <motion.button
                  type="button"
                  onClick={handleGetStartedClick}
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  transition={{ duration: 0.18, ease: SMOOTH_SLIDE_EASE }}
                  className="mt-6 inline-flex h-10 items-center justify-center rounded-full bg-white px-6 text-xs font-medium text-black shadow-[0_0_24px_rgba(255,255,255,0.2)] transition-colors duration-200 ease-out hover:bg-zinc-200 hover:shadow-[0_0_30px_rgba(255,255,255,0.34)] cursor-pointer"
                >
                  Get Started
                </motion.button>
              </motion.div>
            </motion.div>

            <motion.button
              type="button"
              onClick={() => goToSlide(1)}
              aria-label="Scroll down to About"
              initial={{ opacity: 0, y: 6, filter: "blur(12px)" }}
              animate={
                introFinished
                  ? { opacity: 0.65, y: 0, filter: "blur(0px)" }
                  : { opacity: 0, y: 6, filter: "blur(12px)" }
              }
              whileHover={{ opacity: 1, y: 2 }}
              transition={{ duration: 1.05, delay: 0.28, ease: SLOW_BLUR_EASE }}
              className="absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 text-[11px] tracking-widest uppercase text-zinc-400 transition-opacity cursor-pointer"
            >
              <span>Scroll</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </motion.button>
          </motion.section>
        )}

        {activeSlide === 1 && (
          <motion.section
            key="slide-about"
            custom={direction}
            onPointerMove={handlePointerMove}
            initial={{ opacity: 0, y: direction > 0 ? 18 : -18, scale: 1.008 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: direction > 0 ? -18 : 18, scale: 0.992 }}
            transition={{ duration: 0.48, ease: SMOOTH_SLIDE_EASE }}
            className="relative flex h-full w-full flex-col justify-center overflow-hidden bg-black px-6 py-8 pt-20 sm:px-10 lg:px-14"
          >
            <motion.div
              aria-hidden="true"
              style={{ background: auraBackground }}
              className="pointer-events-none absolute inset-0"
            />

            <div className="relative z-10 mx-auto grid w-full max-w-6xl gap-10 lg:grid-cols-12 lg:items-center">
              <div className="space-y-6 lg:col-span-7">
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.04, ease: SMOOTH_SLIDE_EASE }}
                  className="space-y-3"
                >
                  <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12]">
                    A secret goes in quiet and comes out whole.
                  </h2>
                  <p className="max-w-2xl text-sm leading-relaxed text-zinc-400">
                    Whisper Pixels turns everyday media into a private vault right inside your
                    browser—no cloud uploads, no accounts, and no server-side traces.
                  </p>
                </motion.div>

                <div className="divide-y divide-white/10 border-y border-white/10">
                  {PIPELINE_STAGES.map((stage, i) => {
                    const isSelected = selectedStageIdx === i;
                    return (
                      <motion.div
                        key={stage.step}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: isSelected ? 4 : 0 }}
                        transition={{
                          duration: 0.36,
                          delay: 0.06 + i * 0.04,
                          ease: SMOOTH_SLIDE_EASE,
                        }}
                        onClick={() => setSelectedStageIdx(i as 0 | 1 | 2)}
                        className={`group flex items-start gap-4 py-3.5 transition-colors duration-200 cursor-pointer ${
                          isSelected ? "text-white" : "opacity-80 hover:opacity-100"
                        }`}
                      >
                        <span className="mt-0.5 font-mono text-xs text-zinc-300 transition-colors duration-200 group-hover:text-white">
                          {stage.step}
                        </span>
                        <div className="space-y-1">
                          <h3 className="text-sm font-medium text-white">{stage.title}</h3>
                          <p className="text-xs leading-relaxed text-zinc-400">{stage.detail}</p>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-6 lg:col-span-5">
                <motion.div
                  initial={{ opacity: 0, y: 14, scale: 0.992 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.42, delay: 0.08, ease: SMOOTH_SLIDE_EASE }}
                  className="rounded-2xl border border-white/12 bg-white/[0.025] p-5 backdrop-blur-sm"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-zinc-300">
                      Supported Carriers
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">4 CODECS</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {SUPPORTED_CARRIERS.map((carrier) => {
                      const Icon = carrier.icon;
                      return (
                        <div
                          key={carrier.label}
                          className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-black/50 p-3 transition-colors duration-200 hover:border-white/25"
                        >
                          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-zinc-300" />
                          <div>
                            <p className="text-xs font-medium text-white">{carrier.label}</p>
                            <p className="text-[11px] text-zinc-500">{carrier.sub}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.12, ease: SMOOTH_SLIDE_EASE }}
                  className="grid grid-cols-3 gap-4 px-1"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-zinc-300">
                      <Lock className="h-3.5 w-3.5" />
                      <span className="text-xs font-medium text-white">AES-256</span>
                    </div>
                    <p className="text-[11px] leading-snug text-zinc-500">
                      GCM authenticated encryption
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-zinc-300">
                      <Cpu className="h-3.5 w-3.5" />
                      <span className="text-xs font-medium text-white">Off-Thread</span>
                    </div>
                    <p className="text-[11px] leading-snug text-zinc-500">
                      Isolated Web Worker execution
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-zinc-300">
                      <EyeOff className="h-3.5 w-3.5" />
                      <span className="text-xs font-medium text-white">Fail-Closed</span>
                    </div>
                    <p className="text-[11px] leading-snug text-zinc-500">
                      Zero unverified data leakage
                    </p>
                  </div>
                </motion.div>
              </div>
            </div>
          </motion.section>
        )}

        {activeSlide === 2 && (
          <motion.section
            key="slide-architecture"
            custom={direction}
            onPointerMove={handlePointerMove}
            initial={{ opacity: 0, y: direction > 0 ? 18 : -18, scale: 1.008 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: direction > 0 ? -18 : 18, scale: 0.992 }}
            transition={{ duration: 0.48, ease: SMOOTH_SLIDE_EASE }}
            className="relative flex h-full w-full flex-col justify-center overflow-hidden bg-black px-6 py-8 pt-20 sm:px-10 lg:px-14"
          >
            <motion.div
              aria-hidden="true"
              style={{ background: auraBackground }}
              className="pointer-events-none absolute inset-0"
            />

            <div className="relative z-10 mx-auto grid w-full max-w-6xl gap-10 lg:grid-cols-12 lg:items-center">
              <div className="space-y-6 lg:col-span-7">
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.04, ease: SMOOTH_SLIDE_EASE }}
                  className="space-y-3"
                >
                  <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-[2.55rem] lg:leading-[1.12]">
                    Three focused rooms, one engine.
                  </h2>
                  <p className="max-w-2xl text-sm leading-relaxed text-zinc-400">
                    Whether you are tucking a message away, recovering one, or inspecting how an
                    encrypted envelope looks beside plain input, every operation stays isolated in
                    transient memory.
                  </p>
                </motion.div>

                <div className="divide-y divide-white/10 border-y border-white/10">
                  {ARCHITECTURE_LAYERS.map((layer, idx) => (
                    <motion.div
                      key={layer.title}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      whileHover={{ x: 4 }}
                      transition={{
                        duration: 0.36,
                        delay: 0.06 + idx * 0.04,
                        ease: SMOOTH_SLIDE_EASE,
                      }}
                      className="space-y-1 py-3.5"
                    >
                      <h3 className="text-sm font-medium text-white">{layer.title}</h3>
                      <p className="text-xs leading-relaxed text-zinc-400">{layer.detail}</p>
                    </motion.div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5">
                <motion.div
                  initial={{ opacity: 0, y: 14, scale: 0.992 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.42, delay: 0.08, ease: SMOOTH_SLIDE_EASE }}
                  className="rounded-2xl border border-white/12 bg-white/[0.025] p-5 backdrop-blur-sm space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-wider text-zinc-300">
                      Workspace Modes
                    </span>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    {WORKSPACE_ORDER.map((modeKey) => {
                      const info = WORKSPACE_MODES_INFO[modeKey];
                      const ModeIcon = info.icon;
                      const isSelected = selectedWorkspaceMode === modeKey;
                      return (
                        <button
                          key={modeKey}
                          type="button"
                          onClick={() => setSelectedWorkspaceMode(modeKey)}
                          className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                            isSelected
                              ? "border-white/40 bg-white/[0.06]"
                              : "border-white/8 bg-black/50 hover:border-white/20"
                          }`}
                        >
                          <ModeIcon className="mt-0.5 h-4 w-4 shrink-0 text-zinc-200" />
                          <div>
                            <p className="font-medium text-white">{info.title}</p>
                            <p className="text-[11px] text-zinc-400">{info.subtitle}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/60 p-3 text-[11px] text-zinc-300">
                    <div className="flex items-center gap-2 font-medium text-white">
                      <ActiveWorkspaceIcon className="h-3.5 w-3.5 text-zinc-300" />
                      <span>Selected Mode Overview</span>
                    </div>
                    <p className="mt-1 leading-relaxed text-zinc-400">
                      {activeWorkspaceDetail.spotlight}
                    </p>
                  </div>
                </motion.div>
              </div>
            </div>
          </motion.section>
        )}

        {activeSlide === 3 && (
          <motion.section
            key="slide-media-motion"
            custom={direction}
            onPointerMove={handlePointerMove}
            initial={{ opacity: 0, y: direction > 0 ? 18 : -18, scale: 1.008 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: direction > 0 ? -18 : 18, scale: 0.992 }}
            transition={{ duration: 0.48, ease: SMOOTH_SLIDE_EASE }}
            className="relative flex h-full w-full flex-col justify-center overflow-hidden bg-black px-6 py-8 pt-20 sm:px-10 lg:px-14"
          >
            <motion.div
              aria-hidden="true"
              style={{ background: auraBackground }}
              className="pointer-events-none absolute inset-0"
            />

            <div className="relative z-10 mx-auto grid w-full max-w-6xl gap-8 lg:grid-cols-12 lg:items-center">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.04, ease: SMOOTH_SLIDE_EASE }}
                className="space-y-5 lg:col-span-4"
              >
                <div className="space-y-2">
                  <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                    Step-by-Step Visual Guide
                  </h2>
                  <p className="text-xs leading-relaxed text-zinc-400 sm:text-sm">
                    Switch between Encryption and Decryption, and pick one media carrier to inspect
                    how the secret moves and transforms in real time.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/12 bg-white/[0.025] p-1">
                  <button
                    type="button"
                    onClick={() => setProcessMode("encrypt")}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
                      processMode === "encrypt"
                        ? "bg-white text-black"
                        : "text-zinc-300 hover:text-white"
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>Encrypt</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProcessMode("decrypt")}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
                      processMode === "decrypt"
                        ? "bg-white text-black"
                        : "text-zinc-300 hover:text-white"
                    }`}
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    <span>Decrypt</span>
                  </button>
                </div>

                <div className="space-y-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    Carrier Medium
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {MEDIA_ORDER.map((kind) => {
                      const item = MEDIA_STORIES[kind];
                      const Icon = item.icon;
                      const active = selectedMedia === kind;
                      return (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => setSelectedMedia(kind)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition-all duration-200 cursor-pointer ${
                            active
                              ? "bg-white text-black font-medium"
                              : "border border-white/15 bg-white/[0.03] text-zinc-300 hover:border-white/35 hover:text-white"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-2.5 text-xs">
                  <span className="font-mono text-[11px] text-zinc-400">
                    FLOW: {Math.round(visualProgress * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setPlayingVisual((p) => !p)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black px-3 py-1 text-[11px] font-medium text-white hover:border-white/35 cursor-pointer"
                  >
                    {playingVisual ? (
                      <>
                        <Pause className="h-3 w-3" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3" />
                        <span>Play</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 14, scale: 0.992 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.42, delay: 0.08, ease: SMOOTH_SLIDE_EASE }}
                className="lg:col-span-8"
              >
                <FocusedVisualizerPanel
                  media={selectedMedia}
                  mode={processMode}
                  progress={visualProgress}
                />
              </motion.div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
