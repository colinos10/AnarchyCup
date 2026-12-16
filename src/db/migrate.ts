import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { requireDb } from './index.js';

// ==========================================
// 🧱 Applique les fichiers de db/migrations dans l'ordre (une seule fois chacun)
// Lancement : npm run db:migrate
// ==========================================

const MIGRATIONS_DIR = path.join(process.cwd(), 'db', 'migrations');

async function main() {
  const db = requireDb();
  await db.query(`
    create table if not exists public.schema_migrations (
      name        text primary key,
      applied_at  timestamptz not null default now()
    )
  `);

  const applied = new Set(
    (await db.query<{ name: string }>('select name from public.schema_migrations')).rows.map((r) => r.name)
  );

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  let count = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf-8');
    const client = await db.connect();
    try {
      await client.query('begin');
      await client.query(sql);
      await client.query('insert into public.schema_migrations (name) values ($1)', [file]);
      await client.query('commit');
      console.log(`✅ Migration appliquée : ${file}`);
      count++;
    } catch (err: any) {
      await client.query('rollback');
      console.error(`❌ Échec de ${file} : ${err.message}`);
      process.exitCode = 1;
      break;
    } finally {
      client.release();
    }
  }

  if (count === 0 && !process.exitCode) console.log('Base déjà à jour, rien à appliquer.');
  await db.end();
}

main().catch(async (err) => {
  console.error('❌ Migration impossible :', err.message);
  process.exit(1);
});
