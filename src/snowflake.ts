// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

// Snowflake ID generation.
//
// Edge compatible: uses only Web Crypto (`globalThis.crypto`) and BigInt.
//
// A Snowflake is a 64-bit, roughly time-ordered integer (Twitter / Discord style):
//
//   | 1 bit unused | 41 bits timestamp | 10 bits node id | 12 bits sequence |
//
// - timestamp: milliseconds since a custom epoch (good for ~69 years)
// - node id:   0..1023, must be unique per concurrently running generator
// - sequence:  0..4095, counts IDs created within the same millisecond
//
// IDs are returned as decimal strings by default because a 64-bit value does
// not fit in a JavaScript `number` (JSON.parse would silently corrupt it).

// ============================================================
// Constants
// ============================================================

/** Twitter's Snowflake epoch (2010-11-04T01:42:54.657Z) in Unix milliseconds. */
export const SNOWFLAKE_DEFAULT_EPOCH = 1288834974657;

/** Number of bits used by the timestamp. */
export const SNOWFLAKE_TIMESTAMP_BITS = 41;

/** Number of bits used by the node id. */
export const SNOWFLAKE_NODE_BITS = 10;

/** Number of bits used by the per-millisecond sequence. */
export const SNOWFLAKE_SEQUENCE_BITS = 12;

/** Highest valid node id (1023). */
export const SNOWFLAKE_MAX_NODE_ID = (1 << SNOWFLAKE_NODE_BITS) - 1;

/** Highest sequence value within one millisecond (4095). */
export const SNOWFLAKE_MAX_SEQUENCE = (1 << SNOWFLAKE_SEQUENCE_BITS) - 1;

/** Largest millisecond offset from the epoch that fits in 41 bits. */
export const SNOWFLAKE_MAX_TIMESTAMP_OFFSET = 2 ** SNOWFLAKE_TIMESTAMP_BITS - 1;

/** Default tolerated backwards clock movement, in milliseconds. */
export const SNOWFLAKE_DEFAULT_MAX_CLOCK_DRIFT = 5;

const NODE_SHIFT = BigInt(SNOWFLAKE_SEQUENCE_BITS);
const TIMESTAMP_SHIFT = BigInt(SNOWFLAKE_SEQUENCE_BITS + SNOWFLAKE_NODE_BITS);
const NODE_MASK = BigInt(SNOWFLAKE_MAX_NODE_ID);
const SEQUENCE_MASK = BigInt(SNOWFLAKE_MAX_SEQUENCE);

/** Largest valid Snowflake: the sign bit is never set (2^63 - 1). */
const MAX_ID = (1n << 63n) - 1n;

const DECIMAL = /^(0|[1-9][0-9]*)$/;

// ============================================================
// Types
// ============================================================

export interface SnowflakeGeneratorOptions {
  /**
   * Unique id of this generator, 0..1023. Two generators that run at the same
   * time must not share a node id. Default: random.
   */
  nodeId?: number;
  /** Custom epoch in Unix milliseconds. Default: Twitter's epoch. */
  epoch?: number;
  /** Clock returning Unix milliseconds. Default: `Date.now`. */
  now?: () => number;
  /**
   * Largest backwards clock movement (ms) that is absorbed by waiting.
   * Larger movements throw instead of risking duplicate IDs. Default: 5.
   */
  maxClockDrift?: number;
}

export interface Snowflake {
  /** The ID as a decimal string. */
  id: string;
  /** Creation time in Unix milliseconds. */
  timestamp: number;
  /** Creation time as a Date. */
  date: Date;
  /** The node id that created the ID. */
  nodeId: number;
  /** The sequence number within its millisecond. */
  sequence: number;
}

// ============================================================
// Validation
// ============================================================

/** True for a decimal string that is a valid 63-bit Snowflake. */
export function isSnowflake(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0 || value.length > 19) return false;
  if (!DECIMAL.test(value)) return false;
  return BigInt(value) <= MAX_ID;
}

function assertInteger(name: string, value: number, min: number, max: number): void {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer between ${min} and ${max}, got ${value}`);
  }
}

function randomNodeId(): number {
  const bytes = new Uint16Array(1);
  // 1024 divides 65536 evenly, so the modulo is unbiased.
  globalThis.crypto.getRandomValues(bytes);
  return bytes[0]! % (SNOWFLAKE_MAX_NODE_ID + 1);
}

// ============================================================
// Generator
// ============================================================

export class SnowflakeGenerator {
  readonly epoch: number;
  readonly maxClockDrift: number;

  private readonly now: () => number;
  // A random node id is drawn on first use, not in the constructor: some runtimes (Cloudflare Workers)
  // forbid random values in global scope, and the default generator below is built at import time.
  private resolvedNodeId: number | undefined;
  private lastTimestamp = -1;
  private sequence = 0;

  constructor(options: SnowflakeGeneratorOptions = {}) {
    const nodeId = options.nodeId;
    const epoch = options.epoch ?? SNOWFLAKE_DEFAULT_EPOCH;
    const maxClockDrift = options.maxClockDrift ?? SNOWFLAKE_DEFAULT_MAX_CLOCK_DRIFT;

    if (nodeId !== undefined) assertInteger("nodeId", nodeId, 0, SNOWFLAKE_MAX_NODE_ID);
    assertInteger("epoch", epoch, 0, Number.MAX_SAFE_INTEGER);
    assertInteger("maxClockDrift", maxClockDrift, 0, Number.MAX_SAFE_INTEGER);

    this.resolvedNodeId = nodeId;
    this.epoch = epoch;
    this.maxClockDrift = maxClockDrift;
    this.now = options.now ?? Date.now;
  }

  /** This generator's node id (0..1023). Random unless set in the options; drawn on first access. */
  get nodeId(): number {
    return (this.resolvedNodeId ??= randomNodeId());
  }

  /** Generates a Snowflake as a decimal string. */
  generate(): string {
    return this.generateBigInt().toString();
  }

  /** Generates a Snowflake as a bigint. */
  generateBigInt(): bigint {
    let timestamp = this.now();

    if (timestamp < this.lastTimestamp) {
      const drift = this.lastTimestamp - timestamp;
      if (drift > this.maxClockDrift) {
        throw new Error(`Clock moved backwards by ${drift}ms; refusing to generate IDs`);
      }
      // Small drift: keep issuing IDs from the last timestamp we used.
      timestamp = this.lastTimestamp;
    }

    if (timestamp === this.lastTimestamp) {
      this.sequence = (this.sequence + 1) & SNOWFLAKE_MAX_SEQUENCE;
      if (this.sequence === 0) {
        // Sequence exhausted for this millisecond: wait for the next one.
        timestamp = this.waitUntilAfter(this.lastTimestamp);
      }
    } else {
      this.sequence = 0;
    }

    const offset = timestamp - this.epoch;
    if (offset < 0) {
      throw new RangeError(`Clock (${timestamp}) is before the epoch (${this.epoch})`);
    }
    if (offset > SNOWFLAKE_MAX_TIMESTAMP_OFFSET) {
      throw new RangeError("Timestamp exceeds the 41-bit range for this epoch");
    }

    this.lastTimestamp = timestamp;

    return (
      (BigInt(offset) << TIMESTAMP_SHIFT) |
      (BigInt(this.nodeId) << NODE_SHIFT) |
      BigInt(this.sequence)
    );
  }

  /** Splits a Snowflake into its parts, using this generator's epoch. */
  decode(id: string | bigint): Snowflake {
    const value = this.parse(id);
    const offset = Number(value >> TIMESTAMP_SHIFT);
    const timestamp = offset + this.epoch;

    return {
      id: value.toString(),
      timestamp,
      date: new Date(timestamp),
      nodeId: Number((value >> NODE_SHIFT) & NODE_MASK),
      sequence: Number(value & SEQUENCE_MASK),
    };
  }

  /** Extracts the creation time (Unix milliseconds) from a Snowflake. */
  time(id: string | bigint): number {
    return this.decode(id).timestamp;
  }

  /** True for a valid Snowflake string. */
  is(value: unknown): value is string {
    return isSnowflake(value);
  }

  /** True for a valid Snowflake string. */
  static is(value: unknown): value is string {
    return isSnowflake(value);
  }

  private parse(id: string | bigint): bigint {
    if (typeof id === "bigint") {
      if (id < 0n || id > MAX_ID) throw new TypeError(`Invalid Snowflake: ${id}`);
      return id;
    }
    if (!isSnowflake(id)) throw new TypeError(`Invalid Snowflake: ${String(id)}`);
    return BigInt(id);
  }

  private waitUntilAfter(timestamp: number): number {
    let current = this.now();
    while (current <= timestamp) current = this.now();
    return current;
  }
}

/** Default Snowflake generator (random node id). Set `nodeId` yourself in production. */
export const snowflakegen = new SnowflakeGenerator();

/** Generates a Snowflake string with the default generator. */
export function generateSnowflake(): string {
  return snowflakegen.generate();
}

/** Creates a new Snowflake generator. */
export function createSnowflakeGenerator(options: SnowflakeGeneratorOptions = {}): SnowflakeGenerator {
  return new SnowflakeGenerator(options);
}
