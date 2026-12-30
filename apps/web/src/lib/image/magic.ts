/**
 * Detección del formato real por magic bytes (FR-U-004).
 *
 * No se confía en la extensión ni en el MIME declarado: un `.png` que contiene
 * un PDF o HTML debe rechazarse. El servidor repetirá esta comprobación (F07).
 */

export type SniffedFormat = "jpeg" | "png" | "webp" | "gif" | "svg" | "heic" | "unknown";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

function at(bytes: Uint8Array, index: number): number {
  return bytes[index] ?? 0;
}

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) {
    return false;
  }
  return signature.every((value, index) => bytes[index] === value);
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

function looksLikeSvg(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.length, 1024));
  const text = new TextDecoder("utf-8", { fatal: false })
    .decode(sample)
    .replace(/^\uFEFF/, "")
    .trimStart()
    .toLowerCase();

  if (text.startsWith("<svg")) {
    return true;
  }

  const documentStart = text.startsWith("<?xml") || text.startsWith("<!doctype svg");
  return documentStart && text.includes("<svg");
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) {
    return "";
  }
  let result = "";
  for (let index = 0; index < length; index += 1) {
    result += String.fromCharCode(at(bytes, offset + index));
  }
  return result;
}

function isHeic(bytes: Uint8Array): boolean {
  if (!asciiAt(bytes, 4, "ftyp")) {
    return false;
  }

  const brand = readAscii(bytes, 8, 4);
  return ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(brand);
}

export function sniffFormat(bytes: Uint8Array): SniffedFormat {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return "jpeg";
  }
  if (startsWith(bytes, PNG_SIGNATURE)) {
    return "png";
  }
  if (asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WEBP")) {
    return "webp";
  }
  if (asciiAt(bytes, 0, "GIF87a") || asciiAt(bytes, 0, "GIF89a")) {
    return "gif";
  }
  if (isHeic(bytes)) {
    return "heic";
  }
  if (looksLikeSvg(bytes)) {
    return "svg";
  }
  return "unknown";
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

/**
 * PNG y WebP pueden contener animaciones. GIF se rechaza antes por formato, así
 * que aquí solo se inspeccionan los dos formatos aceptados.
 */
export function isAnimated(bytes: Uint8Array, format: "png" | "webp"): boolean {
  if (format === "png") {
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const length = readUint32BE(bytes, offset);
      const type = readAscii(bytes, offset + 4, 4);
      if (type === "acTL") {
        return true;
      }
      if (type === "IEND") {
        return false;
      }
      const next = offset + 12 + length;
      if (next <= offset || next > bytes.length) {
        return false;
      }
      offset = next;
    }
    return false;
  }

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const type = readAscii(bytes, offset, 4);
    const length = readUint32LE(bytes, offset + 4);

    if (type === "ANIM") {
      return true;
    }

    if (type === "VP8X" && offset + 9 <= bytes.length) {
      const flags = at(bytes, offset + 8);
      if ((flags & 0x02) !== 0) {
        return true;
      }
    }

    const next = offset + 8 + length + (length % 2);
    if (next <= offset) {
      return false;
    }
    offset = next;
  }

  return false;
}

function isAsciiChunkType(bytes: Uint8Array, offset: number): boolean {
  for (let index = 0; index < 4; index += 1) {
    const value = at(bytes, offset + index);
    const isLetter = (value >= 0x41 && value <= 0x5a) || (value >= 0x61 && value <= 0x7a);
    if (!isLetter) {
      return false;
    }
  }
  return true;
}

function hasCompletePng(bytes: Uint8Array): boolean {
  if (!startsWith(bytes, PNG_SIGNATURE)) {
    return false;
  }

  let offset = 8;
  let seenIhdr = false;
  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    if (!isAsciiChunkType(bytes, offset + 4)) {
      return false;
    }
    const type = readAscii(bytes, offset + 4, 4);
    const end = offset + 12 + length;
    if (!Number.isSafeInteger(end) || end > bytes.length) {
      return false;
    }
    if (!seenIhdr) {
      if (type !== "IHDR" || length !== 13) {
        return false;
      }
      seenIhdr = true;
    }
    if (type === "IEND") {
      return length === 0 && end === bytes.length;
    }
    offset = end;
  }
  return false;
}

function isWebpChunkType(bytes: Uint8Array, offset: number): boolean {
  for (let index = 0; index < 4; index += 1) {
    const value = at(bytes, offset + index);
    const isAllowed =
      (value >= 0x41 && value <= 0x5a) ||
      (value >= 0x61 && value <= 0x7a) ||
      (value >= 0x30 && value <= 0x39) ||
      value === 0x20;
    if (!isAllowed) {
      return false;
    }
  }
  return true;
}

function hasCompleteWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12 || !asciiAt(bytes, 0, "RIFF") || !asciiAt(bytes, 8, "WEBP")) {
    return false;
  }
  const riffSize = readUint32LE(bytes, 4);
  if (riffSize < 4 || 8 + riffSize !== bytes.length) {
    return false;
  }

  let offset = 12;
  let seenImageChunk = false;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length || !isWebpChunkType(bytes, offset)) {
      return false;
    }
    const type = readAscii(bytes, offset, 4);
    const length = readUint32LE(bytes, offset + 4);
    const padded = length + (length % 2);
    const end = offset + 8 + padded;
    if (!Number.isSafeInteger(end) || end > bytes.length) {
      return false;
    }
    if (type === "VP8 " || type === "VP8L" || type === "VP8X") {
      seenImageChunk = true;
    }
    offset = end;
  }
  return seenImageChunk && offset === bytes.length;
}

function hasCompleteJpeg(bytes: Uint8Array): boolean {
  if (!startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return false;
  }

  let offset = 2;
  while (offset < bytes.length) {
    if (at(bytes, offset) !== 0xff) {
      return false;
    }
    let markerOffset = offset + 1;
    while (markerOffset < bytes.length && at(bytes, markerOffset) === 0xff) {
      markerOffset += 1;
    }
    if (markerOffset >= bytes.length) {
      return false;
    }
    const marker = at(bytes, markerOffset);
    if (marker === 0xd9) {
      return markerOffset + 1 === bytes.length;
    }
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset = markerOffset + 1;
      continue;
    }
    if (markerOffset + 2 >= bytes.length) {
      return false;
    }
    const length = (at(bytes, markerOffset + 1) << 8) | at(bytes, markerOffset + 2);
    if (length < 2) {
      return false;
    }

    if (marker === 0xda) {
      let position = markerOffset + 1 + length;
      if (position > bytes.length) {
        return false;
      }
      let nextSegment = false;
      while (position + 1 < bytes.length) {
        if (at(bytes, position) !== 0xff) {
          position += 1;
          continue;
        }
        const next = at(bytes, position + 1);
        if (next === 0xd9) {
          return position + 2 === bytes.length;
        }
        if (next === 0x00 || next === 0xff) {
          position += next === 0xff ? 1 : 2;
          continue;
        }
        if (next >= 0xd0 && next <= 0xd7) {
          position += 2;
          continue;
        }
        offset = position;
        nextSegment = true;
        break;
      }
      if (nextSegment) {
        continue;
      }
      return false;
    }

    const end = markerOffset + 1 + length;
    if (end > bytes.length) {
      return false;
    }
    offset = end;
  }
  return false;
}

/**
 * Comprueba que el contenedor esté completo y termine exactamente al final del
 * archivo. Un polyglot (imagen válida + HTML/ZIP/otro documento pegado) o un
 * contenedor truncado se rechaza antes de decodificar.
 */
export function hasValidContainer(bytes: Uint8Array, format: "jpeg" | "png" | "webp"): boolean {
  switch (format) {
    case "png":
      return hasCompletePng(bytes);
    case "jpeg":
      return hasCompleteJpeg(bytes);
    case "webp":
      return hasCompleteWebp(bytes);
  }
}
