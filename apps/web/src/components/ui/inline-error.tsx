"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

export interface InlineErrorProps {
  readonly title: string;
  readonly children: string;
  readonly actionLabel: string;
  readonly onAction: () => void;
  readonly focusAction?: boolean;
  readonly className?: string;
}

/** Error accionable: qué pasó, qué hacer y una salida enfocable. */
export function InlineError({
  title,
  children,
  actionLabel,
  onAction,
  focusAction = true,
  className,
}: InlineErrorProps) {
  const actionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (focusAction) {
      actionRef.current?.focus();
    }
  }, [focusAction]);

  return (
    <div
      role="alert"
      className={cn(
        "rounded-[var(--radius-md)] border border-danger bg-danger-bg p-4 text-sm text-danger",
        className,
      )}
    >
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-ink-secondary">{children}</p>
      <button
        ref={actionRef}
        type="button"
        onClick={onAction}
        className="mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-[var(--radius-sm)] font-semibold underline decoration-1 underline-offset-4 hover:decoration-2"
      >
        {actionLabel}
      </button>
    </div>
  );
}
