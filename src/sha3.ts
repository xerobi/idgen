// Copyright (c) 2026 Xerobi Labs (https://xerobi.com)
// SPDX-License-Identifier: MIT
// Author: Anis Afifi

// Minimal, dependency-free SHA3-512 (FIPS 202).
//
// CUIDv2 hashes with SHA3-512. Web Crypto has no SHA3 and its digest API is
// async, so this implements Keccak-f[1600] directly using 32-bit word pairs. It is
// internal (not exported from the package) and exists only to keep `cuid`
// synchronous and edge compatible.

/** SHA3-512 rate in bytes: (1600 - 2 * 512) / 8. */
const RATE = 72;

/** Digest size in bytes. */
export const SHA3_512_BYTES = 64;

/** Round constants for iota, generated from the spec's degree-8 LFSR. */
const ROUND_CONSTANTS: readonly bigint[] = (() => {
  // lfsr[t] is the spec's rc(t) bit; the sequence repeats every 255 steps.
  const lfsr: number[] = [];
  let state = 1;
  for (let t = 0; t < 255; t++) {
    lfsr.push(state & 1);
    state <<= 1;
    if (state & 0x100) state ^= 0x171;
  }

  const constants: bigint[] = [];
  for (let round = 0; round < 24; round++) {
    let rc = 0n;
    for (let j = 0; j <= 6; j++) {
      if (lfsr[(j + 7 * round) % 255]) rc |= 1n << BigInt((1 << j) - 1);
    }
    constants.push(rc);
  }
  return constants;
})();

/** Rotation offsets for rho, indexed by x + 5 * y. */
const ROTATIONS: readonly number[] = (() => {
  const offsets = new Array<number>(25).fill(0);
  let x = 1;
  let y = 0;
  for (let t = 0; t < 24; t++) {
    offsets[x + 5 * y] = (((t + 1) * (t + 2)) / 2) % 64;
    [x, y] = [y, (2 * x + 3 * y) % 5];
  }
  return offsets;
})();

/** Round constants split into 32-bit halves for the fast permutation. */
const RC_LO = Uint32Array.from(ROUND_CONSTANTS, (rc) => Number(rc & 0xffffffffn));
const RC_HI = Uint32Array.from(ROUND_CONSTANTS, (rc) => Number(rc >> 32n));

// Scratch space reused across calls. Safe because hashing is synchronous.
const cLo = new Uint32Array(5);
const cHi = new Uint32Array(5);
const bLo = new Uint32Array(25);
const bHi = new Uint32Array(25);

/**
 * Keccak-f[1600] on 25 lanes stored as 32-bit halves: lane i is
 * (state[2 * i] = low word, state[2 * i + 1] = high word).
 */
function keccakF(state: Uint32Array): void {
  for (let round = 0; round < 24; round++) {
    // theta
    for (let x = 0; x < 5; x++) {
      cLo[x] = state[2 * x]! ^ state[2 * (x + 5)]! ^ state[2 * (x + 10)]! ^ state[2 * (x + 15)]! ^ state[2 * (x + 20)]!;
      cHi[x] =
        state[2 * x + 1]! ^ state[2 * (x + 5) + 1]! ^ state[2 * (x + 10) + 1]! ^ state[2 * (x + 15) + 1]! ^ state[2 * (x + 20) + 1]!;
    }
    for (let x = 0; x < 5; x++) {
      const nLo = cLo[(x + 1) % 5]!;
      const nHi = cHi[(x + 1) % 5]!;
      // D[x] = C[x - 1] ^ rotl(C[x + 1], 1)
      const dLo = cLo[(x + 4) % 5]! ^ ((nLo << 1) | (nHi >>> 31));
      const dHi = cHi[(x + 4) % 5]! ^ ((nHi << 1) | (nLo >>> 31));
      for (let y = 0; y < 25; y += 5) {
        state[2 * (x + y)] = state[2 * (x + y)]! ^ dLo;
        state[2 * (x + y) + 1] = state[2 * (x + y) + 1]! ^ dHi;
      }
    }

    // rho and pi
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        const src = x + 5 * y;
        const dst = y + 5 * ((2 * x + 3 * y) % 5);
        const lo = state[2 * src]!;
        const hi = state[2 * src + 1]!;
        const n = ROTATIONS[src]!;
        if (n === 0) {
          bLo[dst] = lo;
          bHi[dst] = hi;
        } else if (n < 32) {
          bLo[dst] = (lo << n) | (hi >>> (32 - n));
          bHi[dst] = (hi << n) | (lo >>> (32 - n));
        } else if (n === 32) {
          bLo[dst] = hi;
          bHi[dst] = lo;
        } else {
          const m = n - 32;
          bLo[dst] = (hi << m) | (lo >>> (32 - m));
          bHi[dst] = (lo << m) | (hi >>> (32 - m));
        }
      }
    }

    // chi
    for (let y = 0; y < 25; y += 5) {
      for (let x = 0; x < 5; x++) {
        const i = x + y;
        const j = ((x + 1) % 5) + y;
        const k = ((x + 2) % 5) + y;
        state[2 * i] = bLo[i]! ^ (~bLo[j]! & bLo[k]!);
        state[2 * i + 1] = bHi[i]! ^ (~bHi[j]! & bHi[k]!);
      }
    }

    // iota
    state[0] = state[0]! ^ RC_LO[round]!;
    state[1] = state[1]! ^ RC_HI[round]!;
  }
}

/** SHA3-512 of `data` (64 bytes). */
export function sha3_512(data: Uint8Array): Uint8Array {
  const state = new Uint32Array(50);

  // Pad: append 0x06, zero fill, set the top bit of the last rate byte (0x80).
  const padded = new Uint8Array(Math.ceil((data.length + 1) / RATE) * RATE);
  padded.set(data);
  padded[data.length] = 0x06;
  padded[padded.length - 1]! |= 0x80;

  // Absorb: lanes are little-endian, so a lane's low word is its first 4 bytes.
  for (let offset = 0; offset < padded.length; offset += RATE) {
    for (let word = 0; word < RATE / 4; word++) {
      const i = offset + word * 4;
      const value = (padded[i]! | (padded[i + 1]! << 8) | (padded[i + 2]! << 16) | (padded[i + 3]! << 24)) >>> 0;
      state[word] = state[word]! ^ value;
    }
    keccakF(state);
  }

  // Squeeze: 64 bytes fit inside a single rate block (72 bytes).
  const out = new Uint8Array(SHA3_512_BYTES);
  for (let i = 0; i < SHA3_512_BYTES; i++) {
    out[i] = (state[i >> 2]! >>> ((i & 3) * 8)) & 0xff;
  }
  return out;
}
