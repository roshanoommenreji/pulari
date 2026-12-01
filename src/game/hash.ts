/** A small deterministic hash of an integer to [0, 1). Pure; used for seeded star and dart positions. */
export function hash01(n: number): number {
  let x = (Math.imul(Math.trunc(n) | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  return x / 4294967296;
}
