import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { cn } from "../../lib/utils";

export type ToastVariant = "success" | "warning" | "info";

export interface ToastBannerProps {
  title: string;
  description?: string;
  variant?: ToastVariant;
  onDismiss?: () => void;
  className?: string;
}

export function ToastBanner({
  title,
  description,
  variant = "info",
  onDismiss,
  className,
}: ToastBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "glass-panel flex items-start gap-3 rounded-xl p-4 text-sm shadow-lg",
        variant === "success" && "border-emerald-500/40",
        variant === "warning" && "border-amber-500/40",
        variant === "info" && "border-cyan-500/40",
        className,
      )}
    >
      {variant === "success" && (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
      )}
      {variant === "warning" && (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
      )}
      {variant === "info" && <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />}
      <div className="flex-1">
        <p className="font-medium text-[var(--text-primary)]">{title}</p>
        {description && (
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{description}</p>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
