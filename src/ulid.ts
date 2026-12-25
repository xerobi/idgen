// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

// ULID (Universally Unique Lexicographically Sortable Identifier) generation.
//
// Edge compatible: uses only Web Crypto (`globalThis.crypto`).
// Works in Cloudflare Workers, Vercel Edge, Deno, Bun, browsers and Node 18+.
//
// Based on the ULID spec: https://github.com/ulid/spec
// - 128 bits: 48 bits timestamp + 80 bits randomness
// - Lexicographically sortable
// - Canonical string representation: 26 characters (base32/Crockford's Base32)

// ============================================================
// Constants
// ============================================================

/** ULID length in bytes (128 bits = 16 bytes) */
export const ULID_BYTES = 16;

/** ULID length in characters (26 base32 characters) */
export const ULID_LENGTH = 26;

/** Time component length in characters (10 chars for 48 bits) */
export const ULID_TIME_LENGTH = 10;

/** Random component length in characters (16 chars for 80 bits) */
export const ULID_RANDOM_LENGTH = 16;

/** Maximum timestamp value (2^48 - 1) */
export const ULID_MAX_TIME = 0xffffffffffff;

/** Minimum timestamp value (0) */
export const ULID_MIN_TIME = 0;

/** Crockford's Base32 alphabet (excluding ambiguous characters I, L, O, U) */
export const ULID_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ" as const;

/** Base32 alphabet as array for indexing */
const BASE32_CHARS: readonly string[] = ULID_ALPHABET.split("");

/** Character to index map for decoding */
const CHAR_TO_INDEX: Record<string, number> = Object.fromEntries(
  BASE32_CHARS.map((ch, i) => [ch, i])
);

// ============================================================
// Types
// ============================================================

export interface ULIDOptions {
  /** Custom timestamp in milliseconds. Default: current time. */
  time?: number;
}

export interface ULIDGeneratorConfig {
  /** Custom random byte generator. Default: uses crypto.getRandomValues. */
  random?: () => Uint8Array;
}

export interface ULID {
  /** The ULID string (26 characters) */
  value: string;
  /** The timestamp in milliseconds */
  time: number;
  /** The randomness bytes (10 bytes) */
  random: Uint8Array;
}

// ============================================================
// Validation
// ============================================================

/** Validates a ULID string format */
export function isULID(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length !== ULID_LENGTH) return false;

  // Check all characters are in the base32 alphabet
  for (let i = 0; i < ULID_LENGTH; i++) {
    if (!(value[i]! in CHAR_TO_INDEX)) return false;
  }

  return true;
}

// ============================================================
// Encoding / Decoding
// ============================================================

/**
 * Encodes a 48-bit timestamp to 10 base32 characters (50 bits; the top two
 * bits are always zero, so the first character is at most "7").
 *
 * JavaScript bitwise operators truncate to 32 bits, so this uses division and
 * modulo on the (safe-integer) timestamp instead.
 */
function encodeTime(time: number): string {
  if (!Number.isInteger(time) || time < 0 || time > ULID_MAX_TIME) {
    throw new RangeError(`Timestamp out of range: ${time}`);
  }

  let out = "";
  let remaining = time;

  // Least significant character first, then reverse by prepending.
  for (let i = 0; i < ULID_TIME_LENGTH; i++) {
    out = BASE32_CHARS[remaining % 32]! + out;
    remaining = Math.floor(remaining / 32);
  }

  return out;
}

/**
 * Decodes 10 base32 characters to a 48-bit timestamp.
 * Throws if the value does not fit in 48 bits (first character above "7").
 */
function decodeTime(encoded: string): number {
  if (encoded.length !== ULID_TIME_LENGTH) {
    throw new RangeError(`Invalid time encoding length: ${encoded.length}, expected ${ULID_TIME_LENGTH}`);
  }

  let time = 0;

  for (let i = 0; i < ULID_TIME_LENGTH; i++) {
    const ch = encoded[i]!;
    const index = CHAR_TO_INDEX[ch];
    if (index === undefined) {
      throw new RangeError(`Invalid character in time encoding: ${ch}`);
    }
    // Stays below 2^50, well within Number.MAX_SAFE_INTEGER.
    time = time * 32 + index;
  }

  if (time > ULID_MAX_TIME) {
    throw new RangeError(`Timestamp out of range: ${encoded}`);
  }

  return time;
}

/**
 * Encodes 10 bytes (80 bits) to 16 base32 characters.
 * Each character represents 5 bits.
 */
function encodeRandom(random: Uint8Array): string {
  if (random.length !== 10) {
    throw new RangeError(`Random bytes must be 10 bytes, got ${random.length}`);
  }

  let out = "";
  let buffer = 0;
  let bitsInBuffer = 0;

  for (let i = 0; i < 10; i++) {
    const byte = random[i]!;
    buffer = (buffer << 8) | byte;
    bitsInBuffer += 8;

    // Extract as many 5-bit characters as we can
    while (bitsInBuffer >= 5) {
      bitsInBuffer -= 5;
      const index = (buffer >>> bitsInBuffer) & 0x1f;
      out += BASE32_CHARS[index]!;
    }
  }

  return out;
}

/**
 * Decodes 16 base32 characters to 10 bytes (80 bits).
 */
function decodeRandom(encoded: string): Uint8Array {
  if (encoded.length !== ULID_RANDOM_LENGTH) {
    throw new RangeError(`Invalid random encoding length: ${encoded.length}, expected ${ULID_RANDOM_LENGTH}`);
  }

  const random = new Uint8Array(10);
  let buffer = 0;
  let bitsInBuffer = 0;
  let byteIndex = 0;

  for (let i = 0; i < ULID_RANDOM_LENGTH; i++) {
    const ch = encoded[i]!;
    const index = CHAR_TO_INDEX[ch];
    if (index === undefined) {
      throw new RangeError(`Invalid character in random encoding: ${ch}`);
    }

    buffer = (buffer << 5) | index;
    bitsInBuffer += 5;

    // Extract as many bytes as we can
    while (bitsInBuffer >= 8 && byteIndex < 10) {
      bitsInBuffer -= 8;
      random[byteIndex++] = (buffer >>> bitsInBuffer) & 0xff;
    }
  }

  return random;
}

// ============================================================
// ULID Generator
// ============================================================

export class ULIDGenerator {
  private readonly random: () => Uint8Array;

  constructor(config: ULIDGeneratorConfig = {}) {
    this.random = config.random ?? (() => {
      const bytes = new Uint8Array(10);
      globalThis.crypto.getRandomValues(bytes);
      return bytes;
    });
  }

  /**
   * Generates a ULID.
   * @param options Optional configuration
   * @returns The ULID string
   */
  generate(options: ULIDOptions = {}): string {
    const time = options.time ?? Date.now();
    const random = this.random();
    return this.encode(time, random);
  }

  /**
   * Generates a ULID with full details.
   * @param options Optional configuration
   * @returns The ULID with value, timestamp, and randomness
   */
  generateDetailed(options: ULIDOptions = {}): ULID {
    const time = options.time ?? Date.now();
    const random = this.random();
    const value = this.encode(time, random);
    return { value, time, random: new Uint8Array(random) };
  }

  /**
   * Encodes a ULID from timestamp and randomness.
   * @param time Timestamp in milliseconds
   * @param random 10 bytes of randomness
   * @returns The ULID string
   */
  encode(time: number, random: Uint8Array): string {
    const timeStr = encodeTime(time);
    const randomStr = encodeRandom(random);
    return timeStr + randomStr;
  }

  /**
   * Decodes a ULID to extract timestamp and randomness.
   * @param ulid The ULID string
   * @returns The decoded ULID with value, timestamp, and randomness
   */
  decode(ulid: string): ULID {
    if (!isULID(ulid)) {
      throw new TypeError(`Invalid ULID: ${ulid}`);
    }

    const timeStr = ulid.slice(0, ULID_TIME_LENGTH);
    const randomStr = ulid.slice(ULID_TIME_LENGTH, ULID_LENGTH);
    const time = decodeTime(timeStr);
    const random = decodeRandom(randomStr);

    return { value: ulid, time, random };
  }

  /**
   * Extracts the timestamp from a ULID.
   * @param ulid The ULID string
   * @returns The timestamp in milliseconds
   */
  time(ulid: string): number {
    if (!isULID(ulid)) {
      throw new TypeError(`Invalid ULID: ${ulid}`);
    }
    return decodeTime(ulid.slice(0, ULID_TIME_LENGTH));
  }

  /**
   * Checks if a value is a valid ULID.
   * @param value The value to check
   * @returns True if valid ULID
   */
  is(value: unknown): value is string {
    return isULID(value);
  }

  /**
   * Validates a ULID string.
   * @param value The value to validate
   * @returns True if valid ULID
   */
  static is(value: unknown): value is string {
    return isULID(value);
  }
}

/** Default ULID generator instance */
export const ulidgen = new ULIDGenerator();

/**
 * Generates a ULID (shorthand).
 * @param options Optional configuration
 * @returns The ULID string
 */
export function generateULID(options: ULIDOptions = {}): string {
  return ulidgen.generate(options);
}

/**
 * Creates a new ULID generator.
 * @param config Generator configuration
 * @returns A new ULID generator
 */
export function createULIDGenerator(config: ULIDGeneratorConfig = {}): ULIDGenerator {
  return new ULIDGenerator(config);
}
