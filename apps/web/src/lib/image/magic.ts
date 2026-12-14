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
      offset += 12 + length;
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

    offset += 8 + length + (length % 2);
  }

  return false;
}
