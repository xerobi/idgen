// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from "bun:test";
import {
  createSnowflakeGenerator,
  generateSnowflake,
  isSnowflake,
  SNOWFLAKE_DEFAULT_EPOCH,
  SNOWFLAKE_MAX_NODE_ID,
  SNOWFLAKE_MAX_SEQUENCE,
  SnowflakeGenerator,
  snowflakegen,
} from "../src/snowflake.js";

/** A clock that returns the same value until told otherwise. */
function fakeClock(start: number) {
  const clock = { t: start, now: () => clock.t };
  return clock;
}

describe("constants", () => {
  test("layout", () => {
    expect(SNOWFLAKE_MAX_NODE_ID).toBe(1023);
    expect(SNOWFLAKE_MAX_SEQUENCE).toBe(4095);
    expect(SNOWFLAKE_DEFAULT_EPOCH).toBe(1288834974657);
  });
});

describe("SnowflakeGenerator", () => {
  test("generates decimal strings that validate", () => {
    const id = generateSnowflake();
    expect(typeof id).toBe("string");
    expect(isSnowflake(id)).toBe(true);
    expect(snowflakegen.is(id)).toBe(true);
    expect(SnowflakeGenerator.is(id)).toBe(true);
  });

  test("known layout: timestamp, node and sequence land in the right bits", () => {
    const clock = fakeClock(SNOWFLAKE_DEFAULT_EPOCH + 1000);
    const gen = createSnowflakeGenerator({ nodeId: 5, now: clock.now });
    // (1000 << 22) | (5 << 12) | 0
    expect(gen.generateBigInt()).toBe((1000n << 22n) | (5n << 12n));
    expect(gen.generateBigInt()).toBe((1000n << 22n) | (5n << 12n) | 1n);
  });

  test("decode round-trips", () => {
    const clock = fakeClock(1_700_000_000_000);
    const gen = createSnowflakeGenerator({ nodeId: 321, now: clock.now });
    const decoded = gen.decode(gen.generate());
    expect(decoded.timestamp).toBe(1_700_000_000_000);
    expect(decoded.date.getTime()).toBe(1_700_000_000_000);
    expect(decoded.nodeId).toBe(321);
    expect(decoded.sequence).toBe(0);
    expect(gen.time(decoded.id)).toBe(1_700_000_000_000);
  });

  test("decode accepts bigint", () => {
    const gen = createSnowflakeGenerator({ nodeId: 1 });
    expect(gen.decode(gen.generateBigInt()).nodeId).toBe(1);
  });

  test("sequence increments within a millisecond and resets on the next", () => {
    const clock = fakeClock(SNOWFLAKE_DEFAULT_EPOCH + 10);
    const gen = createSnowflakeGenerator({ nodeId: 0, now: clock.now });
    expect(gen.decode(gen.generate()).sequence).toBe(0);
    expect(gen.decode(gen.generate()).sequence).toBe(1);
    clock.t += 1;
    expect(gen.decode(gen.generate()).sequence).toBe(0);
  });

  test("sequence overflow waits for the next millisecond", () => {
    const clock = { t: SNOWFLAKE_DEFAULT_EPOCH + 50, calls: 0 };
    // Advance the clock a millisecond every 10 reads so the busy-wait ends.
    const now = () => {
      clock.calls++;
      if (clock.calls % 10 === 0) clock.t += 1;
      return clock.t;
    };
    const gen = createSnowflakeGenerator({ nodeId: 2, now });
    const ids = new Set<string>();
    for (let i = 0; i < SNOWFLAKE_MAX_SEQUENCE + 1000; i++) ids.add(gen.generate());
    expect(ids.size).toBe(SNOWFLAKE_MAX_SEQUENCE + 1000);
  });

  test("IDs are strictly increasing", () => {
    const gen = createSnowflakeGenerator({ nodeId: 9 });
    let prev = -1n;
    for (let i = 0; i < 20_000; i++) {
      const id = gen.generateBigInt();
      expect(id > prev).toBe(true);
      prev = id;
    }
  });

  test("small backwards clock movement is absorbed", () => {
    const clock = fakeClock(SNOWFLAKE_DEFAULT_EPOCH + 100);
    const gen = createSnowflakeGenerator({ nodeId: 0, now: clock.now });
    const a = gen.generateBigInt();
    clock.t -= 3;
    const b = gen.generateBigInt();
    expect(b > a).toBe(true);
  });

  test("large backwards clock movement throws", () => {
    const clock = fakeClock(SNOWFLAKE_DEFAULT_EPOCH + 100);
    const gen = createSnowflakeGenerator({ nodeId: 0, now: clock.now });
    gen.generate();
    clock.t -= 1000;
    expect(() => gen.generate()).toThrow("Clock moved backwards");
  });

  test("clock before the epoch throws", () => {
    const gen = createSnowflakeGenerator({ nodeId: 0, now: () => 5 });
    expect(() => gen.generate()).toThrow(RangeError);
  });

  test("timestamp beyond 41 bits throws", () => {
    const gen = createSnowflakeGenerator({ nodeId: 0, epoch: 0, now: () => 2 ** 41 });
    expect(() => gen.generate()).toThrow(RangeError);
  });

  test("custom epoch is used by encode and decode", () => {
    const gen = createSnowflakeGenerator({ nodeId: 0, epoch: 1_600_000_000_000, now: () => 1_600_000_005_000 });
    expect(gen.decode(gen.generate()).timestamp).toBe(1_600_000_005_000);
  });

  test("different node ids never collide at the same instant", () => {
    const clock = fakeClock(SNOWFLAKE_DEFAULT_EPOCH + 1);
    const a = createSnowflakeGenerator({ nodeId: 1, now: clock.now });
    const b = createSnowflakeGenerator({ nodeId: 2, now: clock.now });
    expect(a.generate()).not.toBe(b.generate());
  });

  test("random node id is within range", () => {
    for (let i = 0; i < 50; i++) {
      const { nodeId } = createSnowflakeGenerator();
      expect(nodeId).toBeGreaterThanOrEqual(0);
      expect(nodeId).toBeLessThanOrEqual(SNOWFLAKE_MAX_NODE_ID);
    }
  });

  test("rejects invalid options", () => {
    expect(() => createSnowflakeGenerator({ nodeId: -1 })).toThrow(RangeError);
    expect(() => createSnowflakeGenerator({ nodeId: 1024 })).toThrow(RangeError);
    expect(() => createSnowflakeGenerator({ nodeId: 1.5 })).toThrow(RangeError);
    expect(() => createSnowflakeGenerator({ epoch: -1 })).toThrow(RangeError);
    expect(() => createSnowflakeGenerator({ maxClockDrift: -1 })).toThrow(RangeError);
  });

  test("decode rejects invalid input", () => {
    const gen = createSnowflakeGenerator({ nodeId: 0 });
    expect(() => gen.decode("abc")).toThrow(TypeError);
    expect(() => gen.decode("")).toThrow(TypeError);
    expect(() => gen.decode("-1")).toThrow(TypeError);
    expect(() => gen.decode(-1n)).toThrow(TypeError);
    expect(() => gen.decode(1n << 63n)).toThrow(TypeError);
  });
});

describe("isSnowflake", () => {
  test("accepts valid values", () => {
    expect(isSnowflake("0")).toBe(true);
    expect(isSnowflake("1")).toBe(true);
    expect(isSnowflake("9223372036854775807")).toBe(true); // 2^63 - 1
  });

  test("rejects invalid values", () => {
    expect(isSnowflake("9223372036854775808")).toBe(false); // 2^63
    expect(isSnowflake("99999999999999999999")).toBe(false);
    expect(isSnowflake("01")).toBe(false);
    expect(isSnowflake("")).toBe(false);
    expect(isSnowflake("1.5")).toBe(false);
    expect(isSnowflake("-5")).toBe(false);
    expect(isSnowflake(" 5")).toBe(false);
    expect(isSnowflake(123)).toBe(false);
    expect(isSnowflake(null)).toBe(false);
    expect(isSnowflake(5n)).toBe(false);
  });
});
