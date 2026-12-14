"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { Dropzone } from "@/components/ui/dropzone";
import { useImagePaste } from "@/hooks/use-image-paste";
import { stashPendingUpload } from "@/lib/image/pending-upload";

/**
 * La portada no procesa la imagen: guarda el archivo y navega al workspace, que
 * lo valida y normaliza al montar.
 */
export function HeroUpload() {
  const router = useRouter();

  const handleFile = useCallback(
    (file: File) => {
      stashPendingUpload(file);
      router.push("/app");
    },
    [router],
  );

  useImagePaste(handleFile);

  return (
    <Dropzone
      title="Arrastra una imagen aquí"
      hint="o elige un archivo · también puedes pegar con Ctrl+V"
      meta="JPG, PNG o WebP · hasta 15 MB · hasta 20 MP"
      onFile={handleFile}
    />
  );
}
