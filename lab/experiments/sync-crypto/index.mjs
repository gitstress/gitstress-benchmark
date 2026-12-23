/** Rule node/sync-crypto: clients check API keys without a pause. How long does somebody else wait for /ping, which needs no work? */
import { fork } from 'node:child_process';
import http from 'node:http';
import { median } from '../../stats.mjs';

const SECONDS = 1.5, PINGS = 5;
export default {
  id: 'sync-crypto', rule: 'node/sync-crypto', unit: 'ms', better: 'lower',
  sizeName: 'clients checking keys', sizes: [1, 2, 4, 8], headline: 4,
  open: async clients => ({ clients, info: {} }),
  async measure({ clients }, variant) {
    const agent = new http.Agent({ keepAlive: true });
    const child = fork(new URL('./server.mjs', import.meta.url), [variant]), port = await new Promise(r => child.once('message', r));
    const get = path => new Promise((ok, no) => { const t = performance.now(); http.get({ host: '127.0.0.1', port, path, agent }, r => { r.resume(); r.on('end', () => ok(performance.now() - t)); }).on('error', no); });
    try {
      for (let i = 0; i < 20; i++) await get('/ping');
      await get('/key');
      let stop = false; const pings = [];
      const load = Array.from({ length: clients }, async () => { while (!stop) await get('/key'); });
      await new Promise(r => setTimeout(r, 200)); // until the queue is full
      const end = performance.now() + SECONDS * 1000;
      while (performance.now() < end || pings.length < PINGS) { pings.push(await get('/ping')); await new Promise(r => setTimeout(r, 7)); }
      stop = true; await Promise.all(load);
      return median(pings);
    } finally { child.kill(); agent.destroy(); }
  },
  close: async () => {}
};
