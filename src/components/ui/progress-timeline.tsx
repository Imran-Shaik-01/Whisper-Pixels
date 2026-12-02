import { CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import { cn } from "../../lib/utils";

export type TimelineStepStatus = "pending" | "running" | "done" | "error";

export interface TimelineStep {
  id: string;
  title: string;
  detail?: string;
  status: TimelineStepStatus;
}

export interface ProgressTimelineProps {
  steps: readonly TimelineStep[];
  percent: number;
  className?: string;
}

export function ProgressTimeline({ steps, percent, className }: ProgressTimelineProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));

  return (
    <div className={cn("space-y-4", className)}>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-mono">
          <span className="text-[var(--text-secondary)]">PIPELINE PROGRESS</span>
          <span className="text-cyan-400">{clamped}%</span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={clamped}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 w-full overflow-hidden rounded-full bg-slate-800/80"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-500 transition-all duration-300"
            style={{ width: `${clamped}%` }}
          />
        </div>
      </div>

      <ol className="space-y-3">
        {steps.map((step) => (
          <li key={step.id} className="flex items-start gap-3">
            <span className="mt-0.5 shrink-0">
              {step.status === "done" && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              {step.status === "running" && (
                <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
              )}
              {step.status === "error" && <XCircle className="h-4 w-4 text-rose-400" />}
              {step.status === "pending" && <Circle className="h-4 w-4 text-slate-600" />}
            </span>
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "text-sm font-medium",
                  step.status === "pending"
                    ? "text-[var(--text-muted)]"
                    : "text-[var(--text-primary)]",
                )}
              >
                {step.title}
              </p>
              {step.detail && <p className="text-xs text-[var(--text-secondary)]">{step.detail}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
