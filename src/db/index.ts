import pg from 'pg';

// ==========================================
// 🗄️ Connexion à la base PostgreSQL de la ligue
// ==========================================
// DATABASE_URL vient du .env (chaîne de connexion fournie par ecloudserv).

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('\x1b[33m[DB] DATABASE_URL absent du .env : la base de la ligue est désactivée.\x1b[0m');
}

export const pool = connectionString
  ? new pg.Pool({
      connectionString,
      max: parseInt(process.env.DATABASE_POOL_MAX || '10', 10),
      idleTimeoutMillis: 30_000,
      // DATABASE_SSL=true si l'hébergeur exige une connexion chiffrée
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined
    })
  : null;

pool?.on('error', (err) => {
  console.error('[DB] Erreur de connexion inattendue :', err.message);
});

export function requireDb(): pg.Pool {
  if (!pool) throw new Error('Base de données non configurée (DATABASE_URL manquant)');
  return pool;
}

/** Exécute plusieurs requêtes dans une transaction : tout passe, ou rien. */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await requireDb().connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
}
