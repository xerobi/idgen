# @xerobi/idgen

Prefixed, URL-safe, unambiguous random IDs, a UUID generator (versions 1, 3, 4, 5, 6 and 7), ULIDs, Snowflake IDs, CUID2s, and an edge-compatible one-time passcode (OTP) generator.

- Default alphabet: lowercase letters and digits, excluding `0`, `1`, `l`, `o`
- Default: 32 random characters after the prefix
- Single configurable class with sensible defaults, fully typed, ESM

## Install

```sh
bun add @xerobi/idgen
```

## Usage

```ts
import { idgen } from "@xerobi/idgen";

idgen.generate();                // 7k3m...     (raw id, no prefix)
idgen.generate("file");          // f_7k3m...   (also the public URL segment: /f/:id)
idgen.generate("user");          // usr_...
idgen.generate("organization");  // org_...
idgen.generate("uploadSession"); // up_...

idgen.is(value);                 // type guard for a raw id: validates length, alphabet
idgen.is("file", value);         // type guard: validates prefix, length, alphabet
```

`idgen` is a default instance of `IdGenerator`.

### Default prefixes

| Group | Kind: prefix |
| --- | --- |
| Identity and tenancy | user: `usr`, organization: `org`, team: `team`, member: `mem`, workspace: `ws`, project: `prj`, invite: `ivt` |
| Auth | session: `ses`, apiKey: `key`, token: `tok`, device: `dev` |
| Content and storage | file: `f`, folder: `fld`, variant: `var`, uploadSession: `up`, document: `doc`, attachment: `att`, comment: `cmt`, tag: `tag`, link: `lnk` |
| Domains and records | domain: `dom`, record: `rec` |
| Operations and messaging | request: `req`, event: `evt`, job: `job`, task: `tsk`, webhook: `whk`, notification: `ntf`, auditLog: `aud` |
| Billing | customer: `cus`, subscription: `sub`, plan: `pln`, order: `ord`, invoice: `inv`, payment: `pay` |

### Configuration

Every option is optional and falls back to its default.

```ts
import { IdGenerator } from "@xerobi/idgen";

const gen = new IdGenerator({
  prefixes: { org: "org", user: "usr" }, // default: see table above
  length: 21,                            // default: 32
  alphabet: "0123456789abcdef",          // default: 23456789abcdefghijkmnpqrstuvwxyz
  separator: "_",                        // default: "_"
});

gen.generate("org"); // org_...
gen.is("user", id);
```

Passing `prefixes` replaces the default prefix map entirely. Prefixes must be unique within a generator.

To extend the defaults instead of replacing them, spread `DEFAULT_PREFIXES`:

```ts
import { DEFAULT_PREFIXES, IdGenerator } from "@xerobi/idgen";

const gen = new IdGenerator({ prefixes: { ...DEFAULT_PREFIXES, report: "rpt" } });
```

## ULID

`ULIDGenerator` creates Universally Unique Lexicographically Sortable Identifiers (ULIDs). ULIDs are 128-bit identifiers that are lexicographically sortable, making them ideal for databases and distributed systems.

- **Sortable.** ULIDs sort by creation time, making them ideal for indexed databases.
- **Compatible.** 128-bit values, same size as UUIDs.
- **Readable.** 26-character base32 encoding (Crockford's Base32, excluding ambiguous characters).
- **Edge compatible.** Uses only Web Crypto (`crypto.getRandomValues`). Works on Cloudflare Workers, Vercel Edge, Deno, Bun, browsers and Node 18+.

### Quick start

```ts
import { createULIDGenerator, generateULID, ulidgen } from "@xerobi/idgen";

// Simple usage
const ulid = generateULID(); // e.g., "01H5Z7X9W3V2P4R6T8K0M2N4P6"

// With custom timestamp (milliseconds since epoch)
const ulid = generateULID({ time: 1234567890000 });

// Using the default generator
const ulid = ulidgen.generate();

// Create a custom generator
const ulidgen = createULIDGenerator();
const ulid = ulidgen.generate();
```

### Defaults

| Constant | Value | Description |
| --- | --- | --- |
| `ULID_LENGTH` | `26` | Total length in characters |
| `ULID_TIME_LENGTH` | `10` | Time component length |
| `ULID_RANDOM_LENGTH` | `16` | Random component length |
| `ULID_BYTES` | `16` | Total length in bytes (128 bits) |
| `ULID_MAX_TIME` | `2^48 - 1` | Maximum timestamp value |
| `ULID_MIN_TIME` | `0` | Minimum timestamp value |

### Methods

```ts
import { createULIDGenerator } from "@xerobi/idgen";

const ulidgen = createULIDGenerator();

// Generate a ULID
const ulid = ulidgen.generate();

// Generate with custom timestamp
const ulid = ulidgen.generate({ time: Date.now() });

// Generate with full details
const { value, time, random } = ulidgen.generateDetailed();

// Encode from timestamp and randomness
const ulid = ulidgen.encode(timestamp, new Uint8Array(10));

// Decode a ULID
const { value, time, random } = ulidgen.decode(ulid);

// Extract timestamp only
const timestamp = ulidgen.time(ulid);

// Validate a ULID
const valid = ulidgen.is(ulid); // or use the static method: ULIDGenerator.is(ulid)
```

### ULID Structure

A ULID is a 26-character string composed of:

- **Time component (10 chars):** 48-bit timestamp in milliseconds since epoch, encoded in base32
- **Random component (16 chars):** 80 bits of cryptographically secure randomness, encoded in base32

The base32 alphabet used is Crockford's Base32, which excludes ambiguous characters (I, L, O, U) to prevent confusion.

### Sorting

ULIDs are lexicographically sortable by creation time:

```ts
const ulid1 = generateULID({ time: 1000 }); // "0000000000" + random...
const ulid2 = generateULID({ time: 2000 }); // "0000000001" + random...
const ulid3 = generateULID({ time: 3000 }); // "0000000002" + random...

// Sorts correctly
[ulid3, ulid1, ulid2].sort(); // [ulid1, ulid2, ulid3]
```

### Custom Random Generator

For testing or special environments, you can provide a custom random byte generator:

```ts
import { createULIDGenerator } from "@xerobi/idgen";

let counter = 0;
const ulidgen = createULIDGenerator({
  random: () => {
    const bytes = new Uint8Array(10);
    for (let i = 0; i < 10; i++) {
      bytes[i] = counter++ % 256;
    }
    return bytes;
  }
});

const ulid = ulidgen.generate(); // Predictable ULID for testing
```

### Comparison with UUID

| Feature | ULID | UUID v4 | UUID v7 |
| --- | --- | --- | --- |
| Sortable | ✅ Yes | ❌ No | ✅ Yes |
| Length | 26 chars | 36 chars | 36 chars |
| Encoding | Base32 | Hex | Hex |
| Timestamp | ✅ 48-bit | ❌ No | ✅ 48-bit |
| Randomness | 80 bits | 122 bits | 74 bits |
| Case-sensitive | ❌ No (uppercase) | ❌ No (lowercase) | ❌ No (lowercase) |
| Ambiguous chars | ❌ No | ❌ No | ❌ No |

### Use Cases

ULIDs are ideal for:

- **Database primary keys:** Sortable, compact, and URL-safe
- **Distributed systems:** Unique across nodes without coordination
- **Logging:** Sortable timestamps built-in
- **URLs:** Shorter than UUIDs, no special characters
- **Time-series data:** Natural ordering by creation time

### Security Notes

- **Randomness:** Uses `crypto.getRandomValues` for cryptographically secure randomness
- **Collision resistance:** 80 bits of randomness provides excellent collision resistance
- **Predictability:** ULIDs are not predictable; the random component prevents enumeration
- **No secrets:** ULIDs do not contain any secret information


```ts
import { UUID_NAMESPACES, UuidGenerator, uuidgen } from "@xerobi/idgen";

uuidgen.generate();                              // v7 by default
uuidgen.v1();                                    // timestamp + node
uuidgen.v3("example.com", UUID_NAMESPACES.DNS);  // name based, MD5
uuidgen.v4();                                    // random
uuidgen.v5("example.com", UUID_NAMESPACES.DNS);  // name based, SHA-1
uuidgen.v6();                                    // reordered timestamp
uuidgen.v7();                                    // Unix-epoch timestamp + random

uuidgen.v1ToV6(id);                              // convert between v1 and v6
uuidgen.v6ToV1(id);

uuidgen.is(value);                               // type guard, any version
uuidgen.is(value, 4);                            // type guard, specific version
uuidgen.versionOf(id);
uuidgen.strip(id);                               // remove hyphens: 32 hex characters
uuidgen.hyphenate(hex);                          // restore hyphens: 8-4-4-4-12
uuidgen.toBytes(id);                             // 16 bytes
uuidgen.fromBytes(bytes);
```

Change the version used by `generate()`:

```ts
const gen = new UuidGenerator({ version: 4 }); // 1, 4, 6 or 7
gen.generate();
```

### Time ranges and options

- **v1 and v6** hold a 60-bit timestamp, which covers 1582-10-15 to the year 5236. **v7** holds 48 bits of Unix milliseconds. An explicit `msecs` outside the range throws a `RangeError` instead of silently wrapping around.
- Per-call options (`Version1Options`, `Version4Options`, `Version6Options`, `Version7Options`) let you supply `random`, `rng`, `msecs`, `nsecs`, `clockseq`, `node` and `seq` for deterministic output. `random` and `rng` must provide at least 16 bytes; the array you pass is never modified.
- v1, v6 and v7 share per-process state so IDs created in the same millisecond stay unique and v7 stays strictly increasing, even if the clock goes backwards.
- `v3` and `v5` hash the UTF-8 bytes of the name. A string containing an unpaired surrogate throws a `TypeError` rather than being silently altered.

### Without hyphens

Set `hyphens: false` to get 32 hex characters instead of the 8-4-4-4-12 form. The default is `true`.

```ts
const compact = new UuidGenerator({ hyphens: false });

compact.generate();   // 32 hex characters, v7
compact.v4();         // 32 hex characters
compact.is(value);    // accepts only the 32-character form
```

- The option applies to every UUID the generator returns, including `v1ToV6`, `v6ToV1` and `fromBytes`.
- Its `versionOf`, `toBytes`, `strip`, `v1ToV6`, `v6ToV1` and the `v3`/`v5` namespace accept either form.
- `hyphenate()` always returns the hyphenated form.
- Returned values are typed as `string` rather than `Uuid`.
- The `UUID_NIL`, `UUID_MAX` and `UUID_NAMESPACES` constants stay hyphenated.

To convert a single value, use `strip()` and `hyphenate()` on any generator.

`UUID_NIL`, `UUID_MAX` and `UUID_NAMESPACES` (`DNS`, `URL`, `OID`, `X500`) are exported as constants. Versions 2 and 8 are not supported.

## No dependencies

`@xerobi/idgen` has no runtime dependencies. Everything it needs is implemented in the package: random strings (a port of nanoid's unbiased algorithm), every UUID version including the MD5 and SHA-1 used by v3 and v5, and the SHA3-512 used by CUID2. Output is checked against the reference implementations and published test vectors (RFC 9562, `uuid`, `nanoid`, `@paralleldrive/cuid2`) and against `node:crypto` in the test suite. The only API used at runtime is Web Crypto (`globalThis.crypto`), so it runs unchanged in browsers, Bun, Deno, Node 20+ and edge runtimes.

## Snowflake IDs

64-bit, roughly time-ordered integers in the style of Twitter and Discord. They are compact, sort by creation time, and fit in a database `BIGINT`.

```
| 1 bit unused | 41 bits timestamp | 10 bits node id | 12 bits sequence |
```

```ts
import { createSnowflakeGenerator, isSnowflake } from "@xerobi/idgen";

const snowflakes = createSnowflakeGenerator({ nodeId: 7 });

const id = snowflakes.generate();     // "1823749284723712000" (decimal string)
snowflakes.generateBigInt();          // 1823749284723712001n
snowflakes.decode(id);                // { id, timestamp, date, nodeId: 7, sequence: 0 }
snowflakes.time(id);                  // Unix milliseconds
isSnowflake(id);                      // true
```

- **Strings by default.** A 64-bit value does not fit in a JavaScript `number`; `JSON.parse` would silently corrupt it. Use `generate()` (decimal string) or `generateBigInt()`.
- **Node id.** 0 to 1023. Two generators running at the same time must not share one, or they can produce the same ID. If you omit `nodeId` a random one is picked, which is fine for development but not a guarantee in production. The default `snowflakegen` instance always uses a random node id.
- **Epoch.** Timestamps count from Twitter's epoch (2010-11-04) by default, good for about 69 years. Pass `epoch` (Unix milliseconds) to change it; `decode` uses the generator's epoch.
- **Throughput.** Up to 4096 IDs per millisecond per node. When the sequence runs out the generator waits for the next millisecond.
- **Clock safety.** If the clock moves backwards by up to `maxClockDrift` ms (default 5) the generator keeps issuing IDs from the last timestamp. Larger jumps throw instead of risking duplicates.
- **Testing.** Pass `now: () => number` to control the clock.

Snowflakes are ordered but **predictable** (they reveal creation time and volume). Do not use them as secrets or unguessable tokens.

## CUID2

Collision-resistant, URL-safe, **unsortable** IDs. CUID2 hashes time, a counter, a host fingerprint and random salt with SHA3-512, so the output reveals nothing about creation time or ordering. This follows the reference algorithm of [`@paralleldrive/cuid2`](https://github.com/paralleldrive/cuid2) and is verified against its output.

```ts
import { createCuidGenerator, generateCuid, isCuid } from "@xerobi/idgen";

generateCuid();                              // "tz4a98xxat96iws9zmbrgj3a" (24 chars)

const cuids = createCuidGenerator({ length: 10 });
cuids.generate();                            // "gstslz1iu1"
isCuid("tz4a98xxat96iws9zmbrgj3a");          // true
```

- **Length** is 2 to 32 characters (default 24). IDs always start with a lowercase letter and contain only `a-z` and `0-9`.
- **Randomness** comes from `crypto.getRandomValues`. A custom `random: () => number` (in `[0, 1)`) is accepted for tests; values outside that range throw.
- **No dependencies.** SHA3-512 is implemented in the package, so generation stays synchronous and edge compatible.
- **Testing.** Pass `now`, `random`, `counter` and `fingerprint` for deterministic output.

`isCuid` checks the shape only; because the hash is opaque, an ID cannot be proven to have come from a CUID2 generator.

## OTP

`OTPGenerator` creates short-lived one-time passcodes (login codes, email and phone verification, password reset, 2FA fallbacks) and verifies them safely.

- **Edge compatible.** Uses only Web Crypto (`crypto.subtle`, `crypto.getRandomValues`) and `TextEncoder`. No Node built-ins, no `Buffer`, no timers. Runs on Cloudflare Workers, Vercel Edge, Deno, Bun, browsers and Node 18+.
- **Hashed at rest.** Only an HMAC-SHA256 of the code is stored. The plaintext is returned once, from `generate()`.
- **Unbiased.** Characters are drawn from the CSPRNG with rejection sampling, so every character is equally likely.
- **Single use**, with a TTL and an attempt limit.
- **Pluggable storage.** In-memory by default; bring KV, D1, Durable Objects, Redis or anything else through a three-method adapter.

### Quick start

```ts
import { createOTPGenerator } from "@xerobi/idgen";

const otp = createOTPGenerator({
  salt: env.OTP_SECRET, // required, at least 16 characters
});

// 1. Issue a code and send it to the user (email, SMS, ...)
const { code, expiresAt } = await otp.generate("user@example.com");

// 2. Later, check what the user typed
const result = await otp.verify("user@example.com", input);

if (result.valid) {
  // success: the code is already consumed
} else {
  switch (result.reason) {
    case "mismatch":          // wrong code, attempts left
    case "too_many_attempts": // locked out, code deleted
    case "expired":
    case "not_found":         // never issued, already used, revoked or expired
  }
}
```

The `identifier` is the storage key. Use something that names both the person and the purpose, for example `login:user@example.com` or `reset:usr_123`, so different flows never overwrite each other.

### Defaults

Every option is optional.

| Option | Default | Where to set it |
| --- | --- | --- |
| `length` | `6` | `defaultLength` / `generate()` |
| `algorithm` | `"numeric"` | `defaultAlgorithm` / `generate()` |
| `ttl` | `5 * 60 * 1000` (5 minutes) | `defaultTTL` / `generate()` |
| `maxAttempts` | `5` | `defaultMaxAttempts` / `generate()` |
| `storage` | `new MemoryStorage()` | generator config |
| `salt` | none, **required** | generator config |

The same values are exported as `OTP_DEFAULTS`. Per-call options always win over generator defaults.

### Configuration

```ts
import { OTPGenerator } from "@xerobi/idgen";

const otp = new OTPGenerator({
  salt: env.OTP_SECRET,
  storage: myStorage,
  defaultLength: 6,
  defaultAlgorithm: "numeric",
  defaultTTL: 10 * 60 * 1000,
  defaultMaxAttempts: 3,
});
```

The constructor validates everything and throws on a bad value: a salt shorter than 16 characters, a non-positive TTL, a non-integer or non-positive `defaultMaxAttempts`, a length outside `1..128`, or an unknown algorithm.

### Generating

```ts
await otp.generate("login:ana@example.com");                         // 6 digits
await otp.generate("login:ana@example.com", { length: 8 });          // 8 digits
await otp.generate("reset:usr_1", { algorithm: "alphanumeric", length: 10 });
await otp.generate("verify:+8801700000000", { ttl: 2 * 60 * 1000 }); // 2 minutes
await otp.generate("login:ana@example.com", { maxAttempts: 3 });
await otp.generate("login:ana@example.com", { charset: "ABCDEFGHJKMNPQRSTUVWXYZ23456789" });
await otp.generate("login:ana@example.com", { metadata: { purpose: "login", channel: "email" } });
```

`generate()` returns `{ code, expiresAt }` (`expiresAt` is a Unix timestamp in milliseconds). Generating again for the same identifier **replaces** the previous code, so an older code stops working.

| Algorithm | Characters |
| --- | --- |
| `numeric` | `0-9` |
| `alphabetic` | `A-Z`, `a-z` |
| `alphanumeric` | `0-9`, `A-Z`, `a-z` |
| `hex` | `0-9`, `a-f` |

The presets are exported as `OTP_CHARSETS`.

`generate()` options:

| Option | Type | Notes |
| --- | --- | --- |
| `length` | `number` | Integer, `1` to `128` (`OTP_MAX_LENGTH`) |
| `algorithm` | `OTPAlgorithm` | Ignored when `charset` is set |
| `charset` | `string` | 2 to 65,536 unique characters; counted by code point, so emoji work |
| `ttl` | `number` | Milliseconds, greater than 0 |
| `maxAttempts` | `number` | Integer, at least 1 |
| `metadata` | `Record<string, unknown>` | Stored in the record and returned by `verify()`. Do not put secrets in it. |

Custom charsets must not contain duplicates, because duplicates would make some characters more likely than others.

### Verifying

```ts
const result = await otp.verify("login:ana@example.com", input);
// { valid: true,  record }
// { valid: false, reason: "mismatch" | "too_many_attempts" | "expired" | "not_found", record? }
```

| Result | Meaning | Code afterwards |
| --- | --- | --- |
| `valid: true` | Correct code | Deleted (single use) |
| `reason: "mismatch"` | Wrong code, attempts remain | Kept, `attempts` incremented |
| `reason: "too_many_attempts"` | The `maxAttempts`-th wrong code | Deleted |
| `reason: "expired"` | Past `expiresAt` | Deleted |
| `reason: "not_found"` | Never issued, used, revoked, locked out, or removed by the store after its TTL | n/a |

`maxAttempts` is the number of **wrong** codes allowed. With `maxAttempts: 3`, two wrong guesses followed by the right code succeeds; a third wrong guess locks the code out and deletes it, and the right code then returns `not_found`.

Return a generic message to end users ("That code is invalid or has expired"). The distinct reasons are for your logs, rate limiting and UI hints.

### Other methods

```ts
await otp.has("login:ana@example.com");    // true if an unexpired code exists
await otp.revoke("login:ana@example.com"); // delete the active code, never throws
```

### Storage adapters

```ts
interface StorageAdapter {
  set(key: string, record: OTPRecord, ttlMs: number): Promise<void>;
  get(key: string): Promise<OTPRecord | null>;
  delete(key: string): Promise<void>;
}
```

Rules for adapters:

- `get()` returns `null` for missing records. Returning an expired record is safe, since the generator also checks `record.expiresAt`, but removing it is better.
- `ttlMs` is a hint for automatic expiry. `record.expiresAt` is the source of truth.
- Return a copy or a freshly parsed object. `verify()` mutates the record it receives.

`MemoryStorage` is the default. It lives in the memory of one process or isolate, which makes it right for tests and single-instance servers, and wrong for serverless and edge in production, where each isolate has its own copy.

#### Cloudflare KV

KV rejects an `expirationTtl` below 60 seconds, so clamp it. Correctness does not depend on it because `expiresAt` is checked on read.

```ts
import type { OTPRecord, StorageAdapter } from "@xerobi/idgen";

export class KVStorage implements StorageAdapter {
  constructor(private kv: KVNamespace, private prefix = "otp:") {}

  async set(key: string, record: OTPRecord, ttlMs: number) {
    await this.kv.put(this.prefix + key, JSON.stringify(record), {
      expirationTtl: Math.max(60, Math.ceil(ttlMs / 1000)),
    });
  }

  async get(key: string) {
    return this.kv.get<OTPRecord>(this.prefix + key, "json");
  }

  async delete(key: string) {
    await this.kv.delete(this.prefix + key);
  }
}
```

KV is eventually consistent across locations, so a fast attacker can occasionally get a few extra guesses. Use D1 or a Durable Object when the attempt limit must be exact.

#### Cloudflare D1

```sql
CREATE TABLE otp (
  key        TEXT PRIMARY KEY,
  record     TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX otp_expires_at ON otp (expires_at);
```

```ts
import type { OTPRecord, StorageAdapter } from "@xerobi/idgen";

export class D1Storage implements StorageAdapter {
  constructor(private db: D1Database) {}

  async set(key: string, record: OTPRecord, _ttlMs: number) {
    await this.db
      .prepare(
        `INSERT INTO otp (key, record, expires_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET record = excluded.record, expires_at = excluded.expires_at`,
      )
      .bind(key, JSON.stringify(record), record.expiresAt)
      .run();
  }

  async get(key: string) {
    const row = await this.db
      .prepare("SELECT record, expires_at FROM otp WHERE key = ?1")
      .bind(key)
      .first<{ record: string; expires_at: number }>();

    if (!row) return null;
    if (row.expires_at < Date.now()) {
      await this.delete(key);
      return null;
    }
    return JSON.parse(row.record) as OTPRecord;
  }

  async delete(key: string) {
    await this.db.prepare("DELETE FROM otp WHERE key = ?1").bind(key).run();
  }
}
```

Purge old rows now and then, for example from a cron trigger: `DELETE FROM otp WHERE expires_at < ?1`.

### Security notes

- **Salt.** It is the HMAC key. Keep it in a secret binding (`wrangler secret put OTP_SECRET`), never in source control, and use a long random value. Rotating it invalidates every code in flight, which is fine given the short TTL.
- **Rate limit issuing.** `maxAttempts` limits guesses against one code, not how many codes someone can request. Rate limit `generate()` per identifier and per IP, otherwise you can be used to spam a mailbox or burn SMS credit.
- **Length versus attempts.** A 6-digit code has 1,000,000 values. With 5 attempts and a 5-minute TTL, the chance of a blind guess is 5 in 1,000,000. Raise the length or lower `maxAttempts` for sensitive flows.
- **Comparison.** Hashes are compared in constant time.
- **Concurrency.** Verification reads, updates and writes the attempt counter. Two simultaneous guesses on a non-atomic store can both count as one attempt. Use an atomic store when that matters.
- **Delivery.** The code is only as safe as the channel that carries it. Do not log plaintext codes.
- **Time.** Expiry uses `Date.now()` of the machine running the code.

### Testing

Use `MemoryStorage` and read the code from `generate()`:

```ts
const otp = createOTPGenerator({ salt: "test-secret-salt-at-least-16" });
const { code } = await otp.generate("user-1");
expect((await otp.verify("user-1", code)).valid).toBe(true);
```

## Development

```sh
bun install
bun test
bun run build
```

### Fuzz tests

`test/fuzz.test.ts` uses [fast-check](https://fast-check.dev) to throw arbitrary input at every generator and validator: round trips must be lossless, `is*` functions must never throw, and everything generated must validate. It also checks the built-in SHA3-512 against `node:crypto`.

```sh
bun run test:fuzz                         # 20,000 runs per property
FUZZ_RUNS=500 bun test test/fuzz.test.ts  # the default, also run by `bun test`
FUZZ_SEED=123456 bun test test/fuzz.test.ts  # replay a failure (seed is in the failure message)
```

## Releasing

1. Bump the version (choose one):
   ```sh
   npm version patch   # or minor / major
   ```
   or manually update `version` in `package.json`.

2. Push the commit **and** the tag:
   ```sh
   git push --follow-tags
   ```

3. Create the GitHub Release:
   ```sh
   gh release create v0.3.0 --generate-notes
   ```
   (replace `v0.3.0` with the actual version)

4. The `Publish` workflow will then publish the package to both:
   - **npm** using trusted publishing (OIDC) with provenance
   - **GitHub Packages** using the GitHub Packages registry

### GitHub Packages Setup

To use the package from GitHub Packages, configure npm:

```sh
npm config set @xerobi:registry=https://npm.pkg.github.com
```

And authenticate with a GitHub personal access token (with `read:packages` scope):

```sh
npm config set //npm.pkg.github.com/:_authToken=YOUR_GITHUB_TOKEN
```

Then install:

```sh
npm install @xerobi/idgen
```