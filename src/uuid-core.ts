// UUID primitives (RFC 9562): validate, parse, stringify, and versions 1, 3, 4, 5, 6 and 7.
//
// Edge compatible: uses only Web Crypto (`globalThis.crypto`).
//
// The byte layouts and the v1/v6/v7 state handling follow the `uuid` npm package
// (https://github.com/uuidjs/uuid, MIT License, Copyright (c) 2010-2020 Robert
// Kieffer and other contributors), which this module replaces so that idgen has
// no runtime dependencies. Output is verified against that package in the tests.

import { md5, sha1 } from "./hash.js";

// ============================================================
// Types
// ============================================================

export interface Version1Options {
  /** 6-byte node id. Default: random (multicast bit set). */
  node?: Uint8Array;
  /** 14-bit clock sequence. Default: random. */
  clockseq?: number;
  /** At least 16 random bytes. Takes precedence over `rng`. */
  random?: Uint8Array;
  /** Returns at least 16 random bytes. */
  rng?: () => Uint8Array;
  /** Unix time in milliseconds. Default: `Date.now()`. */
  msecs?: number;
  /** 100-nanosecond offset within `msecs`, 0..9999. Default: 0. */
  nsecs?: number;
}

export interface Version4Options {
  /** At least 16 random bytes. Takes precedence over `rng`. */
  random?: Uint8Array;
  /** Returns at least 16 random bytes. */
  rng?: () => Uint8Array;
}

export type Version6Options = Version1Options;

export interface Version7Options {
  /** At least 16 random bytes. Takes precedence over `rng`. */
  random?: Uint8Array;
  /** Returns at least 16 random bytes. */
  rng?: () => Uint8Array;
  /** Unix time in milliseconds. Default: `Date.now()`. */
  msecs?: number;
  /** 32-bit sequence number. Default: random. */
  seq?: number;
}

// ============================================================
// Constants, validation and conversion
// ============================================================

export const NIL = "00000000-0000-0000-0000-000000000000";
export const MAX = "ffffffff-ffff-ffff-ffff-ffffffffffff";

const UUID_PATTERN =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;

const BYTE_TO_HEX = Array.from({ length: 256 }, (_, i) => (i + 0x100).toString(16).slice(1));

/** True for a canonical UUID string: version 1-8 with RFC variant bits, NIL, or MAX. */
export function validate(uuid: unknown): uuid is string {
  return typeof uuid === "string" && UUID_PATTERN.test(uuid);
}

/** The version nibble of a UUID. Throws a TypeError if the UUID is invalid. */
export function version(uuid: string): number {
  if (!validate(uuid)) throw new TypeError("Invalid UUID");
  return parseInt(uuid.slice(14, 15), 16);
}

/** Formats 16 bytes as a UUID string without checking them. */
function unsafeStringify(bytes: ArrayLike<number>): string {
  const h = BYTE_TO_HEX;
  return (
    h[bytes[0]!]! + h[bytes[1]!]! + h[bytes[2]!]! + h[bytes[3]!]! + "-" +
    h[bytes[4]!]! + h[bytes[5]!]! + "-" +
    h[bytes[6]!]! + h[bytes[7]!]! + "-" +
    h[bytes[8]!]! + h[bytes[9]!]! + "-" +
    h[bytes[10]!]! + h[bytes[11]!]! + h[bytes[12]!]! + h[bytes[13]!]! + h[bytes[14]!]! + h[bytes[15]!]!
  );
}

/** Formats 16 bytes as a UUID string. Throws a TypeError if the result is not a valid UUID. */
export function stringify(bytes: ArrayLike<number>): string {
  if (bytes.length < 16) throw new TypeError("Stringified UUID is invalid");
  const uuid = unsafeStringify(bytes);
  if (!validate(uuid)) throw new TypeError("Stringified UUID is invalid");
  return uuid;
}

/** Parses a UUID string into 16 bytes. Throws a TypeError if the UUID is invalid. */
export function parse(uuid: string): Uint8Array {
  if (!validate(uuid)) throw new TypeError("Invalid UUID");
  const hex = uuid.replaceAll("-", "");
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

// ============================================================
// Random bytes
// ============================================================

function randomBytes(): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(16));
}

/** Picks the random bytes for a call: `random`, then `rng()`, then the CSPRNG. */
function pickRandom(options: { random?: Uint8Array; rng?: () => Uint8Array }): Uint8Array {
  const rnds = options.random ?? options.rng?.() ?? randomBytes();
  if (rnds.length < 16) throw new Error("Random bytes length must be >= 16");
  return rnds;
}

// ============================================================
// Version 4 (random)
// ============================================================

/** Version 4: 122 random bits. */
export function v4(options?: Version4Options): string {
  if (!options) return globalThis.crypto.randomUUID();

  // Copy so the caller's `random` array is not modified.
  const rnds = Uint8Array.from(pickRandom(options).subarray(0, 16));
  rnds[6] = (rnds[6]! & 0x0f) | 0x40;
  rnds[8] = (rnds[8]! & 0x3f) | 0x80;
  return unsafeStringify(rnds);
}

// ============================================================
// Versions 1 and 6 (Gregorian time)
// ============================================================

interface V1State {
  msecs: number;
  nsecs: number;
  clockseq?: number | undefined;
  node?: Uint8Array | undefined;
}

/** State shared by v1 and v6 so IDs created in the same millisecond stay unique. */
const v1State: V1State = { msecs: -Infinity, nsecs: 0 };

/** Advances the shared v1/v6 state for `now` (Unix ms) using fresh random bytes. */
function updateV1State(state: V1State, now: number, rnds: Uint8Array): V1State {
  if (now === state.msecs) {
    state.nsecs++;
    if (state.nsecs >= 10000) {
      // More than 10,000 IDs in one millisecond: pick a new node to stay unique.
      state.node = undefined;
      state.nsecs = 0;
    }
  } else if (now > state.msecs) {
    state.nsecs = 0;
  } else {
    // Clock moved backwards: a new node and clock sequence avoid duplicates.
    state.node = undefined;
  }

  if (!state.node) {
    state.node = rnds.slice(10, 16);
    state.node[0] = state.node[0]! | 0x01;
    state.clockseq = ((rnds[8]! << 8) | rnds[9]!) & 0x3fff;
  }

  state.msecs = now;
  return state;
}

/** Milliseconds between 1582-10-15 and the Unix epoch. */
const GREGORIAN_OFFSET_MS = 12219292800000;

/** Largest whole millisecond count (since 1582-10-15) whose 100ns ticks fit in 60 bits. */
const MAX_GREGORIAN_MS = Math.floor(2 ** 60 / 10000);

/** Smallest and largest Unix times (ms) a v1 or v6 UUID can represent. */
const V1_MIN_MSECS = -GREGORIAN_OFFSET_MS;
const V1_MAX_MSECS = MAX_GREGORIAN_MS - GREGORIAN_OFFSET_MS;

function v1Bytes(
  rnds: Uint8Array,
  msecsIn: number | undefined,
  nsecsIn: number | undefined,
  clockseqIn: number | undefined,
  nodeIn: Uint8Array | undefined,
): Uint8Array {
  if (rnds.length < 16) throw new Error("Random bytes length must be >= 16");

  const buf = new Uint8Array(16);
  const clockseq = clockseqIn ?? (((rnds[8]! << 8) | rnds[9]!) & 0x3fff);
  let node = nodeIn;
  if (node == null) {
    node = rnds.slice(10, 16);
    node[0] = node[0]! | 0x01;
  }

  const unixMsecs = msecsIn ?? Date.now();
  // The timestamp field has 60 bits; outside this range it would silently wrap around.
  if (!(unixMsecs >= V1_MIN_MSECS && unixMsecs < V1_MAX_MSECS + 1)) {
    throw new RangeError(`msecs must be between ${V1_MIN_MSECS} and ${V1_MAX_MSECS} for v1 and v6, got ${unixMsecs}`);
  }
  const msecs = unixMsecs + GREGORIAN_OFFSET_MS;
  const nsecs = nsecsIn ?? 0;

  // `msecs & 0xfffffff` keeps the arithmetic inside 2^53 (see the uuid package).
  const t = (msecs & 0xfffffff) * 10000 + nsecs;
  const tl = t >>> 0;
  buf[0] = (tl >>> 24) & 0xff;
  buf[1] = (tl >>> 16) & 0xff;
  buf[2] = (tl >>> 8) & 0xff;
  buf[3] = tl & 0xff;

  const tmh = ((((msecs / 0x10000000) | 0) * 625 + ((t / 0x100000000) | 0)) & 0xfffffff) >>> 0;
  buf[4] = (tmh >>> 8) & 0xff;
  buf[5] = tmh & 0xff;
  buf[6] = ((tmh >>> 24) & 0xf) | 0x10;
  buf[7] = (tmh >>> 16) & 0xff;

  buf[8] = (clockseq >>> 8) | 0x80;
  buf[9] = clockseq & 0xff;
  for (let n = 0; n < 6; n++) buf[10 + n] = node[n]!;
  return buf;
}

/** Bytes of a v1 UUID. `forV6` ignores the persisted node and clock sequence. */
function v1BytesFor(options: Version1Options | undefined, forV6: boolean): Uint8Array {
  if (options) {
    return v1Bytes(pickRandom(options), options.msecs, options.nsecs, options.clockseq, options.node);
  }
  const rnds = randomBytes();
  const state = updateV1State(v1State, Date.now(), rnds);
  return v1Bytes(rnds, state.msecs, state.nsecs, forV6 ? undefined : state.clockseq, forV6 ? undefined : state.node);
}

/** Version 1: Gregorian timestamp, clock sequence and node. */
export function v1(options?: Version1Options): string {
  return unsafeStringify(v1BytesFor(options, false));
}

/** Rearranges v1 bytes into v6 so the timestamp sorts lexicographically. */
function v1BytesToV6(b: Uint8Array): Uint8Array {
  return Uint8Array.of(
    ((b[6]! & 0x0f) << 4) | ((b[7]! >> 4) & 0x0f),
    ((b[7]! & 0x0f) << 4) | ((b[4]! & 0xf0) >> 4),
    ((b[4]! & 0x0f) << 4) | ((b[5]! & 0xf0) >> 4),
    ((b[5]! & 0x0f) << 4) | ((b[0]! & 0xf0) >> 4),
    ((b[0]! & 0x0f) << 4) | ((b[1]! & 0xf0) >> 4),
    ((b[1]! & 0x0f) << 4) | ((b[2]! & 0xf0) >> 4),
    0x60 | (b[2]! & 0x0f),
    b[3]!,
    b[8]!, b[9]!, b[10]!, b[11]!, b[12]!, b[13]!, b[14]!, b[15]!,
  );
}

/** Inverse of `v1BytesToV6`. */
function v6BytesToV1(b: Uint8Array): Uint8Array {
  return Uint8Array.of(
    ((b[3]! & 0x0f) << 4) | ((b[4]! >> 4) & 0x0f),
    ((b[4]! & 0x0f) << 4) | ((b[5]! & 0xf0) >> 4),
    ((b[5]! & 0x0f) << 4) | (b[6]! & 0x0f),
    b[7]!,
    ((b[1]! & 0x0f) << 4) | ((b[2]! & 0xf0) >> 4),
    ((b[2]! & 0x0f) << 4) | ((b[3]! & 0xf0) >> 4),
    0x10 | ((b[0]! & 0xf0) >> 4),
    ((b[0]! & 0x0f) << 4) | ((b[1]! & 0xf0) >> 4),
    b[8]!, b[9]!, b[10]!, b[11]!, b[12]!, b[13]!, b[14]!, b[15]!,
  );
}

/** Version 6: v1 with the timestamp reordered to sort lexicographically. */
export function v6(options?: Version6Options): string {
  // Without any option, v6 uses shared time state but a fresh random node and clock sequence.
  const hasOptions = options !== undefined && Object.keys(options).length > 0;
  return unsafeStringify(v1BytesToV6(v1BytesFor(hasOptions ? options : undefined, true)));
}

/** Converts a v1 UUID to the v6 UUID with the same timestamp, clock sequence and node. */
export function v1ToV6(uuid: string): string {
  return unsafeStringify(v1BytesToV6(parse(uuid)));
}

/** Converts a v6 UUID to the v1 UUID with the same timestamp, clock sequence and node. */
export function v6ToV1(uuid: string): string {
  return unsafeStringify(v6BytesToV1(parse(uuid)));
}

// ============================================================
// Version 7 (Unix time + random, sortable)
// ============================================================

interface V7State {
  msecs: number;
  seq: number;
}

const v7State: V7State = { msecs: -Infinity, seq: 0 };

function v7Sequence(rnds: Uint8Array): number {
  return ((rnds[6]! & 0x7f) << 24) | (rnds[7]! << 16) | (rnds[8]! << 8) | rnds[9]!;
}

/** Advances the shared v7 state so IDs stay strictly increasing, even within one millisecond. */
function updateV7State(state: V7State, now: number, rnds: Uint8Array): V7State {
  if (now > state.msecs) {
    state.seq = v7Sequence(rnds);
    state.msecs = now;
  } else {
    state.seq = (state.seq + 1) | 0;
    if (state.seq === 0) state.msecs++;
  }
  return state;
}

function v7Bytes(rnds: Uint8Array, msecsIn: number | undefined, seqIn: number | undefined): Uint8Array {
  if (rnds.length < 16) throw new Error("Random bytes length must be >= 16");

  const buf = new Uint8Array(16);
  const msecs = msecsIn ?? Date.now();
  // The timestamp field has 48 bits; outside this range it would silently wrap around.
  if (!(msecs >= 0 && msecs < 2 ** 48)) {
    throw new RangeError(`msecs must be between 0 and ${2 ** 48 - 1} for v7, got ${msecs}`);
  }
  const seq = seqIn ?? v7Sequence(rnds);

  buf[0] = (msecs / 0x10000000000) & 0xff;
  buf[1] = (msecs / 0x100000000) & 0xff;
  buf[2] = (msecs / 0x1000000) & 0xff;
  buf[3] = (msecs / 0x10000) & 0xff;
  buf[4] = (msecs / 0x100) & 0xff;
  buf[5] = msecs & 0xff;
  buf[6] = 0x70 | ((seq >>> 28) & 0x0f);
  buf[7] = (seq >>> 20) & 0xff;
  buf[8] = 0x80 | ((seq >>> 14) & 0x3f);
  buf[9] = (seq >>> 6) & 0xff;
  buf[10] = ((seq << 2) & 0xff) | (rnds[10]! & 0x03);
  buf[11] = rnds[11]!;
  buf[12] = rnds[12]!;
  buf[13] = rnds[13]!;
  buf[14] = rnds[14]!;
  buf[15] = rnds[15]!;
  return buf;
}

/** Version 7: 48-bit Unix millisecond timestamp followed by a sequence and random bits. */
export function v7(options?: Version7Options): string {
  if (options) {
    return unsafeStringify(v7Bytes(pickRandom(options), options.msecs, options.seq));
  }
  const rnds = randomBytes();
  const state = updateV7State(v7State, Date.now(), rnds);
  return unsafeStringify(v7Bytes(rnds, state.msecs, state.seq));
}

// ============================================================
// Versions 3 and 5 (name based)
// ============================================================

const encoder = new TextEncoder();

/** Matches an unpaired surrogate, which has no UTF-8 encoding. */
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

function nameBytes(name: string | Uint8Array): Uint8Array {
  if (typeof name !== "string") return name;
  // TextEncoder would silently turn a lone surrogate into U+FFFD and collide with
  // a name that really contains U+FFFD, so refuse it instead.
  if (LONE_SURROGATE.test(name)) throw new TypeError("name must be a well-formed string");
  return encoder.encode(name);
}

function nameBased(
  versionNumber: 3 | 5,
  hash: (data: Uint8Array) => Uint8Array,
  name: string | Uint8Array,
  namespace: string | ArrayLike<number>,
): string {
  const value = nameBytes(name);
  const ns = typeof namespace === "string" ? parse(namespace) : namespace;
  if (ns?.length !== 16) {
    throw new TypeError("Namespace must be array-like (16 iterable integer values, 0-255)");
  }

  const input = new Uint8Array(16 + value.length);
  input.set(ns);
  input.set(value, 16);

  const bytes = hash(input);
  bytes[6] = (bytes[6]! & 0x0f) | (versionNumber << 4);
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return unsafeStringify(bytes);
}

/** Version 3: MD5 of namespace + name. Deterministic. */
export function v3(name: string | Uint8Array, namespace: string | ArrayLike<number>): string {
  return nameBased(3, md5, name, namespace);
}

/** Version 5: SHA-1 of namespace + name. Deterministic. */
export function v5(name: string | Uint8Array, namespace: string | ArrayLike<number>): string {
  return nameBased(5, sha1, name, namespace);
}
