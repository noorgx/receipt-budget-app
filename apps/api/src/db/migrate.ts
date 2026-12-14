import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { connect } from './client';

export const runMigrations = async (
  url: string,
  folder = new URL('../../drizzle', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
) => {
  const { sql, db } = connect(url, 1);
  try {
    await migrate(db, { migrationsFolder: folder });
  } finally {
    await sql.end();
  }
};

if (process.argv[1]?.endsWith('migrate.js')) {
  await runMigrations(process.env.DATABASE_URL ?? '', process.env.MIGRATIONS_DIR ?? './drizzle');
  console.log('migrations applied');
}
