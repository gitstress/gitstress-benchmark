/**
 * Rule sqlalchemy/unindexed-filter (and its Prisma, Drizzle and Django versions).
 * The table and the query are those of GET /items/ in fastapi/full-stack-fastapi-template at commit a79cf1c,
 * backend/app/api/routes/items.py line 32: a count filtered on item.owner_id, which no index covers.
 */
import { database, versionOf } from '../database.mjs';
import { median, settle } from '../stats.mjs';

const PER_OWNER = 100, REPEAT = 15;
export default {
  id: 'missing-index', rule: 'sqlalchemy/unindexed-filter', unit: 'ms', better: 'lower',
  sizeName: 'rows in the table', sizes: [1_000, 3_000, 10_000, 30_000, 100_000], headline: 100_000,
  source: 'https://github.com/fastapi/full-stack-fastapi-template/blob/a79cf1cd4c4b3884b24a9361844726736ae423fb/backend/app/api/routes/items.py#L32',
  async open(rows) {
    const db = await database();
    await db.exec(`
      create table item (id uuid primary key, title varchar(255) not null, description varchar(255), created_at timestamptz, owner_id uuid not null);
      create table owner as select gen_random_uuid() as id from generate_series(1, ${rows / PER_OWNER});
      insert into item select gen_random_uuid(), 'item ' || g, 'some description', now() - g * interval '1 second', o.id from generate_series(1, ${PER_OWNER}) g cross join owner o;`);
    // outside of the statement above: vacuum cannot run in a transaction
    await db.query('vacuum analyze item');
    return { db, owner: (await db.query('select id from owner limit 1')).rows[0].id, info: { database: await versionOf(db) } };
  },
  async measure({ db, owner }, variant) {
    await db.exec(variant === 'after' ? 'create index if not exists ix_item_owner_id on item (owner_id)' : 'drop index if exists ix_item_owner_id');
    await db.query('analyze item');
    const once = async () => {
      const t = performance.now(), { rows } = await db.query('select count(*)::int as n from item where owner_id = $1', [owner]), ms = performance.now() - t;
      if (rows[0].n !== PER_OWNER) throw new Error(`counted ${rows[0].n} rows, not ${PER_OWNER}`);
      return ms;
    };
    await settle(once);
    const runs = []; for (let i = 0; i < REPEAT; i++) runs.push(await once());
    return median(runs);
  },
  close: ({ db }) => db.close()
};
