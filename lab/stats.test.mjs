import assert from 'node:assert/strict';
import test from 'node:test';
import { growth, median, pValue, ratio, rng, shuffle, signedRank, typical } from './stats.mjs';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
/** Roughly normal noise. */
const noise = r => { let s = -6; for (let i = 0; i < 12; i++) s += r(); return s; };

test('signed-rank distribution matches counting every sign pattern', () => {
  for (const n of [1, 4, 9]) {
    const count = new Array((n * (n + 1)) / 2 + 1).fill(0);
    for (let m = 0; m < 2 ** n; m++) { let w = 0; for (let i = 0; i < n; i++) if (m & (1 << i)) w += i + 1; count[w]++; }
    signedRank(n).forEach((p, w) => near(p, count[w] / 2 ** n));
  }
});
test('published critical values: n = 8 rejects at 3, n = 10 at 8 (two-sided 5%)', () => {
  const tail = (n, k) => 2 * signedRank(n).slice(0, k + 1).reduce((a, b) => a + b, 0);
  assert.ok(tail(8, 3) <= 0.05 && tail(8, 4) > 0.05); assert.ok(tail(10, 8) <= 0.05 && tail(10, 9) > 0.05);
});
test('the interval covers the truth as often as it says', () => {
  const r = rng(7); let hit = 0; const N = 4000;
  // skewed around the median on purpose would break symmetry, so: symmetric noise with a few heavy outliers
  for (let i = 0; i < N; i++) { const t = typical(Array.from({ length: 8 }, () => 3 + noise(r) * (r() < 0.1 ? 10 : 1))); if (t.low <= 3 && 3 <= t.high) hit++; }
  assert.ok(hit / N > 0.95 && hit / N < 0.975, `covered ${hit / N}`);
});
test('two equal programs are called different in at most 5% of the experiments', () => {
  const r = rng(11); let wrong = 0; const N = 4000;
  for (let i = 0; i < N; i++) { const run = () => Array.from({ length: 8 }, () => Math.exp(noise(r) * 0.3)); if (ratio(run(), run()).p <= 0.05) wrong++; }
  assert.ok(wrong / N < 0.055, `wrong ${wrong / N}`);
});
test('a ratio is symmetric, and one broken block cannot move it far', () => {
  const b = [10, 11, 9, 10, 12, 10, 9, 11], a = b.map(x => x * 4);
  near(ratio(a, b).times, 4); near(ratio(b, a).times, 0.25); near(ratio(a, b).p, 2 / 256);
  near(ratio([4000, ...a.slice(1)], b).times, 4, 0.01);
});
test('too few blocks give no interval instead of a wrong one', () => { assert.equal(typical([1, 2, 3, 4, 5]).low, null); assert.notEqual(typical([1, 2, 3, 4, 5, 6]).low, null); });
test('ties and zeros', () => { near(pValue([0, 0]), 1); near(pValue([1, 1, 1, 1, 1, 1]), 2 / 64); near(pValue([1, -1]), 1); });
test('growth recognises constant, linear and quadratic', () => { const s = [1, 3, 10, 30]; near(growth(s, s.map(() => 5)), 0); near(growth(s, s.map(x => 2 * x)), 1); near(growth(s, s.map(x => x * x)), 2); });
test('shuffle is repeatable and keeps everything', () => { assert.deepEqual(shuffle([1, 2, 3, 4], rng(3)), shuffle([1, 2, 3, 4], rng(3))); assert.deepEqual(shuffle([1, 2, 3, 4], rng(3)).sort(), [1, 2, 3, 4]); near(median([4, 1, 3, 2]), 2.5); });
