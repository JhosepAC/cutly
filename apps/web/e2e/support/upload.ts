import { expect, type JSHandle, type Page } from "@playwright/test";

/**
 * Utilidades E2E para F06. Las imágenes se generan en el navegador en tiempo de
 * ejecución: no se versiona ningún binario y la prueba ejerce el mismo camino
 * que un archivo real del usuario.
 */

export interface GeneratedImage {
  readonly width: number;
  readonly height: number;
  readonly type?: "image/png" | "image/jpeg";
  readonly quality?: number;
}

export async function canvasImage(page: Page, options: GeneratedImage): Promise<Buffer> {
  const dataUrl = await page.evaluate(({ width, height, type, quality }) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("canvas 2D no disponible");
    }

    const gradient = context.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#c6f24e");
    gradient.addColorStop(1, "#f5b7a1");
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#0b0f14";
    context.fillRect(width / 4, height / 4, width / 2, height / 2);

    return canvas.toDataURL(type ?? "image/png", quality ?? 0.9);
  }, options);

  const base64 = dataUrl.split(",")[1] ?? "";
  return Buffer.from(base64, "base64");
}

/** Inserta un bloque EXIF con la orientación indicada después del SOI. */
export function withJpegOrientation(jpeg: Buffer, orientation: number): Buffer {
  const tiff = Buffer.from([
    0x49,
    0x49,
    0x2a,
    0x00,
    0x08,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    0x12,
    0x01,
    0x03,
    0x00,
    0x01,
    0x00,
    0x00,
    0x00,
    orientation,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ]);
  const payload = Buffer.concat([Buffer.from("Exif\0\0", "binary"), tiff]);
  const app1 = Buffer.alloc(4 + payload.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(payload.length + 2, 2);
  payload.copy(app1, 4);

  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}

export interface UploadFile {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

export async function pickFile(page: Page, file: UploadFile): Promise<void> {
  await page.locator('input[type="file"]').first().setInputFiles(file);
}

/** Crea un DataTransfer con el archivo para simular arrastrar y soltar. */
export async function dragDataTransfer(
  page: Page,
  file: UploadFile,
): Promise<JSHandle<DataTransfer>> {
  return page.evaluateHandle(
    ({ name, mimeType, base64 }) => {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], name, { type: mimeType }));
      return transfer;
    },
    {
      name: file.name,
      mimeType: file.mimeType,
      base64: file.buffer.toString("base64"),
    },
  );
}

/** Simula Ctrl+V con una imagen en el portapapeles. */
export async function pasteImage(page: Page, file: UploadFile): Promise<void> {
  await page.evaluate(
    ({ name, mimeType, base64 }) => {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], name, { type: mimeType }));
      window.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }),
      );
    },
    {
      name: file.name,
      mimeType: file.mimeType,
      base64: file.buffer.toString("base64"),
    },
  );
}

export async function expectLiveAssets(page: Page, count: number): Promise<void> {
  const details = page.locator("details");
  const isOpen = await details.evaluate((element) => (element as HTMLDetailsElement).open);
  if (!isOpen) {
    await details.locator("summary").click();
  }
  await expect(page.getByText(new RegExp(`Assets de imagen vivos:\\s*${count}`))).toBeVisible();
}

export async function openDiagnostics(page: Page): Promise<void> {
  const details = page.locator("details");
  const isOpen = await details.evaluate((element) => (element as HTMLDetailsElement).open);
  if (!isOpen) {
    await details.locator("summary").click();
  }
}
