// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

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

  test("strip and hyphenate round trip", () => {
    for (const id of [uuidgen.v4(), uuidgen.v7(), UUID_NIL, UUID_MAX]) {
      const hex = uuidgen.strip(id);
      expect(hex).toMatch(/^[0-9a-f]{32}$/);
      expect(uuidgen.hyphenate(hex)).toBe(id);
    }
  });

  test("strip and hyphenate preserve case", () => {
    const id = "886313E1-3B8A-5372-9B90-0C9AEE199E5D";
    expect(uuidgen.hyphenate(uuidgen.strip(id))).toBe(id);
  });

  test("strip and hyphenate reject invalid input", () => {
    const id = uuidgen.v4();
    const hex = id.replaceAll("-", "");
    for (const bad of ["", "nope", hex]) {
      expect(() => uuidgen.strip(bad)).toThrow(TypeError);
    }
    for (const bad of ["", id, hex.slice(1), `${hex}0`, `g${hex.slice(1)}`]) {
      expect(() => uuidgen.hyphenate(bad)).toThrow(TypeError);
    }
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

describe("hyphens: false", () => {
  const gen = new UuidGenerator({ hyphens: false });
  const hex = /^[0-9a-f]{32}$/;

  test("every UUID output has no hyphens", () => {
    const ids = [
      gen.generate(),
      gen.v1(),
      gen.v3("a", UUID_NAMESPACES.DNS),
      gen.v4(),
      gen.v5("a", UUID_NAMESPACES.DNS),
      gen.v6(),
      gen.v7(),
      gen.v1ToV6(gen.v1()),
      gen.v6ToV1(gen.v6()),
      gen.fromBytes(gen.toBytes(gen.v4())),
    ];
    for (const id of ids) expect(id).toMatch(hex);
  });

  test("accepts its own output", () => {
    const id = gen.v4();
    expect(gen.is(id, 4)).toBe(true);
    expect(gen.is(id, 7)).toBe(false);
    expect(gen.versionOf(id)).toBe(4);
    expect(gen.strip(id)).toBe(id);
    expect(gen.fromBytes(gen.toBytes(id))).toBe(id);
    const v1 = gen.v1();
    expect(gen.v6ToV1(gen.v1ToV6(v1))).toBe(v1);
  });

  test("is rejects the hyphenated form and junk", () => {
    expect(gen.is(uuidgen.v4())).toBe(false);
    expect(gen.is("g".repeat(32))).toBe(false);
    expect(gen.is(42)).toBe(false);
  });

  test("namespace may be given in either form", () => {
    const expected = uuidgen.strip(uuidgen.v5("a", UUID_NAMESPACES.DNS));
    expect(gen.v5("a", UUID_NAMESPACES.DNS)).toBe(expected);
    expect(gen.v5("a", gen.strip(UUID_NAMESPACES.DNS))).toBe(expected);
  });
});
