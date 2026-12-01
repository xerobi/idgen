# @xerobi/idgen

Prefixed, URL-safe, unambiguous random IDs — plus a full UUID generator covering every version supported by [`uuid`](https://www.npmjs.com/package/uuid).

- Default alphabet: lowercase letters + digits, excluding ambiguous characters (`0`, `1`, `l`, `o`)
- Default length: 32 characters of entropy after the prefix
- Fully typed, ESM-only, zero-config defaults
- Supports prefix-less (pure random) IDs

## Install

```sh
bun add @xerobi/idgen
```

## Quick start

```ts
import { idgen } from "@xerobi/idgen";

idgen.generate("file");          // → "f_7k3m9x2p..."
idgen.generate("user");          // → "usr_a8f2..."
idgen.generate("organization");  // → "org_..."
idgen.generate("uploadSession"); // → "up_..."

idgen.is("file", value);         // type guard — checks prefix, length & alphabet
```

`idgen` is a ready-to-use instance of `IdGenerator`.

### Prefix-less IDs

```ts
// Pure random ID (no prefix, no separator)
idgen.generateRandom();          // → "7k3m9x2p..."

idgen.isRandom(value);           // type guard for prefix-less IDs
```

You can also register a kind with an empty prefix:

```ts
import { DEFAULT_PREFIXES, IdGenerator } from "@xerobi/idgen";

const gen = new IdGenerator({
  prefixes: { ...DEFAULT_PREFIXES, raw: "" },
});

gen.generate("raw");             // → "7k3m9x2p..."  (no prefix)
gen.is("raw", id);               // true
```

### Default prefixes

| Group | Kind → prefix |
| --- | --- |
| Identity & tenancy | `user` → `usr`, `organization` → `org`, `team` → `team`, `member` → `mem`, `workspace` → `ws`, `project` → `prj`, `invite` → `ivt` |
| Auth | `session` → `ses`, `apiKey` → `key`, `token` → `tok`, `device` → `dev` |
| Content & storage | `file` → `f`, `folder` → `fld`, `variant` → `var`, `uploadSession` → `up`, `document` → `doc`, `attachment` → `att`, `comment` → `cmt`, `tag` → `tag`, `link` → `lnk` |
| Domains & records | `domain` → `dom`, `record` → `rec` |
| Operations & messaging | `request` → `req`, `event` → `evt`, `job` → `job`, `task` → `tsk`, `webhook` → `whk`, `notification` → `ntf`, `auditLog` → `aud` |
| Billing | `customer` → `cus`, `subscription` → `sub`, `plan` → `pln`, `order` → `ord`, `invoice` → `inv`, `payment` → `pay` |

### Configuration

All options are optional.

```ts
import { IdGenerator } from "@xerobi/idgen";

const gen = new IdGenerator({
  prefixes: { org: "org", user: "usr" }, // replaces defaults
  length: 21,                            // default: 32
  alphabet: "0123456789abcdef",          // default: 23456789abcdefghijkmnpqrstuvwxyz
  separator: "_",                        // default: "_"  (use "" for none)
});

gen.generate("org"); // → "org_..."
gen.is("user", id);
```

To **extend** the defaults instead of replacing them:

```ts
import { DEFAULT_PREFIXES, IdGenerator } from "@xerobi/idgen";

const gen = new IdGenerator({
  prefixes: { ...DEFAULT_PREFIXES, report: "rpt" },
});
```

Empty prefixes are allowed and produce pure random IDs (separator is automatically omitted).

## UUIDs

`uuidgen` is a default instance of `UuidGenerator`.  
`generate()` returns a **v7** UUID (time-ordered, index-friendly) by default.

```ts
import { UUID_NAMESPACES, UuidGenerator, uuidgen } from "@xerobi/idgen";

uuidgen.generate();                              // v7 by default
uuidgen.v1();                                    // timestamp + node
uuidgen.v3("example.com", UUID_NAMESPACES.DNS);  // name-based (MD5)
uuidgen.v4();                                    // random
uuidgen.v5("example.com", UUID_NAMESPACES.DNS);  // name-based (SHA-1)
uuidgen.v6();                                    // reordered timestamp
uuidgen.v7();                                    // Unix-epoch timestamp + random

uuidgen.v1ToV6(id);
uuidgen.v6ToV1(id);

uuidgen.is(value);           // any version
uuidgen.is(value, 4);        // specific version
uuidgen.versionOf(id);
uuidgen.toBytes(id);         // Uint8Array (16 bytes)
uuidgen.fromBytes(bytes);
```

Change the default version used by `generate()`:

```ts
const gen = new UuidGenerator({ version: 4 }); // 1 | 4 | 6 | 7
gen.generate();
```

Exported constants: `UUID_NIL`, `UUID_MAX`, and `UUID_NAMESPACES` (`DNS`, `URL`, `OID`, `X500`).

> Versions 2 and 8 are not provided by the `uuid` package and are not supported.

## Development

```sh
bun install
bun test
bun run build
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
   gh release create v0.1.1 --generate-notes
   ```
   (replace `v0.1.1` with the actual version)

4. The `Publish` workflow will then publish the package to npm using trusted publishing (OIDC) with provenance.