import { cn } from "@/lib/cn";

export interface SpinnerProps {
  readonly size?: "sm" | "lg";
  readonly className?: string;
}

export function Spinner({ size = "sm", className }: SpinnerProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none",
        size === "sm" ? "size-4" : "size-6",
        className,
      )}
    />
  );
}
