import type { Metadata } from "next";
import { Workspace } from "@/components/workspace/workspace-loader";

export const metadata: Metadata = {
  title: "Editor",
  description: "Carga, validación y normalización de imágenes; recorte simulado.",
};

export default function WorkspacePage() {
  return <Workspace />;
}
