import { cn } from "@/lib/cn";

export type StatusTone = "idle" | "working" | "success" | "warning" | "error" | "offline";

const toneClasses: Record<StatusTone, string> = {
  idle: "bg-ink-muted",
  working: "bg-link",
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-danger",
  offline: "bg-ink-muted",
};

export interface StatusBarProps {
  readonly label: string;
  readonly tone?: StatusTone;
  readonly className?: string;
}

export function StatusBar({ label, tone = "idle", className }: StatusBarProps) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-2 text-sm font-medium text-ink-secondary",
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-2.5 rounded-full", toneClasses[tone])} />
      {label}
    </p>
  );
}
