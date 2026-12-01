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

describe("prefix-less IDs", () => {
  test("generateRandom returns pure random id", () => {
    const id = idgen.generateRandom();
    expect(id).toMatch(randomPart(DEFAULT_LENGTH));
    expect(id.includes("_")).toBe(false);
  });

  test("generateRandom ids are unique", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i++) seen.add(idgen.generateRandom());
    expect(seen.size).toBe(10_000);
  });

  test("isRandom accepts valid random ids", () => {
    expect(idgen.isRandom(idgen.generateRandom())).toBe(true);
  });

  test("isRandom rejects prefixed ids and invalid values", () => {
    expect(idgen.isRandom(idgen.generate("file"))).toBe(false);
    expect(idgen.isRandom("a".repeat(31))).toBe(false);
    expect(idgen.isRandom("a".repeat(33))).toBe(false);
    expect(idgen.isRandom("0".repeat(32))).toBe(false);
    expect(idgen.isRandom(123)).toBe(false);
    expect(idgen.isRandom(null)).toBe(false);
  });

  test("empty prefix works", () => {
    const gen = new IdGenerator({
      prefixes: { raw: "", file: "f" },
      separator: "_",
    });

    const id = gen.generate("raw");
    expect(id).toMatch(randomPart(DEFAULT_LENGTH));
    expect(id.includes("_")).toBe(false);
    expect(gen.is("raw", id)).toBe(true);
    expect(gen.is("file", id)).toBe(false);

    // still works for prefixed kinds
    const fileId = gen.generate("file");
    expect(fileId.startsWith("f_")).toBe(true);
    expect(gen.is("file", fileId)).toBe(true);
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
    expect(gen.generate("file")).toMatch(
      new RegExp(`^f_[${DEFAULT_ALPHABET}]{10}$`),
    );
  });

  test("rejects invalid options", () => {
    expect(() => new IdGenerator({ length: 0 })).toThrow(RangeError);
    expect(() => new IdGenerator({ alphabet: "a" })).toThrow(RangeError);
    expect(() => new IdGenerator({ alphabet: "aab" })).toThrow(RangeError);
    // empty prefix is now allowed
    expect(() => new IdGenerator({ prefixes: { x: "" } })).not.toThrow();
    expect(() => new IdGenerator({ prefixes: { a: "x", b: "x" } })).toThrow(
      RangeError,
    );
  });
});