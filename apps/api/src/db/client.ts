import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export const connect = (url: string, max = 10) => {
  const sql = postgres(url, { max, idle_timeout: 30, connect_timeout: 5, prepare: true });
  return { sql, db: drizzle(sql, { schema }) };
};

export type Db = ReturnType<typeof connect>['db'];
