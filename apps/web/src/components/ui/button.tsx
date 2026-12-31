"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "default" | "compact" | "large" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly block?: boolean;
  readonly loading?: boolean;
  readonly children: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-brand text-brand-ink hover:bg-brand-hover active:translate-y-px disabled:bg-line disabled:text-ink-muted",
  secondary:
    "border border-line-strong bg-panel text-ink hover:bg-subtle active:translate-y-px disabled:text-ink-muted",
  ghost:
    "bg-transparent text-ink-secondary hover:bg-subtle hover:text-ink active:translate-y-px disabled:text-ink-disabled",
};

const sizeClasses: Record<ButtonSize, string> = {
  default: "min-h-11 min-w-11 px-4 text-sm",
  compact: "min-h-11 min-w-11 px-3 text-sm",
  large: "min-h-13 min-w-11 px-6 text-base",
  icon: "size-11 p-0",
};

export function Button({
  variant = "primary",
  size = "default",
  block = false,
  loading = false,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] font-medium transition-[background-color,color,transform] duration-[var(--duration-fast)] disabled:cursor-not-allowed",
        variantClasses[variant],
        sizeClasses[size],
        block && "w-full",
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
        />
      ) : null}
      {children}
    </button>
  );
}
