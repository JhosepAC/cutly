/**
 * Lectura de dimensiones desde las cabeceras, antes de decodificar la imagen.
 * Permite rechazar >20 MP y <64×64 sin asignar memoria del bitmap completo.
 */

import type { InputFormat } from "@/lib/image/types";

export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

function at(bytes: Uint8Array, index: number): number {
  return bytes[index] ?? 0;
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (at(bytes, offset) << 8) | at(bytes, offset + 1);
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return at(bytes, offset) | (at(bytes, offset + 1) << 8) | (at(bytes, offset + 2) << 16);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((at(bytes, offset) << 24) |
      (at(bytes, offset + 1) << 16) |
      (at(bytes, offset + 2) << 8) |
      at(bytes, offset + 3)) >>>
    0
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (at(bytes, offset) |
      (at(bytes, offset + 1) << 8) |
      (at(bytes, offset + 2) << 16) |
      (at(bytes, offset + 3) << 24)) >>>
    0
  );
}

const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

function readJpegSize(bytes: Uint8Array): ImageSize | null {
  let offset = 2;

  while (offset + 3 < bytes.length) {
    if (at(bytes, offset) !== 0xff) {
      offset += 1;
      continue;
    }

    let markerOffset = offset + 1;
    while (at(bytes, markerOffset) === 0xff) {
      markerOffset += 1;
    }

    const marker = at(bytes, markerOffset);
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01) {
      offset = markerOffset + 1;
      continue;
    }
    if (marker >= 0xd0 && marker <= 0xd7) {
      offset = markerOffset + 1;
      continue;
    }
    if (marker === 0xda) {
      return null;
    }

    const length = readUint16BE(bytes, markerOffset + 1);
    if (length < 2 || markerOffset + 1 + length > bytes.length) {
      return null;
    }

    if (SOF_MARKERS.has(marker)) {
      const height = readUint16BE(bytes, markerOffset + 4);
      const width = readUint16BE(bytes, markerOffset + 6);
      return width > 0 && height > 0 ? { width, height } : null;
    }

    offset = markerOffset + 1 + length;
  }

  return null;
}

function readPngSize(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 24) {
    return null;
  }
  if (String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR") {
    return null;
  }

  const width = readUint32BE(bytes, 16);
  const height = readUint32BE(bytes, 20);
  return width > 0 && height > 0 ? { width, height } : null;
}

function readWebpSize(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 21) {
    return null;
  }

  const chunk = String.fromCharCode(...bytes.subarray(12, 16));
  const data = 20;

  if (chunk === "VP8X") {
    if (bytes.length < 30) {
      return null;
    }
    const width = readUint24LE(bytes, data + 4) + 1;
    const height = readUint24LE(bytes, data + 7) + 1;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (chunk === "VP8L") {
    if (bytes.length < 25 || at(bytes, data) !== 0x2f) {
      return null;
    }
    const bits = readUint32LE(bytes, data + 1);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }

  if (chunk === "VP8 ") {
    if (
      bytes.length < 30 ||
      !(
        at(bytes, data + 3) === 0x9d &&
        at(bytes, data + 4) === 0x01 &&
        at(bytes, data + 5) === 0x2a
      )
    ) {
      return null;
    }
    const width = (at(bytes, data + 6) | (at(bytes, data + 7) << 8)) & 0x3fff;
    const height = (at(bytes, data + 8) | (at(bytes, data + 9) << 8)) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  return null;
}

export function readImageSize(bytes: Uint8Array, format: InputFormat): ImageSize | null {
  switch (format) {
    case "image/jpeg":
      return readJpegSize(bytes);
    case "image/png":
      return readPngSize(bytes);
    case "image/webp":
      return readWebpSize(bytes);
  }
}
