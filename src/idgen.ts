// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { customAlphabet } from "./random.js";

/** Lowercase + digits, excluding ambiguous characters (0, 1, l, o). */
export const DEFAULT_ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";

/** Default length of the random part of every ID. */
export const DEFAULT_LENGTH = 32;

/** Default separator between prefix and random part. */
export const DEFAULT_SEPARATOR = "_";

/**
 * Default prefix for each kind of ID.
 * Prefixes are short, lowercase and unique so an ID is recognizable on sight.
 */
export const DEFAULT_PREFIXES = {
  // Identity and tenancy
  user: "usr",
  organization: "org",
  team: "team",
  member: "mem",
  workspace: "ws",
  project: "prj",
  invite: "ivt",

  // Auth
  session: "ses",
  apiKey: "key",
  token: "tok",
  device: "dev",

  // Content and storage
  file: "f",
  folder: "fld",
  variant: "var",
  uploadSession: "up",
  document: "doc",
  attachment: "att",
  comment: "cmt",
  tag: "tag",
  link: "lnk",

  // Domains and records
  domain: "dom",
  record: "rec",

  // Operations and messaging
  request: "req",
  event: "evt",
  job: "job",
  task: "tsk",
  webhook: "whk",
  notification: "ntf",
  auditLog: "aud",

  // Billing
  customer: "cus",
  subscription: "sub",
  plan: "pln",
  order: "ord",
  invoice: "inv",
  payment: "pay",
} as const;

export type Prefixes = Readonly<Record<string, string>>;

/** An ID of the given kind, e.g. `f_...` for kind "file". */
export type Id<P extends Prefixes, K extends keyof P> = `${P[K] & string}${string}`;

export interface IdGeneratorOptions<P extends Prefixes = typeof DEFAULT_PREFIXES> {
  /** Characters used for the random part. Must be unique, 2 to 255 characters. */
  alphabet?: string;
  /** Length of the random part. */
  length?: number;
  /** Separator between prefix and random part. Use "" for none. */
  separator?: string;
  /** Map of kind to prefix. Replaces the defaults entirely. */
  prefixes?: P;
}

export class IdGenerator<P extends Prefixes = typeof DEFAULT_PREFIXES> {
  readonly alphabet: string;
  readonly length: number;
  readonly separator: string;
  readonly prefixes: P;

  readonly #random: () => string;
  readonly #alphabetSet: ReadonlySet<string>;

  constructor(options: IdGeneratorOptions<P> = {}) {
    const alphabet = options.alphabet ?? DEFAULT_ALPHABET;
    const length = options.length ?? DEFAULT_LENGTH;
    const separator = options.separator ?? DEFAULT_SEPARATOR;
    const prefixes = (options.prefixes ?? DEFAULT_PREFIXES) as P;

    const chars = [...alphabet];
    if (chars.length < 2 || chars.length > 255) {
      throw new RangeError("alphabet must contain between 2 and 255 characters.");
    }
    if (new Set(chars).size !== chars.length) {
      throw new RangeError("alphabet must not contain duplicate characters.");
    }
    if (!Number.isInteger(length) || length < 1) {
      throw new RangeError("length must be a positive integer.");
    }
    const seenPrefixes = new Map<string, string>();
    for (const [kind, prefix] of Object.entries(prefixes)) {
      if (prefix.length === 0) {
        throw new RangeError(`prefix for "${kind}" must not be empty.`);
      }
      const existing = seenPrefixes.get(prefix);
      if (existing !== undefined) {
        throw new RangeError(`prefix "${prefix}" is used by both "${existing}" and "${kind}".`);
      }
      seenPrefixes.set(prefix, kind);
    }

    this.alphabet = alphabet;
    this.length = length;
    this.separator = separator;
    this.prefixes = prefixes;
    this.#random = customAlphabet(chars, length);
    this.#alphabetSet = new Set(chars);
  }

  /** Generate a raw ID with no prefix. */
  generate(): string;
  /** Generate an ID of the given kind, with its prefix. */
  generate<K extends keyof P & string>(kind: K): Id<P, K>;
  generate(kind?: keyof P & string): string {
    if (kind === undefined) return this.#random();
    return `${this.#head(kind)}${this.#random()}`;
  }

  /** Check that a value is a well-formed raw ID (no prefix). */
  is(value: unknown): value is string;
  /** Check that a value is a well-formed ID of the given kind. */
  is<K extends keyof P & string>(kind: K, value: unknown): value is Id<P, K>;
  is(...args: [value: unknown] | [kind: keyof P & string, value: unknown]): boolean {
    if (args.length === 1) return this.#isRandomPart(args[0]);
    const [kind, value] = args;
    if (typeof value !== "string") return false;
    const head = this.#head(kind);
    return value.startsWith(head) && this.#isRandomPart(value.slice(head.length));
  }

  #isRandomPart(value: unknown): boolean {
    if (typeof value !== "string") return false;
    // Count code points, not UTF-16 units, so alphabets outside the BMP work.
    let count = 0;
    for (const ch of value) {
      if (++count > this.length || !this.#alphabetSet.has(ch)) return false;
    }
    return count === this.length;
  }

  #head(kind: keyof P & string): string {
    const prefix = this.prefixes[kind];
    if (prefix === undefined) {
      throw new RangeError(`Unknown id kind "${kind}".`);
    }
    return `${prefix}${this.separator}`;
  }
}

/** Default instance: alphabet, length and prefixes as in DEFAULT_*. */
export const idgen = new IdGenerator();
