# @xerobi/idgen

Prefixed, URL-safe, unambiguous random IDs, plus a UUID generator covering every version supported by [`uuid`](https://www.npmjs.com/package/uuid).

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

## UUIDs

`uuidgen` is a default instance of `UuidGenerator`. `generate()` returns a v7 UUID (time-ordered, index friendly) by default.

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
uuidgen.toBytes(id);                             // 16 bytes
uuidgen.fromBytes(bytes);
```

Change the version used by `generate()`:

```ts
const gen = new UuidGenerator({ version: 4 }); // 1, 4, 6 or 7
gen.generate();
```

`UUID_NIL`, `UUID_MAX` and `UUID_NAMESPACES` (`DNS`, `URL`, `OID`, `X500`) are exported as constants. Versions 2 and 8 are not provided by the `uuid` package and are not supported.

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