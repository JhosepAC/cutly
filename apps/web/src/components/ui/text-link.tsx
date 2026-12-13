import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type TextLinkVariant = "inline" | "standalone" | "nav";

export interface TextLinkProps {
  readonly href: string;
  readonly children: ReactNode;
  readonly variant?: TextLinkVariant;
  readonly className?: string;
  readonly "aria-current"?: "page" | "step" | "location" | "date" | "time" | "true" | "false";
}

const variantClasses: Record<TextLinkVariant, string> = {
  inline: "underline decoration-1 underline-offset-4 hover:decoration-2",
  standalone:
    "inline-flex min-h-11 items-center font-medium text-link underline decoration-1 underline-offset-4 hover:decoration-2",
  nav: "inline-flex min-h-11 items-center rounded-[var(--radius-sm)] px-2 text-sm font-medium text-ink-secondary hover:bg-subtle hover:text-ink",
};

export function TextLink({
  href,
  children,
  variant = "inline",
  className,
  "aria-current": ariaCurrent,
}: TextLinkProps) {
  return (
    <Link href={href} aria-current={ariaCurrent} className={cn(variantClasses[variant], className)}>
      {children}
    </Link>
  );
}
