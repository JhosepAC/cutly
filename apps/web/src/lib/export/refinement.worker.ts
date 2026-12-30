import { refineRgbaGuided } from "@/lib/export/refinement";

interface RefinementWorkerRequest {
  readonly id: number;
  readonly buffer: ArrayBuffer;
  readonly width: number;
  readonly height: number;
}

interface RefinementWorkerResponse {
  readonly id: number;
  readonly buffer: ArrayBuffer;
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<RefinementWorkerRequest>) => void) | null;
  postMessage(message: RefinementWorkerResponse, transfer: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, buffer, width, height } = event.data;
  const data = new Uint8ClampedArray(buffer);
  refineRgbaGuided({ data, width, height });
  scope.postMessage({ id, buffer: data.buffer }, [data.buffer]);
};

export {};
