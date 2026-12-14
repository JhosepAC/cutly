/**
 * Fixtures binarios mínimos para tests unitarios (F06). No son imágenes
 * completas: contienen las cabeceras que leen el sniffer, las dimensiones y el
 * EXIF. Los E2E generan PNG reales en tiempo de ejecución.
 */

import type { SourceImage } from "@/lib/image/types";

export function ascii(text: string): number[] {
  return Array.from(text, (character) => character.charCodeAt(0));
}

export function concat(...parts: readonly (readonly number[])[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function u16be(value: number): number[] {
  return [(value >>> 8) & 0xff, value & 0xff];
}

function u32be(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function u32le(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

function u24le(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff];
}

function pngChunk(type: string, data: number[]): number[] {
  return [...u32be(data.length), ...ascii(type), ...data, 0, 0, 0, 0];
}

export function pngBytes(
  width = 120,
  height = 80,
  options: { readonly animated?: boolean; readonly orientation?: number } = {},
): Uint8Array {
  const chunks: number[] = [
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...pngChunk("IHDR", [...u32be(width), ...u32be(height), 8, 6, 0, 0, 0]),
  ];

  if (options.animated) {
    chunks.push(...pngChunk("acTL", [...u32be(2), ...u32be(0)]));
  }
  if (options.orientation !== undefined) {
    chunks.push(...pngChunk("eXIf", tiffOrientation(options.orientation, true)));
  }
  chunks.push(...pngChunk("IEND", []));
  return Uint8Array.from(chunks);
}

function tiffOrientation(orientation: number, little = true): number[] {
  const ifd = little
    ? [
        1,
        0,
        0x12,
        0x01,
        3,
        0,
        1,
        0,
        0,
        0,
        orientation & 0xff,
        (orientation >>> 8) & 0xff,
        0,
        0,
        0,
        0,
        0,
        0,
      ]
    : [0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];

  const header = little
    ? [0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0]
    : [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8];

  return [...header, ...ifd];
}

function jpegApp1(tiff: number[]): number[] {
  const payload = [...ascii("Exif\0\0"), ...tiff];
  const length = payload.length + 2;
  return [0xff, 0xe1, ...u16be(length), ...payload];
}

export function jpegBytes(
  width = 120,
  height = 80,
  options: { readonly orientation?: number; readonly little?: boolean } = {},
): Uint8Array {
  const sof = [
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    ...u16be(height),
    ...u16be(width),
    0x03,
    0x01,
    0x11,
    0x00,
    0x02,
    0x11,
    0x01,
    0x03,
    0x11,
    0x01,
  ];

  return Uint8Array.from([
    0xff,
    0xd8,
    ...(options.orientation === undefined
      ? []
      : jpegApp1(tiffOrientation(options.orientation, options.little ?? true))),
    ...sof,
    0xff,
    0xd9,
  ]);
}

export type WebpKind = "VP8X" | "VP8L" | "VP8";

function riffChunk(type: string, data: number[]): number[] {
  const padding = data.length % 2 === 1 ? [0] : [];
  return [...ascii(type), ...u32le(data.length), ...data, ...padding];
}

export function webpBytes(
  width = 120,
  height = 80,
  options: {
    readonly kind?: WebpKind;
    readonly animated?: boolean;
    readonly orientation?: number;
  } = {},
): Uint8Array {
  const kind = options.kind ?? "VP8X";
  const chunks: number[] = [];

  if (kind === "VP8X") {
    chunks.push(
      ...riffChunk("VP8X", [
        options.animated ? 0x02 : 0,
        0,
        0,
        0,
        ...u24le(width - 1),
        ...u24le(height - 1),
      ]),
    );
  } else if (kind === "VP8L") {
    const bits = (width - 1) | ((height - 1) << 14);
    chunks.push(...riffChunk("VP8L", [0x2f, ...u32le(bits)]));
  } else {
    chunks.push(
      ...riffChunk("VP8 ", [
        0,
        0,
        0,
        0x9d,
        0x01,
        0x2a,
        width & 0xff,
        (width >>> 8) & 0x3f,
        height & 0xff,
        (height >>> 8) & 0x3f,
      ]),
    );
  }

  if (options.orientation !== undefined) {
    chunks.push(
      ...riffChunk("EXIF", [...ascii("Exif\0\0"), ...tiffOrientation(options.orientation)]),
    );
  }
  if (options.animated) {
    chunks.push(...riffChunk("ANIM", [0, 0, 0, 0, 0, 0]));
  }

  const payload = [...ascii("WEBP"), ...chunks];
  return Uint8Array.from([...ascii("RIFF"), ...u32le(payload.length), ...payload]);
}

export function gifBytes(): Uint8Array {
  return Uint8Array.from([...ascii("GIF89a"), 0x01, 0x00, 0x01, 0x00, 0, 0, 0]);
}

export function svgBytes(): Uint8Array {
  return new TextEncoder().encode(
    '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
  );
}

export function heicBytes(): Uint8Array {
  return Uint8Array.from([
    0,
    0,
    0,
    0x18,
    ...ascii("ftyp"),
    ...ascii("heic"),
    0,
    0,
    0,
    0,
    ...ascii("mif1"),
    ...ascii("heic"),
  ]);
}

export function pdfBytes(): Uint8Array {
  return new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
}

let imageCounter = 0;

export function makeSourceImage(overrides: Partial<SourceImage> = {}): SourceImage {
  imageCounter += 1;
  return {
    id: `img-${imageCounter}`,
    name: "retrato.png",
    width: 120,
    height: 80,
    bytes: 2048,
    type: "image/png",
    previewUrl: `blob:test-${imageCounter}`,
    inferenceBytes: new Uint8Array([1, 2, 3]),
    inferenceType: "image/webp",
    inferenceWidth: 120,
    inferenceHeight: 80,
    ...overrides,
  };
}

export function resetImageCounter(): void {
  imageCounter = 0;
}
