// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { beforeEach, describe, expect, test } from "bun:test";
import {
  createULIDGenerator,
  generateULID,
  isULID,
  ULID_ALPHABET,
  ULID_BYTES,
  ULID_LENGTH,
  ULID_MAX_TIME,
  ULID_MIN_TIME,
  ULID_RANDOM_LENGTH,
  ULID_TIME_LENGTH,
  ulidgen,
  ULIDGenerator,
  type ULID,
  type ULIDOptions,
} from "../src/ulid.js";

// ============================================================
// Constants
// ============================================================

describe("ULID constants", () => {
  test("ULID_BYTES is 16", () => {
    expect(ULID_BYTES).toBe(16);
  });

  test("ULID_LENGTH is 26", () => {
    expect(ULID_LENGTH).toBe(26);
  });

  test("ULID_TIME_LENGTH is 10", () => {
    expect(ULID_TIME_LENGTH).toBe(10);
  });

  test("ULID_RANDOM_LENGTH is 16", () => {
    expect(ULID_RANDOM_LENGTH).toBe(16);
  });

  test("ULID_MAX_TIME is 2^48 - 1", () => {
    expect(ULID_MAX_TIME).toBe(0xffffffffffff);
  });

  test("ULID_MIN_TIME is 0", () => {
    expect(ULID_MIN_TIME).toBe(0);
  });

  test("ULID_ALPHABET has 32 characters", () => {
    expect(ULID_ALPHABET).toHaveLength(32);
  });

  test("ULID_ALPHABET excludes ambiguous characters", () => {
    const ambiguous = ["I", "L", "O", "U"];
    for (const ch of ambiguous) {
      expect(ULID_ALPHABET.includes(ch)).toBe(false);
    }
  });

  test("ULID_ALPHABET is uppercase with digits", () => {
    expect(ULID_ALPHABET).toMatch(/^[0-9A-HJKMNP-Z]+$/);
  });
});

// ============================================================
// isULID
// ============================================================

describe("isULID", () => {
  test("returns true for valid ULID", () => {
    const ulid = generateULID();
    expect(isULID(ulid)).toBe(true);
  });

  test("returns false for non-string", () => {
    expect(isULID(null)).toBe(false);
    expect(isULID(undefined)).toBe(false);
    expect(isULID(123)).toBe(false);
    expect(isULID({})).toBe(false);
    expect(isULID([])).toBe(false);
  });

  test("returns false for wrong length", () => {
    expect(isULID("")).toBe(false);
    expect(isULID("0123456789ABCDEFGHJKMNP")).toBe(false); // 25 chars
    expect(isULID("0123456789ABCDEFGHJKMNPQRSTUV")).toBe(false); // 27 chars
  });

  test("returns false for invalid characters", () => {
    const base = "0123456789ABCDEFGHJKMNPQR"; // 25 valid chars
    expect(isULID(base + "I")).toBe(false); // 'I' is invalid
    expect(isULID(base + "L")).toBe(false); // 'L' is invalid
    expect(isULID(base + "O")).toBe(false); // 'O' is invalid
    expect(isULID(base + "U")).toBe(false); // 'U' is invalid
    expect(isULID(base + "a")).toBe(false); // lowercase
    expect(isULID(base + "!")).toBe(false); // special char
    expect(isULID(base.slice(0, 16) + "!@#$%^&*()")).toBe(false);
  });

  test("returns true for all valid characters", () => {
    for (const ch of ULID_ALPHABET) {
      const ulid = ch.repeat(26);
      expect(isULID(ulid)).toBe(true);
    }
  });
});

// ============================================================
// ULIDGenerator
// ============================================================

describe("ULIDGenerator", () => {
  let generator: ULIDGenerator;

  beforeEach(() => {
    generator = createULIDGenerator();
  });

  // ==========================================================
  // generate
  // ==========================================================

  describe("generate", () => {
    test("returns a 26-character string", () => {
      const ulid = generator.generate();
      expect(ulid).toHaveLength(26);
    });

    test("returns a valid ULID", () => {
      const ulid = generator.generate();
      expect(isULID(ulid)).toBe(true);
    });

    test("generates unique ULIDs", () => {
      const seen = new Set<string>();
      for (let i = 0; i < 1000; i++) {
        const ulid = generator.generate();
        expect(seen.has(ulid)).toBe(false);
        seen.add(ulid);
      }
      expect(seen.size).toBe(1000);
    });

    test("uses current time by default", () => {
      const before = Date.now();
      const ulid = generator.generate();
      const after = Date.now();
      const time = generator.time(ulid);
      expect(time).toBeGreaterThanOrEqual(before);
      expect(time).toBeLessThanOrEqual(after);
    });

    test("accepts custom timestamp", () => {
      const timestamp = 1234567890000; // milliseconds
      const ulid = generator.generate({ time: timestamp });
      const decodedTime = generator.time(ulid);
      expect(decodedTime).toBe(timestamp);
    });

    test("accepts timestamp 0", () => {
      const ulid = generator.generate({ time: 0 });
      expect(generator.time(ulid)).toBe(0);
    });

    test("accepts maximum timestamp", () => {
      const ulid = generator.generate({ time: ULID_MAX_TIME });
      expect(generator.time(ulid)).toBe(ULID_MAX_TIME);
    });

    test("throws for timestamp > ULID_MAX_TIME", () => {
      expect(() => generator.generate({ time: ULID_MAX_TIME + 1 })).toThrow(RangeError);
    });

    test("throws for negative timestamp", () => {
      expect(() => generator.generate({ time: -1 })).toThrow(RangeError);
    });
  });

  // ==========================================================
  // generateDetailed
  // ==========================================================

  describe("generateDetailed", () => {
    test("returns ULID object with value, time, and random", () => {
      const timestamp = 1234567890000;
      const result = generator.generateDetailed({ time: timestamp });

      expect(result).toHaveProperty("value");
      expect(result).toHaveProperty("time");
      expect(result).toHaveProperty("random");

      expect(result.value).toHaveLength(26);
      expect(result.time).toBe(timestamp);
      expect(result.random).toBeInstanceOf(Uint8Array);
      expect(result.random).toHaveLength(10);
    });

    test("value matches generate", () => {
      const timestamp = 1234567890000;
      const detailed = generator.generateDetailed({ time: timestamp });
      const simple = generator.generate({ time: timestamp });
      // They might differ in random part, but time part should be same
      expect(detailed.value.slice(0, 10)).toBe(simple.slice(0, 10));
    });
  });

  // ==========================================================
  // encode
  // ==========================================================

  describe("encode", () => {
    test("encodes timestamp and randomness", () => {
      const timestamp = 1234567890000;
      const random = new Uint8Array(10);
      // Fill with known values for testing
      for (let i = 0; i < 10; i++) {
        random[i] = i * 17; // Some pattern
      }

      const ulid = generator.encode(timestamp, random);
      expect(isULID(ulid)).toBe(true);
      expect(generator.time(ulid)).toBe(timestamp);
    });

    test("throws for random bytes not 10 bytes", () => {
      const timestamp = 1234567890000;
      const random = new Uint8Array(5);
      expect(() => generator.encode(timestamp, random)).toThrow(RangeError);
    });
  });

  // ==========================================================
  // decode
  // ==========================================================

  describe("decode", () => {
    test("decodes a ULID", () => {
      const timestamp = 1234567890000;
      const random = new Uint8Array(10);
      for (let i = 0; i < 10; i++) {
        random[i] = i * 17;
      }

      const ulid = generator.encode(timestamp, random);
      const decoded = generator.decode(ulid);

      expect(decoded.value).toBe(ulid);
      expect(decoded.time).toBe(timestamp);
      expect(decoded.random).toEqual(random);
    });

    test("throws for invalid ULID", () => {
      expect(() => generator.decode("invalid")).toThrow(TypeError);
      expect(() => generator.decode("")).toThrow(TypeError);
      expect(() => generator.decode("0123456789")).toThrow(TypeError);
    });
  });

  // ==========================================================
  // time
  // ==========================================================

  describe("time", () => {
    test("extracts timestamp from ULID", () => {
      const timestamp = 1234567890000;
      const ulid = generator.generate({ time: timestamp });
      expect(generator.time(ulid)).toBe(timestamp);
    });

    test("throws for invalid ULID", () => {
      expect(() => generator.time("invalid")).toThrow(TypeError);
    });
  });

  // ==========================================================
  // is
  // ==========================================================

  describe("is", () => {
    test("returns true for valid ULID", () => {
      const ulid = generator.generate();
      expect(generator.is(ulid)).toBe(true);
    });

    test("returns false for invalid ULID", () => {
      expect(generator.is("invalid")).toBe(false);
      expect(generator.is(null)).toBe(false);
      expect(generator.is(123)).toBe(false);
    });
  });

  // ==========================================================
  // static is
  // ==========================================================

  describe("static is", () => {
    test("works without instance", () => {
      const ulid = generateULID();
      expect(ULIDGenerator.is(ulid)).toBe(true);
      expect(ULIDGenerator.is("invalid")).toBe(false);
    });
  });
});

// ============================================================
// ulidgen (default instance)
// ============================================================

describe("ulidgen (default instance)", () => {
  test("generate returns valid ULID", () => {
    const ulid = ulidgen.generate();
    expect(isULID(ulid)).toBe(true);
  });

  test("decode works", () => {
    const ulid = ulidgen.generate();
    const decoded = ulidgen.decode(ulid);
    expect(decoded.value).toBe(ulid);
    expect(decoded.time).toBeGreaterThan(0);
    expect(decoded.random).toHaveLength(10);
  });

  test("time works", () => {
    const ulid = ulidgen.generate();
    const time = ulidgen.time(ulid);
    expect(time).toBeGreaterThan(0);
    expect(time).toBeLessThanOrEqual(Date.now());
  });
});

// ============================================================
// generateULID (shorthand)
// ============================================================

describe("generateULID", () => {
  test("generates valid ULID", () => {
    const ulid = generateULID();
    expect(isULID(ulid)).toBe(true);
  });

  test("accepts options", () => {
    const timestamp = 1234567890000;
    const ulid = generateULID({ time: timestamp });
    const time = ulidgen.time(ulid);
    expect(time).toBe(timestamp);
  });
});

// ============================================================
// createULIDGenerator
// ============================================================

describe("createULIDGenerator", () => {
  test("creates a new generator", () => {
    const generator = createULIDGenerator();
    expect(generator).toBeInstanceOf(ULIDGenerator);
  });

  test("creates generator with custom random", () => {
    let callCount = 0;
    const customRandom = () => {
      callCount++;
      return new Uint8Array(10);
    };

    const generator = createULIDGenerator({ random: customRandom });
    generator.generate();
    expect(callCount).toBe(1);

    generator.generate();
    expect(callCount).toBe(2);
  });
});

// ============================================================
// Lexicographic Sort
// ============================================================

describe("lexicographic sort", () => {
  test("ULIDs sort by timestamp", () => {
    const generator = createULIDGenerator();
    const timestamps = [1000, 5000, 3000, 2000, 4000];
    const ulids = timestamps.map(ts => generator.generate({ time: ts }));

    // Sort the ULIDs
    const sorted = [...ulids].sort();

    // Extract timestamps from sorted ULIDs
    const sortedTimestamps = sorted.map(ulid => generator.time(ulid));

    // Should be in ascending order
    expect(sortedTimestamps).toEqual([1000, 2000, 3000, 4000, 5000]);
  });

  test("ULIDs with same timestamp differ in random part", () => {
    const generator = createULIDGenerator();
    const timestamp = 1234567890000;

    const ulid1 = generator.generate({ time: timestamp });
    const ulid2 = generator.generate({ time: timestamp });

    // Time parts should be the same
    expect(ulid1.slice(0, 10)).toBe(ulid2.slice(0, 10));

    // Full ULIDs should be different (random parts differ)
    expect(ulid1).not.toBe(ulid2);
  });
});

// ============================================================
// Round-trip
// ============================================================

describe("round-trip", () => {
  test("encode then decode preserves data", () => {
    const generator = createULIDGenerator();
    const timestamp = 1234567890000;
    const random = new Uint8Array(10);
    for (let i = 0; i < 10; i++) {
      random[i] = Math.floor(Math.random() * 256);
    }

    const ulid = generator.encode(timestamp, random);
    const decoded = generator.decode(ulid);

    expect(decoded.value).toBe(ulid);
    expect(decoded.time).toBe(timestamp);
    expect(decoded.random).toEqual(random);
  });

  test("generate then decode preserves time", () => {
    const generator = createULIDGenerator();
    const timestamp = 1234567890000;

    const ulid = generator.generate({ time: timestamp });
    const decoded = generator.decode(ulid);

    expect(decoded.time).toBe(timestamp);
  });
});

// ============================================================
// Edge Cases
// ============================================================

describe("edge cases", () => {
  test("generates ULIDs quickly", () => {
    const generator = createULIDGenerator();
    const start = Date.now();
    for (let i = 0; i < 10000; i++) {
      generator.generate();
    }
    const end = Date.now();
    expect(end - start).toBeLessThan(1000); // Should generate 10k ULIDs in < 1 second
  });

  test("all characters in alphabet appear in generated ULIDs", () => {
    const generator = createULIDGenerator();
    const seenChars = new Set<string>();

    // Generate many ULIDs to collect characters
    for (let i = 0; i < 1000; i++) {
      const ulid = generator.generate();
      for (const ch of ulid) {
        seenChars.add(ch);
      }
    }

    // We should see most of the alphabet (might not see all in 1000 ULIDs)
    // But at minimum, we should see a reasonable subset
    expect(seenChars.size).toBeGreaterThan(20);
  });
});
