import { migrate } from 'drizzle-orm/bun-sql/postgres/migrator'
import type { Database } from './client'

export const migratePostgres = (db: Database, migrationsFolder: string) => migrate(db, { migrationsFolder })
