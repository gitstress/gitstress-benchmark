/** Rule go/blocking-under-lock: one slow client in a broadcast. The program is main.go, with real TCP connections. */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url)), exe = path.join(os.tmpdir(), `gitstress-lock-fanout-${process.env.LAB_RUN ?? 'dev'}${process.platform === 'win32' ? '.exe' : ''}`);
const go = args => execFileSync('go', args, { cwd: dir, encoding: 'utf8' }).trim();
export default {
  id: 'lock-fanout', rule: 'go/blocking-under-lock', unit: 'messages/s', better: 'higher',
  sizeName: 'messages/s the slow client can read', sizes: [25, 50, 100, 200, 400], headline: 100,
  async open(slow) { if (!existsSync(exe)) go(['build', '-o', exe, 'main.go']); return { slow, info: { go: go(['env', 'GOVERSION']) } }; },
  measure: async ({ slow }, variant) => Number(execFileSync(exe, ['-variant', variant, '-slow', String(slow)], { encoding: 'utf8' })),
  close: async () => {}
};
