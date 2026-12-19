// Unbiased random string generation from a custom alphabet.
//
// Edge compatible: uses only Web Crypto (`globalThis.crypto`).
//
// Ported from nanoid's `customAlphabet` / `customRandom` (https://github.com/ai/nanoid),
// Copyright 2017 Andrey Sitnik <andrey@sitnik.ru>, MIT License:
//
//   Permission is hereby granted, free of charge, to any person obtaining a copy
//   of this software and associated documentation files (the "Software"), to deal
//   in the Software without restriction, including without limitation the rights
//   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
//   copies of the Software, and to permit persons to whom the Software is
//   furnished to do so, subject to the following conditions:
//
//   The above copyright notice and this permission notice shall be included in
//   all copies or substantial portions of the Software.
//
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
//   SOFTWARE.
//
// Differences from nanoid: the alphabet is split into code points (so characters
// outside the BMP work), and random bytes are requested in chunks because
// `crypto.getRandomValues` refuses more than 65,536 bytes per call.

/** Largest request `crypto.getRandomValues` accepts, in bytes. */
const MAX_RANDOM_BYTES = 65536;

/** Fills `size` bytes from the platform CSPRNG. */
export type RandomBytes = (size: number) => Uint8Array;

const cryptoBytes: RandomBytes = (size) => globalThis.crypto.getRandomValues(new Uint8Array(size));

/**
 * Creates a function returning random strings of `size` characters drawn
 * uniformly from `alphabet`.
 *
 * `byte % alphabet.length` would favour the first characters whenever 256 is
 * not a multiple of the alphabet length. Two cases avoid that bias:
 *
 * - length is a power of two: masking the low bits is already uniform;
 * - otherwise bytes at or above `256 - (256 % length)` are discarded, and the
 *   rest are reduced with `%`, which is then uniform.
 *
 * @param alphabet 2 to 255 distinct characters (or an array of them).
 * @param size     Number of characters in each generated string (a positive integer).
 * @param getRandom Source of random bytes. Defaults to Web Crypto; override in tests.
 */
export function customAlphabet(
  alphabet: string | readonly string[],
  size: number,
  getRandom: RandomBytes = cryptoBytes,
): () => string {
  const chars = [...alphabet];
  const length = chars.length;
  if (length < 2 || length > 255) {
    throw new RangeError("alphabet must contain between 2 and 255 characters.");
  }
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new RangeError("size must be a positive integer.");
  }

  const safeByteCutoff = 256 - (256 % length);

  if (safeByteCutoff === 256) {
    // Power of two: every byte is usable, so one byte per character is enough.
    const mask = length - 1;
    const request = Math.min(size, MAX_RANDOM_BYTES);
    return () => {
      let id = "";
      let count = 0;
      for (;;) {
        const bytes = getRandom(request);
        // Same order as nanoid (last byte first), so equal byte streams give equal output.
        for (let i = request - 1; i >= 0; i--) {
          id += chars[bytes[i]! & mask]!;
          if (++count >= size) return id;
        }
      }
    };
  }

  // Roughly 256 / cutoff bytes are needed per character; ask for 1.6x the
  // expectation so one round almost always suffices.
  const step = Math.min(Math.ceil((1.6 * 256 * size) / safeByteCutoff), MAX_RANDOM_BYTES);
  return () => {
    let id = "";
    let count = 0;
    for (;;) {
      const bytes = getRandom(step);
      for (let i = step - 1; i >= 0; i--) {
        const byte = bytes[i]!;
        if (byte < safeByteCutoff) {
          id += chars[byte % length]!;
          if (++count >= size) return id;
        }
      }
    }
  };
}
