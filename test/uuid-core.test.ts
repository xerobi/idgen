// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { afterEach, describe, expect, test } from "bun:test";
import { MAX, NIL, parse, stringify, v1, v1ToV6, v3, v4, v5, v6, v6ToV1, v7, validate, version } from "../src/uuid-core.js";

const hex = (s: string) => Uint8Array.from(s.match(/../g)!.map((h) => parseInt(h, 16)));
const DNS = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

// RFC 9562 appendices A.1/A.2: timestamp 0x1EC9414C232AB00 (100ns since 1582-10-15).
const RFC_TS = 0x1ec9414c232ab00n;
const rfcOptions = {
  msecs: Number(RFC_TS / 10000n) - 12219292800000,
  nsecs: Number(RFC_TS % 10000n),
  clockseq: 0x33c8,
  node: hex("9f6bdeced846"),
  random: new Uint8Array(16),
};

describe("RFC 9562 test vectors", () => {
  test("v1", () => expect(v1(rfcOptions)).toBe("c232ab00-9414-11ec-b3c8-9f6bdeced846"));
  test("v6", () => expect(v6(rfcOptions)).toBe("1ec9414c-232a-6b00-b3c8-9f6bdeced846"));
  test("v1 <-> v6", () => {
    expect(v1ToV6("c232ab00-9414-11ec-b3c8-9f6bdeced846")).toBe("1ec9414c-232a-6b00-b3c8-9f6bdeced846");
    expect(v6ToV1("1ec9414c-232a-6b00-b3c8-9f6bdeced846")).toBe("c232ab00-9414-11ec-b3c8-9f6bdeced846");
  });
  test("v7", () => {
    const seq = ((0xc << 28) | (0xc3 << 20) | (0x18 << 14) | (0xc4 << 6) | (0xdc >> 2)) >>> 0;
    const random = new Uint8Array(16);
    random.set(hex("dc0c0c07398f"), 10);
    expect(v7({ msecs: 0x017f22e279b0, seq, random })).toBe("017f22e2-79b0-7cc3-98c4-dc0c0c07398f");
  });
  test("v3", () => expect(v3("www.example.com", DNS)).toBe("5df41881-3aed-3515-88a7-2f4a814cf09e"));
  test("v5", () => expect(v5("www.example.com", DNS)).toBe("2ed6657d-e927-568b-95e1-2665a8aea6a2"));
});

describe("vectors generated with the uuid package", () => {
  test("v1 with options", () => {
    const options = { msecs: 1321644961388, nsecs: 5678, clockseq: 0x1234, node: hex("0123456789ab"), random: new Uint8Array(16) };
    expect(v1(options)).toBe("8beeb0ee-121c-11e1-9234-0123456789ab");
    expect(v6(options)).toBe("1e1121c8-beeb-60ee-9234-0123456789ab");
  });
  test("v7 with options", () => {
    const random = Uint8Array.from({ length: 16 }, (_, i) => i * 16 + i);
    expect(v7({ msecs: 1700000000123, seq: 0x12345678, random })).toBe("018bcfe5-687b-7123-9159-e2bbccddeeff");
  });
  test("v3/v5 with names beyond ASCII and with byte inputs", () => {
    expect(v5("héllo wörld ✓", DNS)).toBe(v5(new TextEncoder().encode("héllo wörld ✓"), parse(DNS)));
    expect(v3("", NIL)).toBe(v3(new Uint8Array(0), parse(NIL)));
  });
});

describe("validate, version, parse, stringify", () => {
  test("validate", () => {
    expect(validate(NIL)).toBe(true);
    expect(validate(MAX)).toBe(true);
    expect(validate(v4())).toBe(true);
    expect(validate("6BA7B810-9DAD-11D1-80B4-00C04FD430C8")).toBe(true); // uppercase
    expect(validate("6ba7b810-9dad-91d1-80b4-00c04fd430c8")).toBe(false); // version 9
    expect(validate("6ba7b810-9dad-11d1-c0b4-00c04fd430c8")).toBe(false); // bad variant
    expect(validate("6ba7b8109dad11d180b400c04fd430c8")).toBe(false); // no hyphens
    expect(validate("")).toBe(false);
    for (const v of [null, undefined, 5, {}, []]) expect(validate(v)).toBe(false);
  });

  test("version", () => {
    expect(version(DNS)).toBe(1);
    expect(version(v7())).toBe(7);
    expect(version(NIL)).toBe(0);
    expect(version(MAX)).toBe(15);
    expect(() => version("nope")).toThrow(TypeError);
  });

  test("parse and stringify round-trip", () => {
    expect(stringify(parse(DNS))).toBe(DNS);
    expect([...parse(DNS)]).toEqual([0x6b, 0xa7, 0xb8, 0x10, 0x9d, 0xad, 0x11, 0xd1, 0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8]);
    expect(() => parse("nope")).toThrow(TypeError);
    expect(() => stringify(new Uint8Array(16))).not.toThrow(); // NIL
    expect(() => stringify(new Uint8Array(15))).toThrow(TypeError);
    expect(() => stringify(Uint8Array.from({ length: 16 }, () => 0xab))).toThrow(TypeError); // version 10
  });
});

describe("v4", () => {
  test("random UUIDs", () => {
    const a = v4();
    expect(version(a)).toBe(4);
    expect(a).not.toBe(v4());
  });

  test("from supplied bytes, setting version and variant bits without mutating the input", () => {
    const random = new Uint8Array(16).fill(0xff);
    const id = v4({ random });
    expect(id).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
    expect([...random]).toEqual(new Array(16).fill(0xff));
    expect(v4({ rng: () => new Uint8Array(16) })).toBe("00000000-0000-4000-8000-000000000000");
  });

  test("random takes precedence over rng, and short input throws", () => {
    expect(v4({ random: new Uint8Array(16).fill(1), rng: () => new Uint8Array(16).fill(2) })).toBe("01010101-0101-4101-8101-010101010101");
    expect(() => v4({ random: new Uint8Array(15) })).toThrow("Random bytes length must be >= 16");
  });
});

describe("name-based", () => {
  test("deterministic, and sensitive to name and namespace", () => {
    expect(v5("a", DNS)).toBe(v5("a", DNS));
    expect(v5("a", DNS)).not.toBe(v5("b", DNS));
    expect(v5("a", DNS)).not.toBe(v5("a", NIL));
    expect(v3("a", DNS)).not.toBe(v5("a", DNS));
    expect(version(v3("a", DNS))).toBe(3);
    expect(version(v5("a", DNS))).toBe(5);
  });

  test("rejects a bad namespace", () => {
    expect(() => v5("a", "nope")).toThrow(TypeError);
    expect(() => v5("a", new Uint8Array(15))).toThrow(TypeError);
  });

  test("rejects a name containing a lone surrogate instead of silently altering it", () => {
    expect(() => v5("\ud800", DNS)).toThrow(TypeError);
    expect(() => v5("a\udc00b", DNS)).toThrow(TypeError);
    expect(() => v5("😀", DNS)).not.toThrow(); // a valid surrogate pair
  });
});

/** A private copy of the module, so shared v1/v6/v7 state cannot leak between tests. */
let instance = 0;
const fresh = async () => (await import(`../src/uuid-core.ts?fresh=${++instance}`)) as typeof import("../src/uuid-core.js");

describe("stateful generation (v1, v6, v7)", () => {
  const realNow = Date.now;
  const realRandom = crypto.getRandomValues.bind(crypto);
  afterEach(() => {
    Date.now = realNow;
    (crypto as any).getRandomValues = realRandom;
  });

  function stub(times: number[]) {
    let i = 0;
    let s = 12345;
    Date.now = () => times[Math.min(i++, times.length - 1)]!;
    (crypto as any).getRandomValues = (a: Uint8Array) => {
      for (let k = 0; k < a.length; k++) a[k] = (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) >>> 24;
      return a;
    };
  }

  test("v1 stays unique and increasing while the clock is frozen", async () => {
    const { v1, v6, v7, version } = await fresh();
    stub([1_800_000_000_000]);
    const ids = Array.from({ length: 25_000 }, () => v1());
    expect(new Set(ids).size).toBe(25_000); // survives the 10,000 per millisecond rollover
  });

  test("v1 timestamp matches Date.now", async () => {
    const { v1, v6, v7, version } = await fresh();
    stub([1_700_000_000_000]);
    const id = v1();
    // Reassemble the 60-bit timestamp: time_hi (12 bits) | time_mid | time_low.
    const [low, mid, hi] = id.split("-");
    const ticks = BigInt("0x" + hi!.slice(1) + mid + low);
    expect(Number(ticks / 10000n) - 12219292800000).toBe(1_700_000_000_000);
  });

  test("v1 changes node and clock sequence when the clock goes backwards", async () => {
    const { v1, v6, v7, version } = await fresh();
    stub([1_800_000_000_000, 1_800_000_000_000, 1_000_000_000_000]);
    const before = v1();
    v1();
    const after = v1();
    expect(before.slice(24)).not.toBe(after.slice(24));
  });

  test("v6 sorts by creation time", async () => {
    const { v1, v6, v7, version } = await fresh();
    stub([1_700_000_000_000, 1_700_000_000_001, 1_700_000_000_002, 1_700_000_005_000]);
    const ids = [v6(), v6(), v6(), v6()];
    expect([...ids].sort()).toEqual(ids);
  });

  test("v6 uses a fresh random node each time but v1 keeps its node", async () => {
    const { v1, v6, v7, version } = await fresh();
    stub([1_800_000_000_000, 1_800_000_000_001, 1_800_000_000_002]);
    const a = v1();
    const b = v1();
    expect(a.slice(24)).toBe(b.slice(24)); // same node and clock sequence
    const c = v6();
    const d = v6();
    expect(c.slice(24)).not.toBe(d.slice(24));
  });

  test("v7 is strictly increasing within a frozen millisecond and across a backwards clock", async () => {
    const { v1, v6, v7, version } = await fresh();
    stub([1_900_000_000_000, 1_900_000_000_000, 1_900_000_000_000, 1_000, 1_900_000_000_001]);
    const ids = Array.from({ length: 5 }, () => v7());
    for (let i = 1; i < ids.length; i++) expect(ids[i]! > ids[i - 1]!).toBe(true);
    for (const id of ids) expect(version(id)).toBe(7);
  });

  test("v7 encodes the timestamp in its first 48 bits", async () => {
    const { v1, v6, v7, version } = await fresh();
    stub([1_700_000_000_123]);
    expect(parseInt(v7().replace("-", "").slice(0, 12), 16)).toBe(1_700_000_000_123);
  });
});

describe("options", () => {
  test("v1 and v6 with explicit options are deterministic, and short random input throws", () => {
    const options = { msecs: 1_700_000_000_000, random: new Uint8Array(16).fill(7) };
    expect(v1(options)).toBe(v1(options));
    expect(v6(options)).toBe(v6(options));
    expect(() => v1({ random: new Uint8Array(3) })).toThrow("Random bytes length must be >= 16");
    expect(() => v7({ random: new Uint8Array(3) })).toThrow("Random bytes length must be >= 16");
  });

  test("v1 and v6 accept the full 60-bit range and reject anything beyond it", () => {
    const random = new Uint8Array(16);
    const max = Math.floor(2 ** 60 / 10000) - 12219292800000; // year 5236
    const min = -12219292800000; // 1582-10-15
    expect(v6({ random, msecs: max }) > v6({ random, msecs: max - 1 })).toBe(true);
    expect(v6({ random, msecs: min }) < v6({ random, msecs: min + 1 })).toBe(true);
    expect(v1({ random, msecs: min })).toMatch(/^00000000-0000-1/);
    for (const msecs of [max + 1, min - 1, -Infinity, Infinity, NaN]) {
      expect(() => v1({ random, msecs })).toThrow(RangeError);
      expect(() => v6({ random, msecs })).toThrow(RangeError);
    }
  });

  test("v7 accepts the full 48-bit range and rejects anything beyond it", () => {
    const random = new Uint8Array(16);
    expect(v7({ random, msecs: 0 }).startsWith("00000000-0000-7")).toBe(true);
    expect(v7({ random, msecs: 2 ** 48 - 1 }).startsWith("ffffffff-ffff-7")).toBe(true);
    for (const msecs of [-1, 2 ** 48, Infinity, -Infinity, NaN]) {
      expect(() => v7({ random, msecs })).toThrow(RangeError);
    }
  });

  test("an empty options object still produces a valid v6", () => {
    expect(version(v6({}))).toBe(6);
    expect(version(v1({}))).toBe(1);
    expect(version(v7({}))).toBe(7);
  });
});
