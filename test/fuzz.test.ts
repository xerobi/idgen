// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

// Property-based fuzz tests (fast-check).
//
// Every property feeds arbitrary input to the public API and checks an
// invariant: round-trips are lossless, validators never throw, and generated
// values always validate. Tune the amount of work with FUZZ_RUNS (default 500)
// and replay a failure with FUZZ_SEED=<seed from the failure message>.

import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { CuidGenerator, CUID_MAX_LENGTH, CUID_MIN_LENGTH, cuidHash, isCuid } from "../src/cuid.js";
import { IdGenerator } from "../src/idgen.js";
import { OTPGenerator } from "../src/otp.js";
import { customAlphabet } from "../src/random.js";
import { md5, sha1 } from "../src/hash.js";
import { sha3_512 } from "../src/sha3.js";
import {
  isSnowflake,
  SNOWFLAKE_MAX_NODE_ID,
  SNOWFLAKE_MAX_TIMESTAMP_OFFSET,
  SnowflakeGenerator,
} from "../src/snowflake.js";
import { createULIDGenerator, isULID, ULID_ALPHABET, ULID_MAX_TIME } from "../src/ulid.js";
import { UuidGenerator } from "../src/uuid.js";
import * as core from "../src/uuid-core.js";
import { createHash } from "node:crypto";

const numRuns = Number(process.env.FUZZ_RUNS ?? 500);
const seed = process.env.FUZZ_SEED ? Number(process.env.FUZZ_SEED) : undefined;
const params: fc.Parameters<unknown> = { numRuns, ...(seed !== undefined ? { seed } : {}) };

const bytes10 = fc.uint8Array({ minLength: 10, maxLength: 10 });
const anyString = fc.oneof(fc.string(), fc.string({ unit: "binary" }), fc.stringMatching(/^[0-9A-Z]{0,30}$/));

/** Runs `fn` and reports whether it threw, so "never throws" can be asserted. */
const throws = (fn: () => unknown): boolean => {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
};

describe("fuzz: ULID", () => {
  const gen = createULIDGenerator();

  test("encode/decode round-trips any time and randomness", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: ULID_MAX_TIME }), bytes10, (time, random) => {
        const ulid = gen.encode(time, random);
        expect(ulid).toHaveLength(26);
        expect(isULID(ulid)).toBe(true);
        const decoded = gen.decode(ulid);
        expect(decoded.time).toBe(time);
        expect([...decoded.random]).toEqual([...random]);
        expect(gen.time(ulid)).toBe(time);
      }),
      params,
    );
  });

  test("lexicographic order follows time order", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: ULID_MAX_TIME }),
        fc.integer({ min: 0, max: ULID_MAX_TIME }),
        bytes10,
        bytes10,
        (t1, t2, r1, r2) => {
          fc.pre(t1 !== t2);
          const a = gen.encode(t1, r1);
          const b = gen.encode(t2, r2);
          expect(a < b).toBe(t1 < t2);
        },
      ),
      params,
    );
  });

  test("out-of-range or non-integer times are rejected, never mis-encoded", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ max: -1 }),
          fc.integer({ min: ULID_MAX_TIME + 1, max: Number.MAX_SAFE_INTEGER }),
          fc.double({ noInteger: true, noNaN: true }),
          fc.constantFrom(NaN, Infinity, -Infinity),
        ),
        bytes10,
        (time, random) => {
          expect(() => gen.encode(time, random)).toThrow(RangeError);
        },
      ),
      params,
    );
  });

  test("wrong-sized randomness is rejected", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 40 }), (random) => {
        fc.pre(random.length !== 10);
        expect(() => gen.encode(0, random)).toThrow(RangeError);
      }),
      params,
    );
  });

  test("isULID never throws; decode only throws on invalid or overflowing input", () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(throws(() => isULID(value))).toBe(false);
      }),
      params,
    );
    fc.assert(
      fc.property(anyString, (value) => {
        if (!isULID(value)) {
          expect(() => gen.decode(value)).toThrow();
        } else if (!throws(() => gen.decode(value))) {
          // Valid and in range: re-encoding gives the same string back.
          const d = gen.decode(value);
          expect(gen.encode(d.time, d.random)).toBe(value);
        }
      }),
      params,
    );
  });

  test("every 26-char string over the alphabet is valid; one bad char is not", () => {
    const chars = fc.constantFrom(...ULID_ALPHABET.split(""));
    fc.assert(
      fc.property(fc.array(chars, { minLength: 26, maxLength: 26 }), fc.integer({ min: 0, max: 25 }), (cs, at) => {
        expect(isULID(cs.join(""))).toBe(true);
        const broken = [...cs];
        broken[at] = "U";
        expect(isULID(broken.join(""))).toBe(false);
      }),
      params,
    );
  });
});

describe("fuzz: Snowflake", () => {
  test("generate/decode round-trips node, sequence and time", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: SNOWFLAKE_MAX_NODE_ID }),
        fc.integer({ min: 0, max: 2 ** 40 }),
        fc.integer({ min: 0, max: 1_000_000_000_000 }),
        fc.integer({ min: 1, max: 50 }),
        (nodeId, offset, epoch, count) => {
          const g = new SnowflakeGenerator({ nodeId, epoch, now: () => epoch + offset });
          let prev = -1n;
          for (let i = 0; i < count; i++) {
            const id = g.generateBigInt();
            expect(id > prev).toBe(true);
            prev = id;
            const d = g.decode(id);
            expect(d.nodeId).toBe(nodeId);
            expect(d.sequence).toBe(i);
            expect(d.timestamp).toBe(epoch + offset);
            expect(isSnowflake(d.id)).toBe(true);
            expect(g.decode(d.id).timestamp).toBe(d.timestamp);
          }
        },
      ),
      params,
    );
  });

  test("ordering follows time across arbitrary ticks", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 5 }), { minLength: 1, maxLength: 200 }), (steps) => {
        let t = 1_700_000_000_000;
        const g = new SnowflakeGenerator({ nodeId: 7, now: () => t });
        let prev = -1n;
        for (const step of steps) {
          t += step;
          const id = g.generateBigInt();
          expect(id > prev).toBe(true);
          prev = id;
        }
      }),
      params,
    );
  });

  test("isSnowflake never throws and agrees with BigInt range", () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(throws(() => isSnowflake(value))).toBe(false);
      }),
      params,
    );
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: (1n << 66n) - 1n }), (n) => {
        expect(isSnowflake(n.toString())).toBe(n < 1n << 63n);
      }),
      params,
    );
  });

  test("decode throws TypeError on arbitrary garbage, never anything else", () => {
    const g = new SnowflakeGenerator({ nodeId: 0 });
    fc.assert(
      fc.property(anyString, (value) => {
        if (isSnowflake(value)) {
          expect(g.decode(value).id).toBe(value);
        } else {
          expect(() => g.decode(value)).toThrow(TypeError);
        }
      }),
      params,
    );
  });

  test("timestamp offsets beyond 41 bits are refused", () => {
    fc.assert(
      fc.property(fc.integer({ min: SNOWFLAKE_MAX_TIMESTAMP_OFFSET + 1, max: 2 ** 50 }), (offset) => {
        const g = new SnowflakeGenerator({ nodeId: 0, epoch: 0, now: () => offset });
        expect(() => g.generate()).toThrow(RangeError);
      }),
      params,
    );
  });
});

describe("fuzz: CUID2", () => {
  test("generated ids are valid for any seed, time, counter and length", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: CUID_MIN_LENGTH, max: CUID_MAX_LENGTH }),
        fc.integer({ min: 0, max: 2 ** 32 - 1 }),
        fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
        fc.integer({ min: 0, max: 2 ** 40 }),
        fc.string(),
        (length, rseed, now, counter, fingerprint) => {
          let s = rseed;
          const random = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
          const g = new CuidGenerator({ length, random, now: () => now, counter, fingerprint });
          const id = g.generate();
          expect(id).toHaveLength(length);
          expect(isCuid(id)).toBe(true);
        },
      ),
      params,
    );
  });

  test("random() values in [0, 1) are always accepted, others always rejected", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), (r) => {
        expect(() => new CuidGenerator({ random: () => r, fingerprint: "f" }).generate()).not.toThrow();
      }),
      params,
    );
    fc.assert(
      fc.property(
        fc.oneof(fc.double({ min: 1, noNaN: true }), fc.double({ max: -Number.MIN_VALUE, noNaN: true }), fc.constant(NaN)),
        (r) => {
          expect(() => new CuidGenerator({ random: () => r, fingerprint: "f" }).generate()).toThrow(RangeError);
        },
      ),
      params,
    );
  });

  test("isCuid never throws and matches its definition", () => {
    fc.assert(
      fc.property(fc.anything(), (v) => {
        expect(throws(() => isCuid(v))).toBe(false);
      }),
      params,
    );
    fc.assert(
      fc.property(anyString, (s) => {
        expect(isCuid(s)).toBe(/^[a-z][0-9a-z]+$/.test(s) && s.length >= 2 && s.length <= 32);
      }),
      params,
    );
  });

  test("pure SHA3-512 matches node:crypto for arbitrary bytes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 600 }), (data) => {
        const expected = createHash("sha3-512").update(data).digest();
        expect(Buffer.from(sha3_512(data)).equals(expected)).toBe(true);
      }),
      params,
    );
  });

  test("cuidHash is deterministic and base36", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (s) => {
        const h = cuidHash(s);
        expect(h).toBe(cuidHash(s));
        expect(h).toMatch(/^[0-9a-z]+$/);
      }),
      params,
    );
  });
});

describe("fuzz: UUID", () => {
  const uuid = new UuidGenerator();
  const bare = new UuidGenerator({ hyphens: false });

  /** 16 bytes with a valid version (1..8) and RFC 9562 variant (10xx). */
  const validUuidBytes = fc
    .tuple(fc.uint8Array({ minLength: 16, maxLength: 16 }), fc.integer({ min: 1, max: 8 }), fc.integer({ min: 0, max: 3 }))
    .map(([data, ver, variant]) => {
      const out = Uint8Array.from(data);
      out[6] = (ver << 4) | (out[6]! & 0x0f);
      out[8] = 0x80 | (variant << 4) | (out[8]! & 0x0f);
      return out;
    });

  test("bytes round-trip through toBytes/fromBytes", () => {
    fc.assert(
      fc.property(validUuidBytes, (data) => {
        const s = uuid.fromBytes(data);
        expect(uuid.is(s)).toBe(true);
        expect([...uuid.toBytes(s)]).toEqual([...data]);
        const h = bare.fromBytes(data);
        expect(h).toHaveLength(32);
        expect(bare.is(h)).toBe(true);
        expect(uuid.hyphenate(h)).toBe(s);
        expect(uuid.strip(s)).toBe(h);
      }),
      params,
    );
  });

  test("fromBytes rejects bytes with invalid version or variant bits with a TypeError", () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 16, maxLength: 16 }), (data) => {
        const ver = data[6]! >> 4;
        const variantOk = (data[8]! & 0xc0) === 0x80;
        const ok = ver >= 1 && ver <= 8 && variantOk;
        if (ok) expect(uuid.is(uuid.fromBytes(data))).toBe(true);
        else expect(() => uuid.fromBytes(data)).toThrow(TypeError);
      }),
      params,
    );
  });

  test("is() never throws on arbitrary input", () => {
    fc.assert(
      fc.property(fc.anything(), (v) => {
        expect(throws(() => uuid.is(v))).toBe(false);
        expect(throws(() => bare.is(v))).toBe(false);
      }),
      params,
    );
  });

  test("parsing garbage throws TypeError, not something else", () => {
    fc.assert(
      fc.property(anyString, (s) => {
        if (!uuid.is(s)) {
          expect(() => uuid.toBytes(s)).toThrow(TypeError);
          expect(() => uuid.strip(s)).toThrow(TypeError);
        }
      }),
      params,
    );
  });

  test("name-based UUIDs are deterministic and carry the right version", () => {
    fc.assert(
      fc.property(fc.string(), (name) => {
        const ns = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
        const a5 = uuid.v5(name, ns);
        expect(a5).toBe(uuid.v5(name, ns));
        expect(uuid.versionOf(a5)).toBe(5);
        expect(uuid.versionOf(uuid.v3(name, ns))).toBe(3);
      }),
      params,
    );
  });

  test("generated UUIDs of every version validate", () => {
    for (const version of [1, 4, 6, 7] as const) {
      const g = new UuidGenerator({ version });
      for (let i = 0; i < 50; i++) expect(g.is(g.generate(), version)).toBe(true);
    }
  });
});

/** A private copy of uuid-core, so its shared v1/v6/v7 state cannot leak into other tests. */
let coreInstance = 0;
const freshCore = async () => (await import(`../src/uuid-core.ts?fuzz=${++coreInstance}`)) as typeof import("../src/uuid-core.js");

describe("fuzz: UUID primitives", () => {
  const bytes16 = fc.uint8Array({ minLength: 16, maxLength: 16 });
  const longBytes = fc.uint8Array({ minLength: 16, maxLength: 40 });
  /** Any time every version can hold: Unix epoch up to the v1/v6 limit (year 5236). */
  const V1_MAX = Math.floor(2 ** 60 / 10000) - 12219292800000;
  const msecs = fc.integer({ min: 0, max: V1_MAX });

  test("MD5 and SHA-1 match node:crypto for arbitrary bytes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 700 }), (data) => {
        expect(Buffer.from(md5(data)).equals(createHash("md5").update(data).digest())).toBe(true);
        expect(Buffer.from(sha1(data)).equals(createHash("sha1").update(data).digest())).toBe(true);
      }),
      params,
    );
  });

  test("v3 and v5 equal an independent construction built on node:crypto", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 200 }), bytes16, (name, ns) => {
        for (const [ver, algo, fn] of [[3, "md5", core.v3], [5, "sha1", core.v5]] as const) {
          const digest = createHash(algo).update(ns).update(name).digest().subarray(0, 16);
          digest[6] = (digest[6]! & 0x0f) | (ver << 4);
          digest[8] = (digest[8]! & 0x3f) | 0x80;
          expect(fn(name, ns)).toBe(core.stringify(digest));
        }
      }),
      params,
    );
  });

  test("string names hash their UTF-8 bytes; lone surrogates are refused", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (name) => {
        const wellFormed = !/[\ud800-\udfff]/.test(name.replace(/[\ud800-\udbff][\udc00-\udfff]/g, ""));
        if (wellFormed) {
          expect(core.v5(name, core.NIL)).toBe(core.v5(new TextEncoder().encode(name), core.NIL));
        } else {
          expect(() => core.v5(name, core.NIL)).toThrow(TypeError);
        }
      }),
      params,
    );
  });

  test("every generated UUID validates with the right version", () => {
    fc.assert(
      fc.property(longBytes, msecs, fc.integer({ min: 0, max: 9999 }), fc.integer({ min: 0, max: 0x3fff }), fc.uint8Array({ minLength: 6, maxLength: 6 }), fc.integer({ min: 0, max: 2 ** 32 - 1 }), (random, ms, nsecs, clockseq, node, seq) => {
        const checks: [string, number][] = [
          [core.v1({ random, msecs: ms, nsecs, clockseq, node }), 1],
          [core.v6({ random, msecs: ms, nsecs, clockseq, node }), 6],
          [core.v7({ random, msecs: ms, seq }), 7],
          [core.v4({ random }), 4],
        ];
        for (const [id, ver] of checks) {
          expect(core.validate(id)).toBe(true);
          expect(core.version(id)).toBe(ver);
        }
      }),
      params,
    );
  });

  test("v1 <-> v6 conversion is lossless in both directions", () => {
    fc.assert(
      fc.property(longBytes, msecs, fc.integer({ min: 0, max: 9999 }), fc.integer({ min: 0, max: 0x3fff }), fc.uint8Array({ minLength: 6, maxLength: 6 }), (random, ms, nsecs, clockseq, node) => {
        const opts = { random, msecs: ms, nsecs, clockseq, node };
        const one = core.v1(opts);
        const six = core.v6(opts);
        expect(core.v1ToV6(one)).toBe(six);
        expect(core.v6ToV1(six)).toBe(one);
        expect(core.v6ToV1(core.v1ToV6(one))).toBe(one);
      }),
      params,
    );
  });

  test("v6 and v7 sort by time", () => {
    fc.assert(
      fc.property(msecs, msecs, longBytes, (t1, t2, random) => {
        fc.pre(t1 < t2);
        expect(core.v6({ random, msecs: t1 }) < core.v6({ random, msecs: t2 })).toBe(true);
        expect(core.v7({ random, msecs: t1 }) < core.v7({ random, msecs: t2 })).toBe(true);
      }),
      params,
    );
  });

  test("v7 embeds the timestamp in its first 48 bits", () => {
    fc.assert(
      fc.property(msecs, longBytes, (ms, random) => {
        expect(parseInt(core.v7({ random, msecs: ms }).replace("-", "").slice(0, 12), 16)).toBe(ms);
      }),
      params,
    );
  });

  test("shared-state generators never repeat under an arbitrary clock", async () => {
    const realNow = Date.now;
    const g = await freshCore();
    try {
      fc.assert(
        fc.property(fc.array(fc.integer({ min: -50, max: 50 }), { minLength: 1, maxLength: 300 }), (steps) => {
          let t = 1_700_000_000_000;
          let step = 0;
          Date.now = () => (t += steps[step++ % steps.length]!);
          const seen = new Set<string>();
          for (let i = 0; i < 300; i++) {
            for (const id of [g.v1(), g.v6(), g.v7()]) {
              expect(seen.has(id)).toBe(false);
              seen.add(id);
            }
          }
        }),
        { ...params, numRuns: Math.min(numRuns, 200) },
      );
    } finally {
      Date.now = realNow;
    }
  });

  test("v7 from the shared state is strictly increasing even when the clock is not", async () => {
    const realNow = Date.now;
    const g = await freshCore();
    try {
      fc.assert(
        fc.property(fc.array(fc.integer({ min: -1000, max: 1000 }), { minLength: 2, maxLength: 200 }), (jumps) => {
          let t = 1_700_000_000_000;
          let i = 0;
          Date.now = () => (t += jumps[i++ % jumps.length]!);
          let prev = "";
          for (let n = 0; n < 200; n++) {
            const id = g.v7();
            expect(id > prev).toBe(true);
            prev = id;
          }
        }),
        { ...params, numRuns: Math.min(numRuns, 200) },
      );
    } finally {
      Date.now = realNow;
    }
  });

  test("validate/version/parse never throw anything but TypeError, and agree with each other", () => {
    fc.assert(
      fc.property(anyString, (s) => {
        if (core.validate(s)) {
          expect(core.stringify(core.parse(s))).toBe(s.toLowerCase());
          expect(core.version(s)).toBe(parseInt(s[14]!, 16));
        } else {
          expect(() => core.parse(s)).toThrow(TypeError);
          expect(() => core.version(s)).toThrow(TypeError);
        }
      }),
      params,
    );
  });

  test("times outside the representable range throw instead of wrapping around", () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.integer({ min: V1_MAX + 1, max: Number.MAX_SAFE_INTEGER }), fc.integer({ min: -Number.MAX_SAFE_INTEGER, max: -12219292800001 })),
        (ms) => {
          expect(() => core.v1({ msecs: ms })).toThrow(RangeError);
          expect(() => core.v6({ msecs: ms })).toThrow(RangeError);
        },
      ),
      params,
    );
    fc.assert(
      fc.property(fc.oneof(fc.integer({ min: 2 ** 48, max: Number.MAX_SAFE_INTEGER }), fc.integer({ min: -Number.MAX_SAFE_INTEGER, max: -1 })), (ms) => {
        expect(() => core.v7({ msecs: ms })).toThrow(RangeError);
      }),
      params,
    );
  });

  test("random input shorter than 16 bytes is always rejected", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 15 }), (random) => {
        expect(() => core.v1({ random })).toThrow("Random bytes length must be >= 16");
        expect(() => core.v4({ random })).toThrow("Random bytes length must be >= 16");
        expect(() => core.v6({ random })).toThrow("Random bytes length must be >= 16");
        expect(() => core.v7({ random })).toThrow("Random bytes length must be >= 16");
      }),
      params,
    );
  });
});

describe("fuzz: IDs", () => {
  test("generated ids validate for arbitrary alphabets and lengths", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz0123456789".split("")), { minLength: 2, maxLength: 36 }),
        fc.integer({ min: 1, max: 64 }),
        (chars, length) => {
          const g = new IdGenerator({ alphabet: chars.join(""), length });
          const id = g.generate();
          expect(id).toHaveLength(length);
          expect(g.is(id)).toBe(true);
          expect(g.is("user", g.generate("user"))).toBe(true);
        },
      ),
      params,
    );
  });

  test("is() never throws on arbitrary values", () => {
    const g = new IdGenerator();
    fc.assert(
      fc.property(fc.anything(), (v) => {
        expect(throws(() => g.is(v))).toBe(false);
        expect(throws(() => g.is("user", v))).toBe(false);
      }),
      params,
    );
  });
});

describe("fuzz: random strings", () => {
  test("any valid alphabet and size yields exactly size characters from the alphabet", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom(..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789😀😁é✓".match(/./gu)!), {
          minLength: 2,
          maxLength: 60,
        }),
        fc.integer({ min: 1, max: 300 }),
        (chars, size) => {
          const id = customAlphabet(chars, size)();
          const out = [...id];
          expect(out).toHaveLength(size);
          for (const ch of out) expect(chars).toContain(ch);
        },
      ),
      params,
    );
  });

  test("any byte source gives valid output, or keeps asking for more", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 255 }), fc.integer({ min: 1, max: 100 }), fc.integer({ min: 0, max: 2 ** 32 - 1 }), (n, size, seed) => {
        const alphabet = Array.from({ length: n }, (_, i) => String.fromCodePoint(0x100 + i));
        let s = seed;
        const bytes = (k: number) => Uint8Array.from({ length: k }, () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) >>> 24));
        const id = [...customAlphabet(alphabet, size, bytes)()];
        expect(id).toHaveLength(size);
        for (const ch of id) expect(alphabet).toContain(ch);
      }),
      params,
    );
  });
});

describe("fuzz: OTP", () => {
  const salt = "fuzz-salt-0123456789";

  test("the generated code verifies once; any other candidate never verifies", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ minLength: 1 }), fc.string(), async (identifier, other) => {
        const otp = new OTPGenerator({ salt });
        const { code } = await otp.generate(identifier);
        fc.pre(other !== code);
        expect((await otp.verify(identifier, other)).valid).toBe(false);
        expect((await otp.verify(identifier, code)).valid).toBe(true);
        expect((await otp.verify(identifier, code)).valid).toBe(false);
      }),
      params,
    );
  });

  test("codes honour arbitrary valid length and charset", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 64 }),
        fc.uniqueArray(fc.constantFrom(..."abcdefXYZ0123456789".split("")), { minLength: 2, maxLength: 19 }),
        async (length, chars) => {
          const otp = new OTPGenerator({ salt });
          const charset = chars.join("");
          const { code } = await otp.generate("id", { length, charset });
          expect(code).toHaveLength(length);
          for (const ch of code) expect(charset).toContain(ch);
        },
      ),
      params,
    );
  });
});
