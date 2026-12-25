// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from "bun:test";
import { customAlphabet } from "../src/random.js";
import { IdGenerator } from "../src/idgen.js";

/** Deterministic byte source, so tests can be exact. */
function stream(seed: number) {
  let s = seed >>> 0;
  return (n: number) => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      out[i] = s >>> 24;
    }
    return out;
  };
}

describe("customAlphabet", () => {
  test("returns strings of the requested size from the alphabet", () => {
    for (const alphabet of ["ab", "abc", "0123456789", "23456789abcdefghijkmnpqrstuvwxyz"]) {
      for (const size of [1, 2, 21, 100, 5000]) {
        const id = customAlphabet(alphabet, size)();
        expect(id).toHaveLength(size);
        for (const ch of id) expect(alphabet).toContain(ch);
      }
    }
  });

  test("sizes beyond the Web Crypto 65,536 byte limit work", () => {
    const id = customAlphabet("abc", 100_000)();
    expect(id).toHaveLength(100_000);
    expect(customAlphabet("ab", 100_000)()).toHaveLength(100_000);
  });

  test("power-of-two alphabet: masks bytes, consuming them last to first", () => {
    // "abcd": mask 3. Bytes [0, 5, 6] -> 6&3=2 'c', 5&3=1 'b', 0&3=0 'a'.
    expect(customAlphabet("abcd", 3, () => Uint8Array.from([0, 5, 6]))()).toBe("cba");
  });

  test("other alphabets: bytes at or above the cutoff are discarded, the rest use %", () => {
    // "xyz": cutoff 255, size 3 -> 5 bytes per round. From the end:
    // 4%3=1 'y', 5%3=2 'z', 255 rejected, 2%3=2 'z' -> "yzz".
    expect(customAlphabet("xyz", 3, () => Uint8Array.from([1, 2, 255, 5, 4]))()).toBe("yzz");
  });

  test("asks for more bytes when a round is not enough", () => {
    let rounds = 0;
    // Every byte of the first round is rejected (255), the second is usable.
    const gen = customAlphabet("xyz", 3, (n) => {
      rounds++;
      return new Uint8Array(n).fill(rounds === 1 ? 255 : 1);
    });
    expect(gen()).toBe("yyy");
    expect(rounds).toBe(2);
  });

  test("matches nanoid 5.1.16 byte for byte (vectors generated from nanoid)", () => {
    const fixed = (bytes: number[]) => () => Uint8Array.from(bytes);
    expect(customAlphabet("23456789abcdefghijkmnpqrstuvwxyz", 8, fixed([0, 1, 2, 3, 4, 5, 6, 7]))()).toBe("98765432");
  });

  test("is uniform for an alphabet that does not divide 256 (no modulo bias)", () => {
    const alphabet = "abcdefghij"; // 10: byte % 10 would favour 'a'..'f'
    const gen = customAlphabet(alphabet, 1000);
    const counts = new Map<string, number>();
    const total = 200 * 1000;
    for (let i = 0; i < 200; i++) for (const ch of gen()) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    const expected = total / alphabet.length;
    let chi2 = 0;
    for (const ch of alphabet) chi2 += ((counts.get(ch) ?? 0) - expected) ** 2 / expected;
    // 9 degrees of freedom; 27.88 is the p = 0.001 critical value.
    expect(chi2).toBeLessThan(27.88);
  });

  test("is uniform for a power-of-two alphabet", () => {
    const alphabet = "abcdefghijklmnop"; // 16
    const gen = customAlphabet(alphabet, 1000);
    const counts = new Map<string, number>();
    const total = 200 * 1000;
    for (let i = 0; i < 200; i++) for (const ch of gen()) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    const expected = total / alphabet.length;
    let chi2 = 0;
    for (const ch of alphabet) chi2 += ((counts.get(ch) ?? 0) - expected) ** 2 / expected;
    // 15 degrees of freedom; 37.70 is the p = 0.001 critical value.
    expect(chi2).toBeLessThan(37.7);
  });

  test("counts characters, not UTF-16 units, for alphabets outside the BMP", () => {
    const alphabet = "😀😁😂🤣";
    const id = customAlphabet(alphabet, 10)();
    const chars = [...id];
    expect(chars).toHaveLength(10);
    for (const ch of chars) expect([...alphabet]).toContain(ch);
  });

  test("rejects invalid alphabets and sizes", () => {
    expect(() => customAlphabet("a", 5)).toThrow(RangeError);
    expect(() => customAlphabet("", 5)).toThrow(RangeError);
    expect(() => customAlphabet("a".repeat(256), 5)).toThrow(RangeError);
    expect(() => customAlphabet("ab", 0)).toThrow(RangeError);
    expect(() => customAlphabet("ab", -1)).toThrow(RangeError);
    expect(() => customAlphabet("ab", 1.5)).toThrow(RangeError);
    expect(() => customAlphabet("ab", Infinity)).toThrow(RangeError);
  });

  test("accepts an array alphabet", () => {
    expect(customAlphabet(["a", "b"], 6)()).toMatch(/^[ab]{6}$/);
  });
});

describe("IdGenerator with the in-house random source", () => {
  test("works with an emoji alphabet (previously mis-indexed by UTF-16 unit)", () => {
    const g = new IdGenerator({ alphabet: "😀😁😂🤣", length: 8 });
    const id = g.generate();
    expect([...id]).toHaveLength(8);
    expect(g.is(id)).toBe(true);
  });
});
