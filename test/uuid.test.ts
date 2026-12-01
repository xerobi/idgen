import { describe, expect, test } from "bun:test";
import {
  UUID_MAX,
  UUID_NAMESPACES,
  UUID_NIL,
  UuidGenerator,
  uuidgen,
} from "../src/index.js";

describe("versions", () => {
  test("v1", () => {
    const id = uuidgen.v1();
    expect(uuidgen.is(id, 1)).toBe(true);
    expect(uuidgen.versionOf(id)).toBe(1);
  });

  test("v3 matches known vector", () => {
    expect(uuidgen.v3("python.org", UUID_NAMESPACES.DNS)).toBe(
      "6fa459ea-ee8a-3ca4-894e-db77e160355e",
    );
    expect(uuidgen.is(uuidgen.v3("x", UUID_NAMESPACES.URL), 3)).toBe(true);
  });

  test("v4", () => {
    const id = uuidgen.v4();
    expect(uuidgen.is(id, 4)).toBe(true);
    expect(uuidgen.v4()).not.toBe(id);
  });

  test("v5 matches known vector", () => {
    expect(uuidgen.v5("python.org", UUID_NAMESPACES.DNS)).toBe(
      "886313e1-3b8a-5372-9b90-0c9aee199e5d",
    );
    expect(uuidgen.is(uuidgen.v5("x", UUID_NAMESPACES.OID), 5)).toBe(true);
  });

  test("v3 and v5 are deterministic", () => {
    expect(uuidgen.v5("a", UUID_NAMESPACES.DNS)).toBe(uuidgen.v5("a", UUID_NAMESPACES.DNS));
    expect(uuidgen.v5("a", UUID_NAMESPACES.DNS)).not.toBe(uuidgen.v5("b", UUID_NAMESPACES.DNS));
    expect(uuidgen.v3("a", UUID_NAMESPACES.X500)).toBe(uuidgen.v3("a", UUID_NAMESPACES.X500));
  });

  test("v6", () => {
    expect(uuidgen.is(uuidgen.v6(), 6)).toBe(true);
  });

  test("v7 is monotonic when sorted as strings", () => {
    const ids = Array.from({ length: 1000 }, () => uuidgen.v7());
    for (const id of ids) expect(uuidgen.is(id, 7)).toBe(true);
    expect([...ids].sort()).toEqual(ids);
  });

  test("v1 <-> v6 conversion round trips", () => {
    const v1 = uuidgen.v1();
    const v6 = uuidgen.v1ToV6(v1);
    expect(uuidgen.is(v6, 6)).toBe(true);
    expect(uuidgen.v6ToV1(v6)).toBe(v1);
  });
});

describe("generate", () => {
  test("defaults to v7", () => {
    expect(uuidgen.is(uuidgen.generate(), 7)).toBe(true);
  });

  for (const version of [1, 4, 6, 7] as const) {
    test(`configured v${version}`, () => {
      const gen = new UuidGenerator({ version });
      expect(gen.is(gen.generate(), version)).toBe(true);
    });
  }

  test("rejects unsupported default version", () => {
    expect(() => new UuidGenerator({ version: 5 as never })).toThrow(RangeError);
  });
});

describe("helpers", () => {
  test("NIL and MAX are valid", () => {
    expect(uuidgen.is(UUID_NIL)).toBe(true);
    expect(uuidgen.is(UUID_MAX)).toBe(true);
    expect(UUID_NIL).toBe("00000000-0000-0000-0000-000000000000");
    expect(UUID_MAX).toBe("ffffffff-ffff-ffff-ffff-ffffffffffff");
  });

  test("is rejects invalid values and wrong versions", () => {
    expect(uuidgen.is("nope")).toBe(false);
    expect(uuidgen.is(42)).toBe(false);
    expect(uuidgen.is(uuidgen.v4(), 7)).toBe(false);
  });

  test("bytes round trip", () => {
    const id = uuidgen.v4();
    const bytes = uuidgen.toBytes(id);
    expect(bytes.length).toBe(16);
    expect(uuidgen.fromBytes(bytes)).toBe(id);
  });

  test("namespaces are valid uuids", () => {
    for (const ns of Object.values(UUID_NAMESPACES)) {
      expect(uuidgen.is(ns)).toBe(true);
    }
  });
});
