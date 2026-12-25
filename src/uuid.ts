// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import {
  MAX,
  NIL,
  parse,
  stringify,
  v1,
  v1ToV6,
  v3,
  v4,
  v5,
  v6,
  v6ToV1,
  v7,
  validate,
  version,
} from "./uuid-core.js";
import type { Version1Options, Version4Options, Version6Options, Version7Options } from "./uuid-core.js";

export type { Version1Options, Version4Options, Version6Options, Version7Options };

/** A UUID in canonical 8-4-4-4-12 string form. */
export type Uuid = `${string}-${string}-${string}-${string}-${string}`;

/** UUID versions this library can generate. */
export type UuidVersion = 1 | 3 | 4 | 5 | 6 | 7;

/** Versions that need no input and can be used by `generate()`. */
export type UuidGenerateVersion = 1 | 4 | 6 | 7;

export const UUID_NIL = NIL as Uuid;
export const UUID_MAX = MAX as Uuid;

/** Standard namespaces for name-based UUIDs (RFC 9562, v3 and v5). */
export const UUID_NAMESPACES = {
  DNS: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
  URL: "6ba7b811-9dad-11d1-80b4-00c04fd430c8",
  OID: "6ba7b812-9dad-11d1-80b4-00c04fd430c8",
  X500: "6ba7b814-9dad-11d1-80b4-00c04fd430c8",
} as const satisfies Record<string, Uuid>;

/** A UUID as returned by a generator: canonical, or 32 hex characters without hyphens. */
export type UuidOutput<H extends boolean> = H extends false ? string : Uuid;

export interface UuidGeneratorOptions<H extends boolean = boolean> {
  /** Version used by `generate()`. Default: 7 (time-ordered, index friendly). */
  version?: UuidGenerateVersion;
  /** Whether returned UUIDs contain hyphens. Default: true. */
  hyphens?: H;
}

const addHyphens = (hex: string): string =>
  hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

export class UuidGenerator<H extends boolean = true> {
  readonly version: UuidGenerateVersion;
  readonly hyphens: boolean;

  constructor(options: UuidGeneratorOptions<H> = {}) {
    const selected = options.version ?? 7;
    if (selected !== 1 && selected !== 4 && selected !== 6 && selected !== 7) {
      throw new RangeError("version must be 1, 4, 6 or 7 for generate().");
    }
    this.version = selected;
    this.hyphens = options.hyphens ?? true;
  }

  /** Generate a UUID using the configured default version. */
  generate(): UuidOutput<H> {
    switch (this.version) {
      case 1:
        return this.v1();
      case 4:
        return this.v4();
      case 6:
        return this.v6();
      case 7:
        return this.v7();
    }
  }

  /** Version 1: timestamp and node based. */
  v1(options?: Version1Options): UuidOutput<H> {
    return this.#format(v1(options));
  }

  /** Version 3: name based, MD5. Deterministic for the same name and namespace. */
  v3(name: string | Uint8Array, namespace: Uuid | UuidOutput<H> | Uint8Array): UuidOutput<H> {
    const ns = typeof namespace === "string" ? this.#canonical(namespace) : namespace;
    return this.#format(v3(name, ns));
  }

  /** Version 4: random. */
  v4(options?: Version4Options): UuidOutput<H> {
    return this.#format(v4(options));
  }

  /** Version 5: name based, SHA-1. Deterministic for the same name and namespace. */
  v5(name: string | Uint8Array, namespace: Uuid | UuidOutput<H> | Uint8Array): UuidOutput<H> {
    const ns = typeof namespace === "string" ? this.#canonical(namespace) : namespace;
    return this.#format(v5(name, ns));
  }

  /** Version 6: reordered timestamp, sortable v1. */
  v6(options?: Version6Options): UuidOutput<H> {
    return this.#format(v6(options));
  }

  /** Version 7: Unix-epoch timestamp plus random, sortable. */
  v7(options?: Version7Options): UuidOutput<H> {
    return this.#format(v7(options));
  }

  /** Convert a v1 UUID to the equivalent v6 UUID. */
  v1ToV6(uuid: UuidOutput<H>): UuidOutput<H> {
    return this.#format(v1ToV6(this.#canonical(uuid)));
  }

  /** Convert a v6 UUID to the equivalent v1 UUID. */
  v6ToV1(uuid: UuidOutput<H>): UuidOutput<H> {
    return this.#format(v6ToV1(this.#canonical(uuid)));
  }

  /** Check that a value is a valid UUID, optionally of a specific version. */
  is(value: unknown, uuidVersion?: UuidVersion): value is UuidOutput<H> {
    let candidate = value;
    if (!this.hyphens) {
      if (typeof value !== "string" || value.length !== 32) return false;
      candidate = this.#canonical(value);
    }
    if (!validate(candidate)) return false;
    return uuidVersion === undefined || version(candidate as string) === uuidVersion;
  }

  /** Read the version field of a UUID. Throws a TypeError if invalid. */
  versionOf(uuid: string): number {
    return version(this.#canonical(uuid));
  }

  /** Remove the hyphens, giving 32 hex characters. Throws a TypeError if invalid. */
  strip(uuid: string): string {
    const canonical = this.#canonical(uuid);
    if (!validate(canonical)) throw new TypeError("Invalid UUID");
    return canonical.replaceAll("-", "");
  }

  /** Restore the hyphens to 32 hex characters. Throws a TypeError if invalid. */
  hyphenate(hex: string): Uuid {
    const uuid = addHyphens(hex);
    if (hex.length !== 32 || !validate(uuid)) throw new TypeError("Invalid UUID hex");
    return uuid as Uuid;
  }

  /** Convert a UUID string to its 16 bytes. Throws a TypeError if invalid. */
  toBytes(uuid: string): Uint8Array {
    return parse(this.#canonical(uuid));
  }

  /** Convert 16 bytes to a UUID string. */
  fromBytes(bytes: Uint8Array): UuidOutput<H> {
    return this.#format(stringify(bytes));
  }

  /** Apply the configured output format to a canonical UUID. */
  #format(uuid: string): UuidOutput<H> {
    return (this.hyphens ? uuid : uuid.replaceAll("-", "")) as UuidOutput<H>;
  }

  /** Without hyphens, input may be in either form; the `uuid` package needs hyphens. */
  #canonical(uuid: string): string {
    return !this.hyphens && uuid.length === 32 ? addHyphens(uuid) : uuid;
  }
}

/** Default instance: `generate()` returns a v7 UUID. */
export const uuidgen = new UuidGenerator();
