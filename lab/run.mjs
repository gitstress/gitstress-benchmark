/**
 * Measures what each fix is worth on this computer and writes lab/results/<name>.json with every number.
 *
 *   npm run lab                              8 blocks, about 10 minutes
 *   npm run lab -- --blocks 1 --only missing-index    a quick look; too few blocks for an interval
 *   npm run lab -- --name my-server
 *
 * A block is a new process that measures every size with both variants, in random order, right after each other.
 * What disturbs the computer for minutes disturbs both. At the main size the fixed program is measured a second time
 * under the name "control": there the lab must find no difference. The number of blocks is fixed before the start,
 * because stopping when the result looks good makes intervals too narrow.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { growth, median, ratio, rng, shuffle, typical } from './stats.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const FILES = { 'missing-index': 'missing-index.mjs', 'query-per-item': 'query-per-item.mjs', 'sync-crypto': 'sync-crypto/index.mjs', 'lock-fanout': 'lock-fanout/index.mjs' };
const load = async id => (await import(pathToFileURL(path.join(here, 'experiments', FILES[id])).href)).default;
const { values: o } = parseArgs({ options: { blocks: { type: 'string', default: '8' }, only: { type: 'string' }, name: { type: 'string', default: `${process.platform}-${process.arch}` }, seed: { type: 'string', default: '1' }, block: { type: 'string' } } });
const digits = x => Number(x.toPrecision(4));

if (o.block) { // the child process: one block of one experiment
  const x = await load(o.block), random = rng(Number(o.seed)), points = []; let info = {};
  for (const size of shuffle(x.sizes, random)) {
    const ctx = await x.open(size), order = shuffle(size === x.headline ? ['before', 'after', 'control'] : ['before', 'after'], random), point = { size, order };
    for (const v of order) point[v] = digits(await x.measure(ctx, v === 'control' ? 'after' : v));
    info = ctx.info; await x.close(ctx); points.push(point);
  }
  process.send({ points: points.sort((a, b) => a.size - b.size), info }, () => process.exit(0));
} else {
  const blocks = Number(o.blocks), ids = o.only ? o.only.split(',') : Object.keys(FILES), run = String(process.pid);
  if (!Number.isInteger(blocks) || blocks < 1 || ids.some(i => !FILES[i]) || !/^[\w.-]+$/.test(o.name)) { console.error(`usage: run.mjs [--blocks n] [--only ${Object.keys(FILES).join(',')}] [--name name]`); process.exit(2); }
  const oneBlock = (id, seed) => new Promise((ok, no) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--block', id, '--seed', String(seed)], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'], env: { ...process.env, LAB_RUN: run } });
    let got; child.on('message', m => { got = m; }); child.on('error', no); child.on('exit', code => (got ? ok(got) : no(new Error(`${id}: the block ended with code ${code}`))));
  });
  const experiments = [], startedAt = new Date().toISOString();
  for (const id of ids) {
    const x = await load(id), raw = []; let info = {};
    for (let b = 0; b < blocks; b++) { const r = await oneBlock(id, Number(o.seed) * 1000 + b); raw.push(r.points); info = r.info; process.stderr.write('.'); }
    const at = (size, v) => raw.map(points => points.find(p => p.size === size)[v]);
    const gain = (size, v = 'before', w = 'after') => { const r = x.better === 'lower' ? ratio(at(size, v), at(size, w)) : ratio(at(size, w), at(size, v)); return Object.fromEntries(Object.entries(r).map(([k, n]) => [k, n === null ? null : digits(n)])); };
    const slope = v => { const t = typical(raw.map(points => growth(x.sizes, points.map(p => p[v])))); return { value: digits(t.value), low: t.low === null ? null : digits(t.low), high: t.high === null ? null : digits(t.high) }; };
    const { rule, unit, better, sizeName, headline, source } = x;
    const e = { id, rule, unit, better, sizeName, headline, source, ...info, gain: gain(headline), control: gain(headline, 'control', 'after'), growth: { before: slope('before'), after: slope('after') },
      sizes: x.sizes.map(size => ({ size, before: digits(median(at(size, 'before'))), after: digits(median(at(size, 'after'))), gain: gain(size) })), blocks: raw };
    experiments.push(e);
    const between = r => (r.low === null ? 'too few blocks for an interval' : `${r.low} to ${r.high}`);
    console.log(` ${id}: ${e.gain.times}x (${between(e.gain)}), control ${e.control.times}x (${between(e.control)}), growth ${e.growth.before.value} -> ${e.growth.after.value}`);
  }
  rmSync(path.join(os.tmpdir(), `gitstress-lock-fanout-${run}${process.platform === 'win32' ? '.exe' : ''}`), { force: true });
  const cpu = os.cpus();
  let model = cpu[0].model;
  // Node does not know the names of ARM processors on Linux
  if (/^unknown$/i.test(model.trim() || 'unknown')) try { model = /^Model name:\s*(.+)$/m.exec(execFileSync('lscpu', { encoding: 'utf8' }))?.[1] ?? model; } catch { /* stays unknown */ }
  const result = {
    name: o.name, startedAt, finishedAt: new Date().toISOString(), blocks, seed: Number(o.seed), partial: Boolean(o.only) || undefined,
    // no host name and no user name: results are public
    machine: { cpu: model.replace(/\((R|TM)\)/g, '').replace(/\s+/g, ' ').trim(), threads: cpu.length, memoryGB: Math.round(os.totalmem() / 2 ** 30), os: `${os.type()} ${os.release()}`, arch: os.arch(), node: process.version },
    run: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null, experiments
  };
  mkdirSync(path.join(here, 'results'), { recursive: true });
  const file = path.join(here, 'results', `${o.name}${o.only || blocks < 6 ? '.quick' : ''}.json`);
  writeFileSync(file, JSON.stringify(result, null, 1).replace(/\n\s+"order": \[[^\]]*\]/g, m => ' ' + m.replace(/\s+/g, ' ').trim()) + '\n');
  console.log(path.relative(process.cwd(), file));
}
