// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from "bun:test";
import {
  DEFAULT_ALPHABET,
  DEFAULT_LENGTH,
  DEFAULT_PREFIXES,
  IdGenerator,
  idgen,
} from "../src/index.js";

const randomPart = (length: number, alphabet = DEFAULT_ALPHABET) =>
  new RegExp(`^[${alphabet}]{${length}}$`);

describe("default alphabet", () => {
  test("excludes ambiguous characters", () => {
    for (const ch of ["0", "1", "l", "o"]) {
      expect(DEFAULT_ALPHABET.includes(ch)).toBe(false);
    }
  });
});

describe("defaults", () => {
  const cases = [
    ["file", "f_"],
    ["folder", "fld_"],
    ["variant", "var_"],
    ["uploadSession", "up_"],
  ] as const;

  for (const [kind, head] of cases) {
    test(`${kind} id has correct shape`, () => {
      const id = idgen.generate(kind);
      expect(id.startsWith(head)).toBe(true);
      expect(id.slice(head.length)).toMatch(randomPart(DEFAULT_LENGTH));
    });

    test(`${kind} ids are unique`, () => {
      const seen = new Set<string>();
      for (let i = 0; i < 10_000; i++) seen.add(idgen.generate(kind));
      expect(seen.size).toBe(10_000);
    });
  }
});

describe("DEFAULT_PREFIXES", () => {
  test("prefixes are unique, lowercase, and non-empty", () => {
    const values = Object.values(DEFAULT_PREFIXES);
    expect(new Set(values).size).toBe(values.length);
    for (const prefix of values) {
      expect(prefix).toMatch(/^[a-z][a-z0-9]*$/);
    }
  });

  test("every default kind generates and validates", () => {
    for (const kind of Object.keys(DEFAULT_PREFIXES) as (keyof typeof DEFAULT_PREFIXES)[]) {
      const id = idgen.generate(kind);
      expect(id.startsWith(`${DEFAULT_PREFIXES[kind]}_`)).toBe(true);
      expect(idgen.is(kind, id)).toBe(true);
    }
  });
});

describe("raw ids (no prefix)", () => {
  test("generate() has no prefix", () => {
    const id = idgen.generate();
    expect(id).toMatch(randomPart(DEFAULT_LENGTH));
    expect(id.includes("_")).toBe(false);
  });

  test("raw ids are unique", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i++) seen.add(idgen.generate());
    expect(seen.size).toBe(10_000);
  });

  test("is(value) validates raw ids", () => {
    expect(idgen.is(idgen.generate())).toBe(true);
    expect(idgen.is(idgen.generate("file"))).toBe(false);
    expect(idgen.is("a".repeat(31))).toBe(false);
    expect(idgen.is("0".repeat(32))).toBe(false);
    expect(idgen.is(123)).toBe(false);
  });

  test("respects configured length and alphabet", () => {
    const gen = new IdGenerator({ length: 8, alphabet: "abc123" });
    expect(gen.generate()).toMatch(randomPart(8, "abc123"));
    expect(gen.is(gen.generate())).toBe(true);
  });

  test("works with an empty prefix map", () => {
    const gen = new IdGenerator({ prefixes: {} });
    expect(gen.is(gen.generate())).toBe(true);
  });
});

describe("is", () => {
  test("accepts valid ids", () => {
    expect(idgen.is("file", idgen.generate("file"))).toBe(true);
  });

  test("rejects wrong kind", () => {
    expect(idgen.is("folder", idgen.generate("file"))).toBe(false);
  });

  test("rejects wrong length, bad chars, and non-strings", () => {
    expect(idgen.is("file", `f_${"a".repeat(31)}`)).toBe(false);
    expect(idgen.is("file", `f_${"a".repeat(33)}`)).toBe(false);
    expect(idgen.is("file", `f_${"0".repeat(32)}`)).toBe(false);
    expect(idgen.is("file", `F_${"a".repeat(32)}`)).toBe(false);
    expect(idgen.is("file", 123)).toBe(false);
    expect(idgen.is("file", null)).toBe(false);
  });
});

describe("configuration", () => {
  test("custom prefixes, length, alphabet and separator", () => {
    const gen = new IdGenerator({
      prefixes: { org: "org", user: "usr" },
      length: 12,
      alphabet: "abc123",
      separator: "-",
    });
    const id = gen.generate("org");
    expect(id.startsWith("org-")).toBe(true);
    expect(id.slice(4)).toMatch(randomPart(12, "abc123"));
    expect(gen.is("org", id)).toBe(true);
    expect(gen.is("user", id)).toBe(false);
  });

  test("empty separator", () => {
    const gen = new IdGenerator({ separator: "" });
    const id = gen.generate("file");
    expect(id.startsWith("f")).toBe(true);
    expect(id.length).toBe(1 + DEFAULT_LENGTH);
    expect(gen.is("file", id)).toBe(true);
  });

  test("partial options keep other defaults", () => {
    const gen = new IdGenerator({ length: 10 });
    expect(gen.generate("file")).toMatch(new RegExp(`^f_[${DEFAULT_ALPHABET}]{10}$`));
  });

  test("rejects invalid options", () => {
    expect(() => new IdGenerator({ length: 0 })).toThrow(RangeError);
    expect(() => new IdGenerator({ alphabet: "a" })).toThrow(RangeError);
    expect(() => new IdGenerator({ alphabet: "aab" })).toThrow(RangeError);
    expect(() => new IdGenerator({ prefixes: { x: "" } })).toThrow(RangeError);
    expect(() => new IdGenerator({ prefixes: { a: "x", b: "x" } })).toThrow(RangeError);
  });
});
