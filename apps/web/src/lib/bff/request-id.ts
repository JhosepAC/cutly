/**
 * Identificadores de correlación del BFF (F07).
 *
 * El servidor ignora siempre el `X-Request-Id` que envíe el cliente (T-24): el
 * valor se genera aquí con el formato `req_` + ULID de 26 caracteres, que es el
 * que documenta el contrato.
 */

import { randomBytes } from "node:crypto";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TIME_LENGTH = 10;
const RANDOM_LENGTH = 16;

export const REQUEST_ID_PATTERN = /^req_[0-9A-HJKMNP-TV-Z]{26}$/;

function encodeTime(timestamp: number): string {
  let remaining = Math.max(0, Math.trunc(timestamp));
  const characters: string[] = new Array<string>(TIME_LENGTH);

  for (let index = TIME_LENGTH - 1; index >= 0; index -= 1) {
    characters[index] = CROCKFORD[remaining % 32] ?? "0";
    remaining = Math.floor(remaining / 32);
  }

  return characters.join("");
}

function encodeRandom(): string {
  const bytes = randomBytes(10);
  let buffer = 0;
  let bits = 0;
  let result = "";

  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      bits -= 5;
      result += CROCKFORD[(buffer >>> bits) & 0x1f] ?? "0";
    }
  }

  return result.slice(0, RANDOM_LENGTH);
}

export function createRequestId(now: number = Date.now()): string {
  return `req_${encodeTime(now)}${encodeRandom()}`;
}

export function isRequestId(value: string): boolean {
  return REQUEST_ID_PATTERN.test(value);
}
