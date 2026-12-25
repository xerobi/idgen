// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

// CUID2 (Collision-resistant Unique IDentifier, version 2) generation.
//
// Edge compatible: uses only Web Crypto (`globalThis.crypto`).
//
// Follows the reference algorithm from https://github.com/paralleldrive/cuid2:
//
//   id = randomLetter + hash(time + salt + counter + fingerprint)
//
// where `hash` is SHA3-512 rendered in base 36. CUID2 IDs are opaque and not
// sortable: the hash deliberately hides the timestamp and counter, which makes
// them hard to guess or enumerate.

import { sha3_512 } from "./sha3.js";

// ============================================================
// Constants
// ============================================================

/** Default ID length in characters. */
export const CUID_DEFAULT_LENGTH = 24;

/** Smallest allowed ID length. */
export const CUID_MIN_LENGTH = 2;

/** Largest allowed ID length. */
export const CUID_MAX_LENGTH = 32;

/** Upper bound (exclusive) of the randomly chosen initial counter value. */
const INITIAL_COUNT_MAX = 476782367;

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const CUID_PATTERN = /^[a-z][0-9a-z]+$/;
const encoder = new TextEncoder();

// ============================================================
// Types
// ============================================================

export interface CuidGeneratorOptions {
  /** ID length, 2..32. Default: 24. */
  length?: number;
  /**
   * Source of random numbers in `[0, 1)`, like `Math.random`.
   * Default: a uniform generator backed by `crypto.getRandomValues`.
   */
  random?: () => number;
  /** Clock returning Unix milliseconds. Default: `Date.now`. */
  now?: () => number;
  /**
   * Host fingerprint mixed into every hash. Default: derived from the global
   * environment plus fresh randomness.
   */
  fingerprint?: string;
  /** Initial counter value. Default: random. */
  counter?: number;
}

export interface CuidValidationOptions {
  /** Minimum accepted length. Default: 2. */
  minLength?: number;
  /** Maximum accepted length. Default: 32. */
  maxLength?: number;
}

// ============================================================
// Helpers
// ============================================================

function cryptoRandom(): number {
  const buffer = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buffer);
  return buffer[0]! / 0x100000000;
}

/** Draws from `random` and rejects values outside `[0, 1)`. */
function draw(random: () => number): number {
  const value = random();
  if (!(value >= 0 && value < 1)) {
    throw new RangeError(`random() must return a number in [0, 1), got ${value}`);
  }
  return value;
}

/** `length` random base-36 characters. */
function createEntropy(length: number, random: () => number): string {
  let entropy = "";
  while (entropy.length < length) {
    entropy += Math.floor(draw(random) * 36).toString(36);
  }
  return entropy;
}

/**
 * SHA3-512 of `input` as a base-36 string with the first character dropped.
 * The leading digit is dropped because it is biased towards small values.
 */
export function cuidHash(input: string): string {
  const digest = sha3_512(encoder.encode(input));
  let value = 0n;
  for (const byte of digest) value = (value << 8n) | BigInt(byte);
  return value.toString(36).slice(1);
}

function createFingerprint(random: () => number): string {
  const globals = Object.keys(globalThis).toString();
  const entropy = createEntropy(CUID_MAX_LENGTH, random);
  return cuidHash(globals.length > 0 ? globals + entropy : entropy).substring(0, CUID_MAX_LENGTH);
}

// ============================================================
// Validation
// ============================================================

/**
 * True when `value` looks like a CUID2: a lowercase letter followed by
 * lowercase letters and digits, with a length inside the given bounds.
 */
export function isCuid(value: unknown, options: CuidValidationOptions = {}): value is string {
  const { minLength = CUID_MIN_LENGTH, maxLength = CUID_MAX_LENGTH } = options;
  return (
    typeof value === "string" &&
    value.length >= minLength &&
    value.length <= maxLength &&
    CUID_PATTERN.test(value)
  );
}

// ============================================================
// Generator
// ============================================================

export class CuidGenerator {
  readonly length: number;

  private readonly random: () => number;
  private readonly now: () => number;
  // Counter and fingerprint are random; they are created on first use, not in the constructor, because some
  // runtimes (Cloudflare Workers) forbid random values in global scope and `cuidgen` is built at import time.
  private fingerprintValue: string | undefined;
  private counter: number | undefined;

  constructor(options: CuidGeneratorOptions = {}) {
    const length = options.length ?? CUID_DEFAULT_LENGTH;
    if (!Number.isInteger(length) || length < CUID_MIN_LENGTH || length > CUID_MAX_LENGTH) {
      throw new RangeError(
        `length must be an integer between ${CUID_MIN_LENGTH} and ${CUID_MAX_LENGTH}, got ${length}`,
      );
    }

    const random = options.random ?? cryptoRandom;
    const counter = options.counter;
    if (counter !== undefined && (!Number.isSafeInteger(counter) || counter < 0)) {
      throw new RangeError(`counter must be a non-negative safe integer, got ${counter}`);
    }

    this.length = length;
    this.random = random;
    this.now = options.now ?? Date.now;
    this.counter = counter;
    this.fingerprintValue = options.fingerprint;
  }

  /** Generates a CUID2. */
  generate(): string {
    const firstLetter = LETTERS[Math.floor(draw(this.random) * LETTERS.length)]!;

    const time = this.now().toString(36);
    this.counter ??= Math.floor(draw(this.random) * INITIAL_COUNT_MAX);
    this.fingerprintValue ??= createFingerprint(this.random);
    const count = (this.counter++).toString(36);

    // The salt is as long as the ID so the hash input carries enough entropy.
    const salt = createEntropy(this.length, this.random);

    return firstLetter + cuidHash(time + salt + count + this.fingerprintValue).substring(1, this.length);
  }

  /** True when `value` looks like a CUID2. */
  is(value: unknown, options?: CuidValidationOptions): value is string {
    return isCuid(value, options);
  }

  /** True when `value` looks like a CUID2. */
  static is(value: unknown, options?: CuidValidationOptions): value is string {
    return isCuid(value, options);
  }
}

/** Default CUID2 generator (24 characters). */
export const cuidgen = new CuidGenerator();

/** Generates a CUID2 with the default generator. */
export function generateCuid(): string {
  return cuidgen.generate();
}

/** Creates a new CUID2 generator. */
export function createCuidGenerator(options: CuidGeneratorOptions = {}): CuidGenerator {
  return new CuidGenerator(options);
}
