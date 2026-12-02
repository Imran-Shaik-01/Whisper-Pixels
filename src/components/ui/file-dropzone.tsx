import * as React from "react";
import { UploadCloud } from "lucide-react";
import { cn } from "../../lib/utils";

export interface FileDropzoneProps {
  accept?: string;
  label?: string;
  helperText?: string;
  onFileSelect?: (file: File) => void;
  disabled?: boolean;
  className?: string;
}

export function FileDropzone({
  accept,
  label = "Drop a carrier file here, or click to browse",
  helperText = "Files never leave this browser tab",
  onFileSelect,
  disabled = false,
  className,
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  const handleFiles = (files: FileList | null) => {
    const first = files?.[0];
    if (first && onFileSelect) {
      onFileSelect(first);
    }
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label={label}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if (!disabled && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (!disabled) handleFiles(e.dataTransfer.files);
      }}
      className={cn(
        "group relative flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)]/70 px-6 py-9 text-center transition-all cursor-pointer hover:border-cyan-400 hover:bg-cyan-500/[0.04]",
        isDragging && "border-cyan-300 bg-cyan-500/10 shadow-[0_0_32px_rgba(34,211,238,0.14)]",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-2 left-2 h-2.5 w-2.5 border-t-2 border-l-2 border-cyan-400/60 transition-colors group-hover:border-cyan-300"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-2 right-2 h-2.5 w-2.5 border-t-2 border-r-2 border-cyan-400/60 transition-colors group-hover:border-cyan-300"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 left-2 h-2.5 w-2.5 border-b-2 border-l-2 border-cyan-400/60 transition-colors group-hover:border-cyan-300"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-2 right-2 h-2.5 w-2.5 border-b-2 border-r-2 border-cyan-400/60 transition-colors group-hover:border-cyan-300"
      />

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-400/10 text-cyan-300 transition-transform group-hover:scale-105">
        <UploadCloud className="h-5 w-5" />
      </div>
      <p className="text-sm font-medium text-[var(--text-primary)]">{label}</p>
      <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">{helperText}</p>
    </div>
  );
}
