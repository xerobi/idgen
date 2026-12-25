// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { md5, sha1 } from "../src/hash.js";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const text = (s: string) => new TextEncoder().encode(s);

describe("md5 (RFC 1321 test suite)", () => {
  const vectors: [string, string][] = [
    ["", "d41d8cd98f00b204e9800998ecf8427e"],
    ["a", "0cc175b9c0f1b6a831c399e269772661"],
    ["abc", "900150983cd24fb0d6963f7d28e17f72"],
    ["message digest", "f96b697d7cb7938d525a2f31aaf161d0"],
    ["abcdefghijklmnopqrstuvwxyz", "c3fcd3d76192e4007dfb496cca67e13b"],
    ["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", "d174ab98d277d9f5a5611c2c9f419d9f"],
    ["12345678901234567890123456789012345678901234567890123456789012345678901234567890", "57edf4a22be3c955ac49da2e2107b67a"],
  ];
  for (const [input, expected] of vectors) {
    test(JSON.stringify(input.slice(0, 20)), () => expect(hex(md5(text(input)))).toBe(expected));
  }
});

describe("sha1 (FIPS 180 test vectors)", () => {
  test("empty", () => expect(hex(sha1(text("")))).toBe("da39a3ee5e6b4b0d3255bfef95601890afd80709"));
  test("abc", () => expect(hex(sha1(text("abc")))).toBe("a9993e364706816aba3e25717850c26c9cd0d89d"));
  test("two-block message", () =>
    expect(hex(sha1(text("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")))).toBe(
      "84983e441c3bd26ebaae4aa1f95129e5e54670f1",
    ));
  test("one million 'a'", () => expect(hex(sha1(text("a".repeat(1_000_000))))).toBe("34aa973cd4c4daa4f61eeb2bdbad27316534016f"));
});

describe("md5 and sha1 agree with node:crypto at every padding boundary", () => {
  for (const length of [0, 1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 121, 127, 128, 129, 1000]) {
    test(`${length} bytes`, () => {
      const data = randomBytes(length);
      expect(hex(md5(data))).toBe(createHash("md5").update(data).digest("hex"));
      expect(hex(sha1(data))).toBe(createHash("sha1").update(data).digest("hex"));
    });
  }
});
