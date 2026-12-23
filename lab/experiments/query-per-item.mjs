/** Rule js/sequential-db-await-in-loop: one update per item in a loop, against one update for all items. */
import { database, versionOf } from '../database.mjs';
import { median, settle } from '../stats.mjs';

const ROWS = 20_000, REPEAT = 5;
let stamp = 0;
export default {
  id: 'query-per-item', rule: 'js/sequential-db-await-in-loop', unit: 'ms', better: 'lower',
  sizeName: 'items to update', sizes: [1, 5, 20, 100, 500], headline: 100,
  async open(items) {
    const db = await database();
    await db.exec(`create table channel (id int primary key, reason int not null, updated timestamptz); insert into channel select g, 0, now() from generate_series(1, ${ROWS}) g;`);
    await db.query('vacuum analyze channel');
    return { db, ids: Array.from({ length: items }, (_, i) => i * 37 + 1), info: { database: await versionOf(db) } };
  },
  async measure({ db, ids }, variant) {
    const once = async () => {
      const value = ++stamp, t = performance.now();
      if (variant === 'before') for (const id of ids) await db.query('update channel set reason = $1 where id = $2', [value, id]);
      else await db.query('update channel set reason = $1 where id = any($2::int[])', [value, ids]);
      const ms = performance.now() - t, { rows } = await db.query('select count(*)::int as n from channel where reason = $1', [value]);
      if (rows[0].n !== ids.length) throw new Error(`changed ${rows[0].n} rows, not ${ids.length}`); // both do the same work
      return ms;
    };
    await settle(once, { window: 3, max: 15 });
    const runs = []; for (let i = 0; i < REPEAT; i++) runs.push(await once());
    return median(runs);
  },
  close: ({ db }) => db.close()
};
