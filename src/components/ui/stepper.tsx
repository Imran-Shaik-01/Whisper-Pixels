import { Check } from "lucide-react";
import { cn } from "../../lib/utils";

export interface StepItem {
  id: string;
  label: string;
}

export interface StepperProps {
  steps: readonly StepItem[];
  currentStep: number;
  className?: string;
}

export function Stepper({ steps, currentStep, className }: StepperProps) {
  return (
    <nav aria-label="Progress steps" className={cn("w-full", className)}>
      <ol className="flex items-center justify-between gap-2">
        {steps.map((step, index) => {
          const isCompleted = index < currentStep;
          const isActive = index === currentStep;
          return (
            <li key={step.id} className="flex flex-1 items-center gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  aria-current={isActive ? "step" : undefined}
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-mono font-semibold transition-colors",
                    isCompleted && "border-cyan-400 bg-cyan-400/20 text-cyan-300",
                    isActive &&
                      "border-cyan-400 bg-gradient-to-br from-cyan-400 to-indigo-500 text-slate-950",
                    !isCompleted &&
                      !isActive &&
                      "border-[var(--border-subtle)] bg-slate-900/60 text-[var(--text-muted)]",
                  )}
                >
                  {isCompleted ? <Check className="h-4 w-4" /> : index + 1}
                </span>
                <span
                  className={cn(
                    "hidden text-xs font-medium sm:inline",
                    isActive ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]",
                  )}
                >
                  {step.label}
                </span>
              </div>
              {index < steps.length - 1 && (
                <div
                  className={cn(
                    "h-px flex-1 transition-colors",
                    isCompleted ? "bg-cyan-400/60" : "bg-[var(--border-subtle)]",
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
