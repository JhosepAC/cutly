"use client";

import { useRouter } from "next/navigation";
import { Dropzone } from "@/components/ui/dropzone";

export function HeroUpload() {
  const router = useRouter();

  return (
    <Dropzone
      title="Arrastra una imagen aquí"
      hint="o elige un archivo · también puedes pegar con Ctrl+V"
      meta="JPG, PNG o WebP · hasta 15 MB · hasta 20 MP"
      onActivate={() => router.push("/app")}
    />
  );
}
