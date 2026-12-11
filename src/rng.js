// Seeded mission RNG. Each shift attempt gets a new seed so flight paths,
// entries, timings and wave sides vary, while a single run stays deterministic.
export function newMissionSeed() {
  return (Math.random() * 0xffffffff) >>> 0;
}

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  const next = () => {
    a |= 0;
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  next.seed = seed >>> 0;
  next.int = n => Math.floor(next() * n);
  next.pick = arr => arr[next.int(arr.length)];
  next.range = (lo, hi) => lo + next() * (hi - lo);
  next.sign = () => (next() < 0.5 ? 1 : -1);
  next.shuffle = arr => {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = next.int(i + 1);
      const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  };
  return next;
}
