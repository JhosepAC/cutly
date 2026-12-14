/**
 * Lectura de la orientación EXIF (1–8). El navegador aplica la orientación al
 * decodificar con `imageOrientation: "from-image"`; este lector se usa para
 * detectar el valor y como fallback manual cuando el navegador no lo aplica.
 */

import type { InputFormat } from "@/lib/image/types";

function at(bytes: Uint8Array, index: number): number {
  return bytes[index] ?? 0;
}

function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
  if (bytes.length < offset + text.length) {
    return false;
  }
  for (let index = 0; index < text.length; index += 1) {
    if (at(bytes, offset + index) !== text.charCodeAt(index)) {
      return false;
    }
  }
  return true;
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (at(bytes, offset) << 8) | at(bytes, offset + 1);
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

function findJpegExif(bytes: Uint8Array): number | null {
  let offset = 2;

  while (offset + 4 < bytes.length) {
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

    const length = readUint16BE(bytes, markerOffset + 1);
    if (length < 2 || markerOffset + 1 + length > bytes.length) {
      return null;
    }

    const dataStart = markerOffset + 3;
    if (marker === 0xe1 && asciiAt(bytes, dataStart, "Exif\0\0")) {
      return dataStart + 6;
    }

    offset = markerOffset + 1 + length;
  }

  return null;
}

function findWebpExif(bytes: Uint8Array): number | null {
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const type = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const length =
      at(bytes, offset + 4) |
      (at(bytes, offset + 5) << 8) |
      (at(bytes, offset + 6) << 16) |
      (at(bytes, offset + 7) << 24);

    if (type === "EXIF") {
      const dataStart = offset + 8;
      return asciiAt(bytes, dataStart, "Exif\0\0") ? dataStart + 6 : dataStart;
    }

    offset += 8 + (length >>> 0) + (length % 2);
  }

  return null;
}

function findPngExif(bytes: Uint8Array): number | null {
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));

    if (type === "eXIf") {
      return offset + 8;
    }
    if (type === "IEND") {
      return null;
    }

    offset += 12 + length;
  }

  return null;
}

function readTiffOrientation(bytes: Uint8Array, tiffStart: number): number {
  if (tiffStart + 8 > bytes.length) {
    return 1;
  }

  const order = String.fromCharCode(...bytes.subarray(tiffStart, tiffStart + 2));
  if (order !== "II" && order !== "MM") {
    return 1;
  }
  const little = order === "II";
  const read16 = (offset: number): number =>
    little ? at(bytes, offset) | (at(bytes, offset + 1) << 8) : readUint16BE(bytes, offset);
  const read32 = (offset: number): number =>
    little
      ? (at(bytes, offset) |
          (at(bytes, offset + 1) << 8) |
          (at(bytes, offset + 2) << 16) |
          (at(bytes, offset + 3) << 24)) >>>
        0
      : readUint32BE(bytes, offset);

  if (read16(tiffStart + 2) !== 42) {
    return 1;
  }

  const ifdOffset = read32(tiffStart + 4);
  const ifdStart = tiffStart + ifdOffset;
  if (ifdStart + 2 > bytes.length) {
    return 1;
  }

  const entries = read16(ifdStart);
  for (let index = 0; index < entries; index += 1) {
    const entry = ifdStart + 2 + index * 12;
    if (entry + 12 > bytes.length) {
      return 1;
    }

    if (read16(entry) === 0x0112) {
      const type = read16(entry + 2);
      const count = read32(entry + 4);
      if (type !== 3 || count < 1) {
        return 1;
      }
      const value = read16(entry + 8);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }

  return 1;
}

export function readExifOrientation(bytes: Uint8Array, format: InputFormat): number {
  const tiffStart =
    format === "image/jpeg"
      ? findJpegExif(bytes)
      : format === "image/webp"
        ? findWebpExif(bytes)
        : findPngExif(bytes);

  return tiffStart === null ? 1 : readTiffOrientation(bytes, tiffStart);
}
