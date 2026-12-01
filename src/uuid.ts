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
} from "uuid";
import type {
  Version1Options,
  Version4Options,
  Version6Options,
  Version7Options,
} from "uuid";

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

export interface UuidGeneratorOptions {
  /** Version used by `generate()`. Default: 7 (time-ordered, index friendly). */
  version?: UuidGenerateVersion;
}

export class UuidGenerator {
  readonly version: UuidGenerateVersion;

  constructor(options: UuidGeneratorOptions = {}) {
    const selected = options.version ?? 7;
    if (selected !== 1 && selected !== 4 && selected !== 6 && selected !== 7) {
      throw new RangeError("version must be 1, 4, 6 or 7 for generate().");
    }
    this.version = selected;
  }

  /** Generate a UUID using the configured default version. */
  generate(): Uuid {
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
  v1(options?: Version1Options): Uuid {
    return v1(options) as Uuid;
  }

  /** Version 3: name based, MD5. Deterministic for the same name and namespace. */
  v3(name: string | Uint8Array, namespace: Uuid | Uint8Array): Uuid {
    return v3(name, namespace) as Uuid;
  }

  /** Version 4: random. */
  v4(options?: Version4Options): Uuid {
    return v4(options) as Uuid;
  }

  /** Version 5: name based, SHA-1. Deterministic for the same name and namespace. */
  v5(name: string | Uint8Array, namespace: Uuid | Uint8Array): Uuid {
    return v5(name, namespace) as Uuid;
  }

  /** Version 6: reordered timestamp, sortable v1. */
  v6(options?: Version6Options): Uuid {
    return v6(options) as Uuid;
  }

  /** Version 7: Unix-epoch timestamp plus random, sortable. */
  v7(options?: Version7Options): Uuid {
    return v7(options) as Uuid;
  }

  /** Convert a v1 UUID to the equivalent v6 UUID. */
  v1ToV6(uuid: Uuid): Uuid {
    return v1ToV6(uuid) as Uuid;
  }

  /** Convert a v6 UUID to the equivalent v1 UUID. */
  v6ToV1(uuid: Uuid): Uuid {
    return v6ToV1(uuid) as Uuid;
  }

  /** Check that a value is a valid UUID, optionally of a specific version. */
  is(value: unknown, uuidVersion?: UuidVersion): value is Uuid {
    if (!validate(value)) return false;
    return uuidVersion === undefined || version(value as string) === uuidVersion;
  }

  /** Read the version field of a UUID. Throws a TypeError if invalid. */
  versionOf(uuid: string): number {
    return version(uuid);
  }

  /** Convert a UUID string to its 16 bytes. Throws a TypeError if invalid. */
  toBytes(uuid: string): Uint8Array {
    return parse(uuid);
  }

  /** Convert 16 bytes to a UUID string. */
  fromBytes(bytes: Uint8Array): Uuid {
    return stringify(bytes) as Uuid;
  }
}

/** Default instance: `generate()` returns a v7 UUID. */
export const uuidgen = new UuidGenerator();
