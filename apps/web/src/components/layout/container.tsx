import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Container({
  children,
  narrow = false,
  className,
}: {
  readonly children: ReactNode;
  readonly narrow?: boolean;
  readonly className?: string;
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-[var(--container-pad)]",
        narrow ? "max-w-3xl" : "max-w-[var(--container-max)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Section({
  children,
  id,
  tinted = false,
  className,
}: {
  readonly children: ReactNode;
  readonly id?: string;
  readonly tinted?: boolean;
  readonly className?: string;
}) {
  return (
    <section id={id} className={cn("py-14 sm:py-20", tinted && "bg-subtle", className)}>
      <Container>{children}</Container>
    </section>
  );
}
