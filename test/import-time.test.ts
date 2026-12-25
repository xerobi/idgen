// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

import { expect, test } from "bun:test";

// Cloudflare Workers forbid random values, timers and I/O in global scope, and the package builds its default
// generators when it is imported. Importing must therefore not touch crypto.
test("importing the package draws no random values", async () => {
  const proc = Bun.spawn(
    [
      process.execPath,
      "-e",
      `globalThis.crypto.getRandomValues = () => { throw new Error("random used at import"); };
       await import(${JSON.stringify(new URL("../src/index.ts", import.meta.url).pathname)});
       console.log("ok");`,
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  expect(err).toBe("");
  expect(out.trim()).toBe("ok");
});
