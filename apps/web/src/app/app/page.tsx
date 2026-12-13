import type { Metadata } from "next";
import { Workspace } from "@/components/workspace/workspace";

export const metadata: Metadata = {
  title: "Editor (demo)",
  description: "Shell y máquina de estados de F05 con mocks explícitos.",
};

export default function WorkspacePage() {
  return <Workspace />;
}
