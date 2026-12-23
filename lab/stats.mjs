/**
 * The statistics of the lab. No dependencies, no randomness in the analysis: the same measurements always give
 * the same answer.
 *
 * Every block measures "before" and "after" on the same machine, right after each other. So the unit of analysis is
 * one block, and the quantity is the logarithm of before / after. Nothing here assumes a normal distribution,
 * which timings never have.
 */

export const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Small seeded generator (mulberry32), for the order in which variants run. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffle(xs, random) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * Exact null distribution of the Wilcoxon signed-rank statistic for n pairs: P(W = w), by dynamic programming over
 * the ranks. Each rank is either in the positive sum or not, both with probability one half.
 */
export function signedRank(n) {
  let p = new Float64Array((n * (n + 1)) / 2 + 1); p[0] = 1;
  for (let rank = 1; rank <= n; rank++) {
    const next = new Float64Array(p.length);
    for (let w = 0; w < p.length; w++) next[w] = 0.5 * p[w] + (w >= rank ? 0.5 * p[w - rank] : 0);
    p = next;
  }
  return p;
}

/**
 * Typical value of xs with an exact, distribution-free confidence interval.
 * Estimate: Hodges–Lehmann, the median of all pairwise (Walsh) averages. Interval: the signed-rank test turned around.
 * `level` is what the interval really covers; with fewer than 6 values 95% cannot be reached and low/high are null.
 */
export function typical(xs, wanted = 0.95) {
  const n = xs.length, walsh = [];
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) walsh.push((xs[i] + xs[j]) / 2);
  walsh.sort((a, b) => a - b);
  const p = signedRank(n);
  let k = 0, tail = p[0];
  if (2 * tail > 1 - wanted) return { value: median(walsh), low: null, high: null, level: null };
  while (2 * (tail + p[k + 1]) <= 1 - wanted) tail += p[++k];
  return { value: median(walsh), low: walsh[k], high: walsh[walsh.length - 1 - k], level: 1 - 2 * tail };
}

/** Exact two-sided p-value of "xs are symmetric around zero". Tied sizes share their average rank. */
export function pValue(xs) {
  const kept = xs.filter(x => x !== 0), n = kept.length;
  if (!n) return 1;
  const order = kept.map((x, i) => [Math.abs(x), i]).sort((a, b) => a[0] - b[0]), rank = [];
  for (let i = 0; i < n;) { let j = i; while (j < n && order[j][0] === order[i][0]) j++; for (let k = i; k < j; k++) rank[order[k][1]] = (i + j + 1) / 2; i = j; }
  const w = kept.reduce((s, x, i) => s + (x > 0 ? rank[i] : 0), 0), p = signedRank(n), low = Math.min(w, p.length - 1 - w);
  let tail = 0;
  for (let i = 0; i <= Math.floor(low); i++) tail += p[i];
  return Math.min(1, 2 * tail);
}

/** How many times larger a is than b, from paired measurements. */
export function ratio(a, b) {
  const logs = a.map((x, i) => Math.log(x / b[i])), t = typical(logs), e = x => (x === null ? null : Math.exp(x));
  return { times: e(t.value), low: e(t.low), high: e(t.high), level: t.level, p: pValue(logs) };
}

/** Theil–Sen slope of log y over log x: 0 = the size does not matter, 1 = twice the size takes twice as long. */
export function growth(sizes, ys) {
  const slopes = [];
  for (let i = 0; i < sizes.length; i++) for (let j = i + 1; j < sizes.length; j++) slopes.push(Math.log(ys[j] / ys[i]) / Math.log(sizes[j] / sizes[i]));
  return median(slopes);
}

/** Repeats `once` until its speed has settled: two windows in a row whose medians differ by less than 10%. */
export async function settle(once, { window = 5, max = 60 } = {}) {
  let last = Infinity;
  for (let done = 0; done < max; done += window) {
    const xs = [];
    for (let i = 0; i < window; i++) xs.push(await once());
    const m = median(xs);
    if (Math.abs(m - last) / m < 0.1) return done + window;
    last = m;
  }
  return max;
}
