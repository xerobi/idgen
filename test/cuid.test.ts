// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from "bun:test";
import {
  CUID_DEFAULT_LENGTH,
  CUID_MAX_LENGTH,
  CUID_MIN_LENGTH,
  CuidGenerator,
  createCuidGenerator,
  cuidHash,
  cuidgen,
  generateCuid,
  isCuid,
} from "../src/cuid.js";

/** Deterministic PRNG in [0, 1), shared with the reference-vector script. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function deterministic(length: number) {
  return new CuidGenerator({
    random: lcg(42),
    now: () => 1_700_000_000_000,
    counter: 0,
    length,
    fingerprint: "test-fingerprint",
  });
}

describe("reference vectors (from @paralleldrive/cuid2)", () => {
  test("hash", () => {
    expect(cuidHash("")).toBe("hwy9hczxnhp8h02w8vk5ozzfbicdzl7bm3tokbnp700ruweb66gvvn2smv2u019fy0avhunqj6eta7kgi9qwexyqb5aufudz52");
    expect(cuidHash("hello")).toBe("qlajam0sakrtqkp7546a228nkbg6atvpd0hix3onrcnh34orjljjyofl5lsqkw6y7z1v1brl1y65dwsmush3f442p8v6gj9s3a");
    expect(cuidHash("x".repeat(200))).toBe("a9qf4rxcjxzvds18zi08v6x6e9xyat3ggfj0wyf2uplug6ycgk9yoh1j403tot0kek8vm9xau08x4jastvt85ipsuxujetjzty");
    expect(cuidHash("héllo wörld ✓")).toBe("msky31qu38qp0733lxb33e5m08ie4burz5nsplhaw4klpluoyc525zjtjybdc8yuca3s1lkjf7rj8he5z23n4ao088lbim0fzc");
  });

  test("ids, length 10", () => {
    const g = deterministic(10);
    expect([g.generate(), g.generate(), g.generate()]).toEqual(["gstslz1iu1", "mtikitj053", "os12cwbaac"]);
  });

  test("ids, length 24", () => {
    const g = deterministic(24);
    expect([g.generate(), g.generate(), g.generate()]).toEqual([
      "gh976y9jkin1n5nh17y4b6wj",
      "vc3k3iy3eyg7zvn6j4weozlp",
      "ffbn9n42e1njn82cczqpddm1",
    ]);
  });

  test("ids, length 32", () => {
    const g = deterministic(32);
    expect([g.generate(), g.generate(), g.generate()]).toEqual([
      "gtpjxyqmkbadpgt5cu19xl9nnz0tzse6",
      "v9xux5rogu1r3bzlior7lmybmong2u0g",
      "u0muqudu2rvmadd3gmxt9mac4dyn3yg8",
    ]);
  });
});

describe("CuidGenerator", () => {
  test("defaults", () => {
    expect(CUID_DEFAULT_LENGTH).toBe(24);
    const id = generateCuid();
    expect(id).toHaveLength(24);
    expect(isCuid(id)).toBe(true);
    expect(cuidgen.is(id)).toBe(true);
    expect(CuidGenerator.is(id)).toBe(true);
  });

  test("respects every valid length", () => {
    for (let length = CUID_MIN_LENGTH; length <= CUID_MAX_LENGTH; length++) {
      const id = createCuidGenerator({ length }).generate();
      expect(id).toHaveLength(length);
      expect(isCuid(id)).toBe(true);
    }
  });

  test("always starts with a letter", () => {
    const gen = createCuidGenerator();
    for (let i = 0; i < 500; i++) expect(gen.generate()).toMatch(/^[a-z]/);
  });

  test("generates unique ids", () => {
    const gen = createCuidGenerator();
    const ids = new Set<string>();
    for (let i = 0; i < 20_000; i++) ids.add(gen.generate());
    expect(ids.size).toBe(20_000);
  });

  test("counter alone keeps ids distinct even with frozen time and random", () => {
    const gen = new CuidGenerator({ random: () => 0.5, now: () => 1, counter: 0, fingerprint: "f" });
    const ids = new Set(Array.from({ length: 200 }, () => gen.generate()));
    expect(ids.size).toBe(200);
  });

  test("rejects invalid options", () => {
    expect(() => createCuidGenerator({ length: 1 })).toThrow(RangeError);
    expect(() => createCuidGenerator({ length: 33 })).toThrow(RangeError);
    expect(() => createCuidGenerator({ length: 10.5 })).toThrow(RangeError);
    expect(() => createCuidGenerator({ counter: -1 })).toThrow(RangeError);
  });

  test("rejects a random() outside [0, 1)", () => {
    // Random values are drawn on first use, so a bad random() surfaces from generate().
    expect(() => createCuidGenerator({ random: () => 1, fingerprint: "f" }).generate()).toThrow(RangeError);
    expect(() => createCuidGenerator({ random: () => NaN, fingerprint: "f" }).generate()).toThrow(RangeError);
    const gen = createCuidGenerator({ random: lcg(1), fingerprint: "f" });
    expect(gen.generate()).toBeTruthy();
  });
});

describe("isCuid", () => {
  test("accepts and rejects", () => {
    expect(isCuid("a1")).toBe(true);
    expect(isCuid("tz4a98xxat96iws9zmbrgj3a")).toBe(true);
    expect(isCuid("a")).toBe(false); // too short
    expect(isCuid("a".repeat(33))).toBe(false); // too long
    expect(isCuid("1abc")).toBe(false); // must start with a letter
    expect(isCuid("Abc1")).toBe(false); // uppercase
    expect(isCuid("ab-c")).toBe(false);
    expect(isCuid("")).toBe(false);
    expect(isCuid(5)).toBe(false);
    expect(isCuid(null)).toBe(false);
  });

  test("honours custom bounds", () => {
    expect(isCuid("abcd", { minLength: 5 })).toBe(false);
    expect(isCuid("abcde", { minLength: 5 })).toBe(true);
    expect(isCuid("abcdef", { maxLength: 5 })).toBe(false);
  });
});
