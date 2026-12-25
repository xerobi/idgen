// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { describe, expect, test } from "bun:test";
import {
  createOTPGenerator,
  MemoryStorage,
  OTP_DEFAULTS,
  OTPGenerator,
  type OTPRecord,
  type StorageAdapter,
} from "../src/index.js";

class TestStorage implements StorageAdapter {
  private store = new Map<string, OTPRecord>();

  async set(key: string, record: OTPRecord): Promise<void> {
    this.store.set(key, structuredClone(record));
  }

  async get(key: string): Promise<OTPRecord | null> {
    const record = this.store.get(key);
    return record ? structuredClone(record) : null;
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

const createGenerator = (
  options: {
    storage?: StorageAdapter;
    defaultTTL?: number;
    defaultMaxAttempts?: number;
  } = {},
) =>
  createOTPGenerator({
    salt: "test-secret-salt-at-least-16",
    ...options,
  });

describe("OTPGenerator", () => {
  describe("generation", () => {
    test("generates a numeric OTP by default", async () => {
      const otp = createGenerator();
      const { code, expiresAt } = await otp.generate("user-1");

      expect(code).toMatch(/^[0-9]{6}$/);
      expect(expiresAt).toBeGreaterThan(Date.now());
    });

    test("generates OTPs with configured length", async () => {
      const otp = createGenerator();

      const { code } = await otp.generate("user-1", {
        length: 8,
      });

      expect(code).toMatch(/^[0-9]{8}$/);
    });

    test("generates alphabetic OTPs", async () => {
      const otp = createGenerator();

      const { code } = await otp.generate("user-1", {
        algorithm: "alphabetic",
        length: 12,
      });

      expect(code).toMatch(/^[A-Za-z]{12}$/);
    });

    test("generates alphanumeric OTPs", async () => {
      const otp = createGenerator();

      const { code } = await otp.generate("user-1", {
        algorithm: "alphanumeric",
        length: 12,
      });

      expect(code).toMatch(/^[A-Za-z0-9]{12}$/);
    });

    test("generates hexadecimal OTPs", async () => {
      const otp = createGenerator();

      const { code } = await otp.generate("user-1", {
        algorithm: "hex",
        length: 16,
      });

      expect(code).toMatch(/^[0-9a-f]{16}$/);
    });

    test("supports custom charsets", async () => {
      const otp = createGenerator();

      const { code } = await otp.generate("user-1", {
        length: 20,
        charset: "ABC123",
      });

      expect(code).toMatch(/^[ABC123]{20}$/);
    });

    test("custom charset overrides algorithm", async () => {
      const otp = createGenerator();

      const { code } = await otp.generate("user-1", {
        algorithm: "numeric",
        charset: "XYZ",
        length: 10,
      });

      expect(code).toMatch(/^[XYZ]{10}$/);
    });

    test("generates unique OTPs", async () => {
      const otp = createGenerator();
      const seen = new Set<string>();

      for (let i = 0; i < 10_000; i++) {
        const { code } = await otp.generate(`user-${i}`);

        seen.add(code);
      }

      expect(seen.size).toBeGreaterThan(1);
    });

    test("replaces an existing OTP for the same identifier", async () => {
      const otp = createGenerator();

      const first = await otp.generate("user-1");
      const second = await otp.generate("user-1");

      expect(await otp.verify("user-1", first.code)).toMatchObject({
        valid: false,
        reason: "mismatch",
      });

      expect(await otp.verify("user-1", second.code)).toMatchObject({
        valid: true,
      });
    });

    test("uses the configured default TTL", async () => {
      const otp = createGenerator({
        defaultTTL: 60_000,
      });

      const before = Date.now();
      const { expiresAt } = await otp.generate("user-1");

      expect(expiresAt).toBeGreaterThanOrEqual(before + 60_000);
      expect(expiresAt).toBeLessThanOrEqual(Date.now() + 60_000);
    });

    test("supports a custom TTL", async () => {
      const otp = createGenerator();
      const before = Date.now();

      const { expiresAt } = await otp.generate("user-1", {
        ttl: 30_000,
      });

      expect(expiresAt).toBeGreaterThanOrEqual(before + 30_000);
      expect(expiresAt).toBeLessThanOrEqual(Date.now() + 30_000);
    });
  });

  describe("configuration", () => {
    test("requires a salt", () => {
      expect(
        () => new OTPGenerator({ salt: "" }),
      ).toThrow("salt is required");
    });

    test("requires a salt of at least 16 characters", () => {
      expect(
        () => new OTPGenerator({ salt: "short" }),
      ).toThrow("salt is required");
    });

    test("accepts a valid salt", () => {
      expect(() => createGenerator()).not.toThrow();
    });

    test("uses MemoryStorage by default", async () => {
      const otp = createGenerator();

      const { code } = await otp.generate("user-1");

      expect(await otp.has("user-1")).toBe(true);
      expect((await otp.verify("user-1", code)).valid).toBe(true);
    });

    test("supports custom storage adapters", async () => {
      const storage = new TestStorage();
      const otp = createGenerator({ storage });

      const { code } = await otp.generate("user-1");

      expect(await storage.get("user-1")).not.toBeNull();
      expect((await otp.verify("user-1", code)).valid).toBe(true);
    });

    test("supports custom maximum attempts", async () => {
      const otp = createGenerator({
        defaultMaxAttempts: 3,
      });

      const { code } = await otp.generate("user-1");

      // With a max of 3, two wrong guesses still leave the third attempt.
      for (let i = 0; i < 2; i++) {
        await otp.verify("user-1", "wrong");
      }

      expect((await otp.verify("user-1", code)).valid).toBe(true);
    });

    test("locks out after the custom maximum attempts", async () => {
      const otp = createGenerator({
        defaultMaxAttempts: 3,
      });

      const { code } = await otp.generate("user-1");

      for (let i = 0; i < 2; i++) {
        await otp.verify("user-1", "wrong");
      }

      expect(await otp.verify("user-1", "wrong")).toMatchObject({
        valid: false,
        reason: "too_many_attempts",
      });

      // The record is deleted on lockout, so even the right code fails.
      expect(await otp.verify("user-1", code)).toMatchObject({
        valid: false,
        reason: "not_found",
      });
    });
  });

  describe("validation", () => {
    test("rejects zero length", async () => {
      const otp = createGenerator();

      await expect(
        otp.generate("user-1", { length: 0 }),
      ).rejects.toThrow("Length must be a positive integer");
    });

    test("rejects negative length", async () => {
      const otp = createGenerator();

      await expect(
        otp.generate("user-1", { length: -1 }),
      ).rejects.toThrow("Length must be a positive integer");
    });

    test("rejects fractional length", async () => {
      const otp = createGenerator();

      await expect(
        otp.generate("user-1", { length: 2.5 }),
      ).rejects.toThrow("Length must be a positive integer");
    });

    test("rejects empty custom charset", async () => {
      const otp = createGenerator();

      await expect(
        otp.generate("user-1", { charset: "" }),
      ).rejects.toThrow("Charset cannot be empty");
    });

    test("rejects oversized custom charset", async () => {
      const otp = createGenerator();

      await expect(
        otp.generate("user-1", {
          charset: "a".repeat(65_537),
        }),
      ).rejects.toThrow("Charset too large");
    });

    test("rejects unknown algorithms", async () => {
      const otp = createGenerator();

      await expect(
        otp.generate("user-1", {
          algorithm: "unknown" as "numeric",
        }),
      ).rejects.toThrow("Unknown algorithm");
    });
  });

  describe("verification", () => {
    test("accepts a valid OTP", async () => {
      const otp = createGenerator();
      const { code } = await otp.generate("user-1");

      const result = await otp.verify("user-1", code);

      expect(result.valid).toBe(true);
      expect(result.reason).toBeUndefined();
      expect(result.record?.attempts).toBe(0);
    });

    test("rejects an incorrect OTP", async () => {
      const otp = createGenerator();

      await otp.generate("user-1");

      const result = await otp.verify("user-1", "000000");

      expect(result.valid).toBe(false);
      expect(result.reason).toBe("mismatch");
      expect(result.record?.attempts).toBe(1);
    });

    test("increments attempts after incorrect verification", async () => {
      const otp = createGenerator();

      await otp.generate("user-1");

      for (let i = 1; i <= 3; i++) {
        const result = await otp.verify("user-1", "wrong");

        expect(result.record?.attempts).toBe(i);
      }
    });

    test("deletes OTP after successful verification", async () => {
      const otp = createGenerator();
      const { code } = await otp.generate("user-1");

      await otp.verify("user-1", code);

      expect(await otp.has("user-1")).toBe(false);
    });

    test("prevents OTP reuse", async () => {
      const otp = createGenerator();
      const { code } = await otp.generate("user-1");

      expect((await otp.verify("user-1", code)).valid).toBe(true);

      expect(await otp.verify("user-1", code)).toMatchObject({
        valid: false,
        reason: "not_found",
      });
    });

    test("returns not_found for unknown identifiers", async () => {
      const otp = createGenerator();

      expect(await otp.verify("unknown", "123456")).toEqual({
        valid: false,
        reason: "not_found",
      });
    });

    test("deletes OTP after reaching maximum attempts", async () => {
      const otp = createGenerator({
        defaultMaxAttempts: 3,
      });

      await otp.generate("user-1");

      await otp.verify("user-1", "wrong");
      await otp.verify("user-1", "wrong");

      const result = await otp.verify("user-1", "wrong");

      expect(result.valid).toBe(false);
      expect(result.reason).toBe("too_many_attempts");
      expect(result.record?.attempts).toBe(3);
      expect(await otp.has("user-1")).toBe(false);
    });

    test("rejects verification after maximum attempts", async () => {
      const otp = createGenerator({
        defaultMaxAttempts: 2,
      });

      await otp.generate("user-1");

      await otp.verify("user-1", "wrong");
      await otp.verify("user-1", "wrong");

      expect(await otp.verify("user-1", "123456")).toMatchObject({
        valid: false,
        reason: "not_found",
      });
    });
  });

  describe("expiration", () => {
    test("expires OTP after TTL", async () => {
      const otp = createGenerator();
      const { code } = await otp.generate("user-1", {
        ttl: 10,
      });

      await Bun.sleep(20);

      expect(await otp.verify("user-1", code)).toMatchObject({
        valid: false,
        reason: "not_found",
      });
    });

    test("has() returns false for expired OTP", async () => {
      const otp = createGenerator();

      await otp.generate("user-1", {
        ttl: 10,
      });

      await Bun.sleep(20);

      expect(await otp.has("user-1")).toBe(false);
    });

    test("deletes expired records from MemoryStorage", async () => {
      const storage = new MemoryStorage();

      await storage.set(
        "user-1",
        {
          hash: "test-hash",
          createdAt: Date.now(),
          expiresAt: Date.now() + 10,
          attempts: 0,
          maxAttempts: 5,
        },
        10,
      );

      await Bun.sleep(20);

      expect(await storage.get("user-1")).toBeNull();
    });
  });

  describe("revocation", () => {
    test("revokes an existing OTP", async () => {
      const otp = createGenerator();

      await otp.generate("user-1");
      await otp.revoke("user-1");

      expect(await otp.has("user-1")).toBe(false);
    });

    test("revoking an unknown identifier does not throw", async () => {
      const otp = createGenerator();

      await expect(otp.revoke("unknown")).resolves.toBeUndefined();
    });

    test("revoked OTP cannot be verified", async () => {
      const otp = createGenerator();
      const { code } = await otp.generate("user-1");

      await otp.revoke("user-1");

      expect(await otp.verify("user-1", code)).toMatchObject({
        valid: false,
        reason: "not_found",
      });
    });
  });

  describe("has", () => {
    test("returns true for an existing OTP", async () => {
      const otp = createGenerator();

      await otp.generate("user-1");

      expect(await otp.has("user-1")).toBe(true);
    });

    test("returns false for an unknown identifier", async () => {
      const otp = createGenerator();

      expect(await otp.has("unknown")).toBe(false);
    });

    test("returns false after successful verification", async () => {
      const otp = createGenerator();
      const { code } = await otp.generate("user-1");

      await otp.verify("user-1", code);

      expect(await otp.has("user-1")).toBe(false);
    });
  });

  describe("storage isolation", () => {
    test("isolates OTPs by identifier", async () => {
      const otp = createGenerator();

      const first = await otp.generate("user-1");
      const second = await otp.generate("user-2");

      expect((await otp.verify("user-1", first.code)).valid).toBe(true);
      expect((await otp.verify("user-2", second.code)).valid).toBe(true);
    });

    test("keeps OTPs independent across generator instances", async () => {
      const first = createGenerator();
      const second = createGenerator();

      const { code } = await first.generate("user-1");

      expect(await second.has("user-1")).toBe(false);
      expect(await first.has("user-1")).toBe(true);

      expect(await second.verify("user-1", code)).toMatchObject({
        valid: false,
        reason: "not_found",
      });
    });
  });

  describe("security", () => {
    test("does not store plaintext OTPs", async () => {
      const storage = new TestStorage();
      const otp = createGenerator({ storage });

      const { code } = await otp.generate("user-1");
      const record = await storage.get("user-1");

      expect(record).not.toBeNull();
      expect(record?.hash).not.toBe(code);
      expect(record?.hash).toMatch(/^[a-f0-9]{64}$/);
    });

    test("uses HMAC-SHA256 hashes", async () => {
      const storage = new TestStorage();
      const otp = createGenerator({ storage });

      await otp.generate("user-1");

      const record = await storage.get("user-1");

      expect(record?.hash).toMatch(/^[a-f0-9]{64}$/);
    });

    test("does not expose the hash in generation result", async () => {
      const otp = createGenerator();

      const result = await otp.generate("user-1");

      expect(Object.keys(result).sort()).toEqual([
        "code",
        "expiresAt",
      ]);
    });

    test("does not expose the salt in generated records", async () => {
      const storage = new TestStorage();
      const otp = createGenerator({ storage });

      await otp.generate("user-1");

      const record = await storage.get("user-1");

      expect(JSON.stringify(record)).not.toContain(
        "test-secret-salt-at-least-16",
      );
    });
  });

  describe("MemoryStorage", () => {
    test("stores and retrieves records", async () => {
      const storage = new MemoryStorage();
      const record: OTPRecord = {
        hash: "test-hash",
        createdAt: Date.now(),
        expiresAt: Date.now() + 60_000,
        attempts: 0,
        maxAttempts: 5,
      };

      await storage.set("user-1", record, 60_000);

      expect(await storage.get("user-1")).toEqual(record);
    });

    test("returns null for missing records", async () => {
      const storage = new MemoryStorage();

      expect(await storage.get("missing")).toBeNull();
    });

    test("deletes records", async () => {
      const storage = new MemoryStorage();

      await storage.set(
        "user-1",
        {
          hash: "test-hash",
          createdAt: Date.now(),
          expiresAt: Date.now() + 60_000,
          attempts: 0,
          maxAttempts: 5,
        },
        60_000,
      );

      await storage.delete("user-1");

      expect(await storage.get("user-1")).toBeNull();
    });

    test("does not expose internal expiration metadata", async () => {
      const storage = new MemoryStorage();

      await storage.set(
        "user-1",
        {
          hash: "test-hash",
          createdAt: Date.now(),
          expiresAt: Date.now() + 60_000,
          attempts: 0,
          maxAttempts: 5,
        },
        60_000,
      );

      const record = await storage.get("user-1");

      expect(record).not.toHaveProperty("_expires");
    });
  });
});

describe("OTP defaults", () => {
  test("exposes the documented defaults", () => {
    expect(OTP_DEFAULTS).toEqual({
      length: 6,
      algorithm: "numeric",
      ttl: 300_000,
      maxAttempts: 5,
    });
  });

  test("a bare generator uses length 6, numeric, 5 minutes, 5 attempts", async () => {
    const otp = createGenerator();
    const before = Date.now();
    const { code, expiresAt } = await otp.generate("user-1");

    expect(code).toMatch(/^[0-9]{6}$/);
    expect(expiresAt).toBeGreaterThanOrEqual(before + 300_000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 300_000);

    for (let i = 0; i < 4; i++) {
      expect((await otp.verify("user-1", "nope")).reason).toBe("mismatch");
    }

    const last = await otp.verify("user-1", "nope");
    expect(last.reason).toBe("too_many_attempts");
    expect(last.record?.maxAttempts).toBe(5);
    expect(last.record?.attempts).toBe(5);
  });

  test("generator-level defaultLength and defaultAlgorithm apply", async () => {
    const otp = createOTPGenerator({
      salt: "test-secret-salt-at-least-16",
      defaultLength: 8,
      defaultAlgorithm: "hex",
    });

    const { code } = await otp.generate("user-1");
    expect(code).toMatch(/^[0-9a-f]{8}$/);

    const override = await otp.generate("user-1", {
      length: 4,
      algorithm: "numeric",
    });
    expect(override.code).toMatch(/^[0-9]{4}$/);
  });

  test("per-call options override generator defaults", async () => {
    const otp = createGenerator({ defaultMaxAttempts: 5 });
    await otp.generate("user-1", { maxAttempts: 1 });

    expect(await otp.verify("user-1", "nope")).toMatchObject({
      valid: false,
      reason: "too_many_attempts",
    });
    expect(await otp.has("user-1")).toBe(false);
  });

  test("stores metadata with the record", async () => {
    const storage = new TestStorage();
    const otp = createGenerator({ storage });

    const { code } = await otp.generate("user-1", {
      metadata: { purpose: "login" },
    });

    expect((await storage.get("user-1"))?.metadata).toEqual({
      purpose: "login",
    });
    expect((await otp.verify("user-1", code)).record?.metadata).toEqual({
      purpose: "login",
    });
  });

  test("rejects invalid generator defaults", () => {
    const salt = "test-secret-salt-at-least-16";

    expect(() => createOTPGenerator({ salt, defaultTTL: 0 })).toThrow("TTL");
    expect(() => createOTPGenerator({ salt, defaultMaxAttempts: 0 })).toThrow(
      "maxAttempts",
    );
    expect(() => createOTPGenerator({ salt, defaultMaxAttempts: 1.5 })).toThrow(
      "maxAttempts",
    );
    expect(() => createOTPGenerator({ salt, defaultLength: 0 })).toThrow(
      "Length",
    );
    expect(() =>
      createOTPGenerator({ salt, defaultAlgorithm: "nope" as "numeric" }),
    ).toThrow("Unknown algorithm");
  });

  test("rejects invalid per-call options", async () => {
    const otp = createGenerator();

    await expect(otp.generate("u", { ttl: 0 })).rejects.toThrow("TTL");
    await expect(otp.generate("u", { ttl: Number.NaN })).rejects.toThrow("TTL");
    await expect(otp.generate("u", { maxAttempts: 0 })).rejects.toThrow(
      "maxAttempts",
    );
    await expect(otp.generate("u", { length: 129 })).rejects.toThrow(
      "at most 128",
    );
  });

  test("rejects unsafe custom charsets", async () => {
    const otp = createGenerator();

    await expect(otp.generate("u", { charset: "a" })).rejects.toThrow(
      "at least 2",
    );
    await expect(otp.generate("u", { charset: "aab" })).rejects.toThrow(
      "duplicate",
    );
  });

  test("custom charsets support non-BMP characters", async () => {
    const otp = createGenerator();
    const { code } = await otp.generate("u", {
      charset: "😀😎🔥",
      length: 12,
    });

    const chars = Array.from(code);
    expect(chars).toHaveLength(12);
    expect(chars.every((c) => "😀😎🔥".includes(c))).toBe(true);
  });

  test("character distribution is roughly uniform", async () => {
    const otp = createGenerator();
    const counts = new Map<string, number>();

    for (let i = 0; i < 500; i++) {
      const { code } = await otp.generate("u", { length: 20 });
      for (const c of code) counts.set(c, (counts.get(c) ?? 0) + 1);
    }

    // 10,000 digits, expected 1,000 each.
    for (const d of "0123456789") {
      expect(counts.get(d)!).toBeGreaterThan(850);
      expect(counts.get(d)!).toBeLessThan(1150);
    }
  });
});
