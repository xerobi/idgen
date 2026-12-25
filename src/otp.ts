// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

// One-time passcodes (OTP): generation, hashed storage, and verification.
//
// Edge compatible: uses only Web Crypto (`globalThis.crypto`), `TextEncoder`
// and `Map`. No Node built-ins, no `Buffer`, no timers.
// Works in Cloudflare Workers, Vercel Edge, Deno, Bun, browsers and Node 18+.

// ============================================================
// Types
// ============================================================

export type OTPAlgorithm = "numeric" | "alphabetic" | "alphanumeric" | "hex";

export interface OTPOptions {
  /** Length of the code (default: generator `defaultLength`, 6). */
  length?: number;
  /** Preset character set (default: generator `defaultAlgorithm`, "numeric"). */
  algorithm?: OTPAlgorithm;
  /** Time-to-live in milliseconds (default: generator `defaultTTL`, 5 minutes). */
  ttl?: number;
  /** Custom character set. Overrides `algorithm`. */
  charset?: string;
  /** Maximum failed verifications (default: generator `defaultMaxAttempts`, 5). */
  maxAttempts?: number;
  /** Arbitrary data stored next to the hash (purpose, channel, ...). Never put secrets here. */
  metadata?: Record<string, unknown>;
}

export interface OTPRecord {
  /** HMAC-SHA256 of the code, hex encoded. The plaintext is never stored. */
  hash: string;
  expiresAt: number;
  createdAt: number;
  /** Number of failed verification attempts so far. */
  attempts: number;
  maxAttempts: number;
  metadata?: Record<string, unknown>;
}

export interface VerifyResult {
  valid: boolean;
  reason?: "not_found" | "expired" | "too_many_attempts" | "mismatch";
  record?: OTPRecord;
}

export interface StorageAdapter {
  set(key: string, record: OTPRecord, ttlMs: number): Promise<void>;
  get(key: string): Promise<OTPRecord | null>;
  delete(key: string): Promise<void>;
}

export interface OTPGeneratorConfig {
  /** Storage backend (default: in-memory, per isolate/process). */
  storage?: StorageAdapter;
  /** Secret used as the HMAC key. At least 16 characters. Keep it in a secret binding. */
  salt: string;
  /** Default TTL in ms (default: 5 minutes). */
  defaultTTL?: number;
  /** Default maximum failed attempts (default: 5). */
  defaultMaxAttempts?: number;
  /** Default code length (default: 6). */
  defaultLength?: number;
  /** Default preset (default: "numeric"). */
  defaultAlgorithm?: OTPAlgorithm;
}

// ============================================================
// Constants
// ============================================================

export const OTP_DEFAULTS = Object.freeze({
  length: 6,
  algorithm: "numeric" as OTPAlgorithm,
  ttl: 5 * 60 * 1000,
  maxAttempts: 5,
});

/** Upper bound for code length. */
export const OTP_MAX_LENGTH = 128;

export const OTP_CHARSETS: Readonly<Record<OTPAlgorithm, string>> =
  Object.freeze({
    numeric: "0123456789",
    alphabetic: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
    alphanumeric:
      "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
    hex: "0123456789abcdef",
  });

const MAX_CHARSET_SIZE = 0x10000;
const MIN_SALT_LENGTH = 16;

// ============================================================
// Validation
// ============================================================

function assertLength(length: unknown): asserts length is number {
  if (
    typeof length !== "number" ||
    !Number.isSafeInteger(length) ||
    length <= 0
  ) {
    throw new Error("Length must be a positive integer");
  }
  if (length > OTP_MAX_LENGTH) {
    throw new Error(`Length must be at most ${OTP_MAX_LENGTH}`);
  }
}

function assertTTL(ttl: unknown): asserts ttl is number {
  if (typeof ttl !== "number" || !Number.isFinite(ttl) || ttl <= 0) {
    throw new Error("TTL must be a positive number of milliseconds");
  }
}

function assertMaxAttempts(value: unknown): asserts value is number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value <= 0
  ) {
    throw new Error("maxAttempts must be a positive integer");
  }
}

function assertAlgorithm(algorithm: unknown): asserts algorithm is OTPAlgorithm {
  if (
    typeof algorithm !== "string" ||
    !Object.hasOwn(OTP_CHARSETS, algorithm)
  ) {
    throw new Error(`Unknown algorithm: ${String(algorithm)}`);
  }
}

/** Splits a charset into characters (by code point) and validates it. */
function parseCharset(charset: string): string[] {
  if (typeof charset !== "string" || charset.length === 0) {
    throw new Error("Charset cannot be empty");
  }

  const chars = Array.from(charset);

  if (chars.length > MAX_CHARSET_SIZE) {
    throw new Error("Charset too large");
  }
  if (chars.length < 2) {
    throw new Error("Charset must contain at least 2 characters");
  }
  // Duplicates would skew the distribution.
  if (new Set(chars).size !== chars.length) {
    throw new Error("Charset must not contain duplicate characters");
  }

  return chars;
}

// ============================================================
// CSPRNG: rejection sampling, so there is no modulo bias
// ============================================================

function secureRandomString(length: number, chars: readonly string[]): string {
  const size = chars.length;
  // Largest multiple of `size` that fits in 16 bits. Values at or above it
  // are discarded so every character is equally likely.
  const limit = Math.floor(0x10000 / size) * size;
  // Capped well below the 65536-byte getRandomValues limit.
  const buf = new Uint16Array(Math.min(Math.max(length * 2, 16), 4096));

  let out = "";
  let produced = 0;

  while (produced < length) {
    globalThis.crypto.getRandomValues(buf);

    for (let i = 0; i < buf.length && produced < length; i++) {
      const value = buf[i]!;
      if (value >= limit) continue;
      out += chars[value % size]!;
      produced++;
    }
  }

  return out;
}

// ============================================================
// HMAC-SHA256 and constant-time comparison
// ============================================================

const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

/** Compares two strings without returning early on the first difference. */
function safeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// ============================================================
// In-memory storage (no timers, safe on the edge)
// ============================================================

/**
 * Per-isolate / per-process storage. Fine for tests and single-instance
 * servers. On serverless and edge runtimes each isolate has its own memory,
 * so use a shared store (KV, D1, Durable Objects, Redis) in production.
 */
export class MemoryStorage implements StorageAdapter {
  private store = new Map<string, { record: OTPRecord; expires: number }>();

  async set(key: string, record: OTPRecord, ttlMs: number): Promise<void> {
    this.store.set(key, { record: { ...record }, expires: Date.now() + ttlMs });
  }

  async get(key: string): Promise<OTPRecord | null> {
    const entry = this.store.get(key);
    if (!entry) return null;

    if (Date.now() > entry.expires) {
      this.store.delete(key);
      return null;
    }

    return { ...entry.record };
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

// ============================================================
// OTP generator
// ============================================================

export class OTPGenerator {
  private readonly storage: StorageAdapter;
  private readonly salt: string;
  private readonly defaultTTL: number;
  private readonly defaultMaxAttempts: number;
  private readonly defaultLength: number;
  private readonly defaultAlgorithm: OTPAlgorithm;
  private keyPromise: Promise<CryptoKey> | null = null;

  constructor(config: OTPGeneratorConfig) {
    if (
      typeof config?.salt !== "string" ||
      config.salt.length < MIN_SALT_LENGTH
    ) {
      throw new Error(
        `salt is required and must be at least ${MIN_SALT_LENGTH} characters`,
      );
    }

    const ttl = config.defaultTTL ?? OTP_DEFAULTS.ttl;
    const maxAttempts = config.defaultMaxAttempts ?? OTP_DEFAULTS.maxAttempts;
    const length = config.defaultLength ?? OTP_DEFAULTS.length;
    const algorithm = config.defaultAlgorithm ?? OTP_DEFAULTS.algorithm;

    assertTTL(ttl);
    assertMaxAttempts(maxAttempts);
    assertLength(length);
    assertAlgorithm(algorithm);

    this.storage = config.storage ?? new MemoryStorage();
    this.salt = config.salt;
    this.defaultTTL = ttl;
    this.defaultMaxAttempts = maxAttempts;
    this.defaultLength = length;
    this.defaultAlgorithm = algorithm;
  }

  /**
   * Generates a code, stores its hash under `identifier` (replacing any
   * previous code) and returns the plaintext. This is the only time the
   * plaintext is available.
   */
  async generate(
    identifier: string,
    options: OTPOptions = {},
  ): Promise<{ code: string; expiresAt: number }> {
    const length = options.length ?? this.defaultLength;
    const ttl = options.ttl ?? this.defaultTTL;
    const maxAttempts = options.maxAttempts ?? this.defaultMaxAttempts;

    assertLength(length);
    assertTTL(ttl);
    assertMaxAttempts(maxAttempts);

    let charset: string;
    if (options.charset !== undefined) {
      charset = options.charset;
    } else {
      const algorithm = options.algorithm ?? this.defaultAlgorithm;
      assertAlgorithm(algorithm);
      charset = OTP_CHARSETS[algorithm];
    }

    const chars = parseCharset(charset);
    const code = secureRandomString(length, chars);
    const hash = await this.hash(code);

    const now = Date.now();
    const expiresAt = now + ttl;

    const record: OTPRecord = {
      hash,
      createdAt: now,
      expiresAt,
      attempts: 0,
      maxAttempts,
    };
    if (options.metadata !== undefined) record.metadata = options.metadata;

    await this.storage.set(identifier, record, ttl);

    return { code, expiresAt };
  }

  /**
   * Verifies a candidate code. A correct code is consumed (single use).
   * A wrong code counts as an attempt; the code is deleted once
   * `maxAttempts` wrong codes have been submitted.
   */
  async verify(identifier: string, candidate: string): Promise<VerifyResult> {
    const record = await this.storage.get(identifier);

    if (!record) return { valid: false, reason: "not_found" };

    if (Date.now() > record.expiresAt) {
      await this.storage.delete(identifier);
      return { valid: false, reason: "expired" };
    }

    if (record.attempts >= record.maxAttempts) {
      await this.storage.delete(identifier);
      return { valid: false, reason: "too_many_attempts" };
    }

    const candidateHash = await this.hash(
      typeof candidate === "string" ? candidate : "",
    );

    if (typeof candidate !== "string" || !safeCompare(candidateHash, record.hash)) {
      record.attempts += 1;

      if (record.attempts >= record.maxAttempts) {
        await this.storage.delete(identifier);
        return { valid: false, reason: "too_many_attempts", record };
      }

      await this.storage.set(
        identifier,
        record,
        Math.max(1, record.expiresAt - Date.now()),
      );
      return { valid: false, reason: "mismatch", record };
    }

    await this.storage.delete(identifier);
    return { valid: true, record };
  }

  /** Invalidates the active code for `identifier`, if any. */
  async revoke(identifier: string): Promise<void> {
    await this.storage.delete(identifier);
  }

  /** True when an unexpired code exists for `identifier`. */
  async has(identifier: string): Promise<boolean> {
    const record = await this.storage.get(identifier);
    return record !== null && Date.now() <= record.expiresAt;
  }

  private getKey(): Promise<CryptoKey> {
    let promise = this.keyPromise;

    if (!promise) {
      promise = globalThis.crypto.subtle.importKey(
        "raw",
        encoder.encode(this.salt),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      this.keyPromise = promise;
      // Do not cache a failed import.
      promise.catch(() => {
        if (this.keyPromise === promise) this.keyPromise = null;
      });
    }

    return promise;
  }

  private async hash(code: string): Promise<string> {
    const key = await this.getKey();
    const sig = await globalThis.crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(code),
    );
    return toHex(new Uint8Array(sig));
  }
}

export function createOTPGenerator(config: OTPGeneratorConfig): OTPGenerator {
  return new OTPGenerator(config);
}
