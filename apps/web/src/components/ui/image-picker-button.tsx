"use client";

import { useRef, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";

export interface ImagePickerButtonProps {
  readonly onFile: (file: File) => void;
  readonly children: ReactNode;
  readonly variant?: ButtonProps["variant"];
  readonly block?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
}

const accept = "image/jpeg,image/png,image/webp";

/** Botón que abre el selector nativo sin exponer un input visible. */
export function ImagePickerButton({
  onFile,
  children,
  variant = "secondary",
  block,
  disabled,
  className,
}: ImagePickerButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <Button
        variant={variant}
        block={block ?? false}
        disabled={disabled ?? false}
        className={className}
        onClick={() => inputRef.current?.click()}
      >
        {children}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        tabIndex={-1}
        disabled={disabled}
        aria-label="Elegir archivo de imagen"
        className="sr-only"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) {
            onFile(file);
          }
        }}
      />
    </>
  );
}
