// Harbor Lights Cup — a tiny seeded RNG, so a staged screenshot and a
// live match can both be reproduced from one number. Nothing here reads
// Math.random: every dice roll in the game comes through this file.

export function makeRng(seed) {
  let a = seed >>> 0;
  return {
    // Next float in [0, 1).
    next() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    // Float in [min, max).
    range(min, max) {
      return min + this.next() * (max - min);
    },
    // Integer in [min, max] inclusive.
    int(min, max) {
      return min + Math.floor(this.next() * (max - min + 1));
    },
    // One element of an array.
    pick(list) {
      return list[Math.floor(this.next() * list.length)];
    },
    // True with probability p.
    chance(p) {
      return this.next() < p;
    },
  };
}
