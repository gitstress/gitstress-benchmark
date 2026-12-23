/** PostgreSQL: the server at DATABASE_URL, over a real connection, or PGlite (PostgreSQL compiled to WebAssembly, in this process). */
export async function database() {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg');
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    const schema = `lab_${process.pid}_${Date.now()}`;
    await db.query(`create schema ${schema}; set search_path to ${schema}`);
    return { query: (sql, args) => db.query(sql, args), exec: sql => db.query(sql), close: async () => { await db.query(`drop schema ${schema} cascade`); await db.end(); }, kind: 'server' };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  return { query: (sql, args) => db.query(sql, args), exec: sql => db.exec(sql), close: () => db.close(), kind: 'in-process' };
}
export const versionOf = async db => { const v = (await db.query('select version() v')).rows[0].v; return `${v.split(' ').slice(0, 2).join(' ')} (${db.kind === 'server' ? 'server' : 'PGlite, in-process'})`; };
