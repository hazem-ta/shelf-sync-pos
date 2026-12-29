import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { loadEnv } from '../config/env';
import * as schema from './schema';

export type DbHealthStatus = 'connected' | 'unconfigured' | 'error';
export type DatabaseClient = NodePgDatabase<typeof schema>;
export type TenantTransaction = Parameters<
  Parameters<DatabaseClient['transaction']>[0]
>[0];

export const DATABASE_OPTIONS = Symbol('DATABASE_OPTIONS');

export interface DatabaseServiceOptions {
  databaseUrl?: string;
  pool?: Pool;
  db?: DatabaseClient;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool | null = null;
  private readonly db: DatabaseClient | null = null;

  constructor(
    @Optional()
    @Inject(DATABASE_OPTIONS)
    options?: DatabaseServiceOptions,
  ) {
    if (options?.db) {
      this.pool = options.pool ?? null;
      this.db = options.db;
      return;
    }

    const env = loadEnv();
    const databaseUrl =
      options && 'databaseUrl' in options
        ? options.databaseUrl
        : (env.DATABASE_URL_APP_USER ?? env.DATABASE_URL);

    if (!databaseUrl) {
      return;
    }

    this.pool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      query_timeout: 30_000,
    });
    this.pool.on('error', (err) => {
      this.logger.error(
        `Unexpected idle PostgreSQL pool error: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
    this.db = drizzle(this.pool, { schema });
  }

  async onModuleInit(): Promise<void> {
    const env = loadEnv();
    if (env.NODE_ENV !== 'production' || !this.db) {
      return;
    }

    const result = await this.db.execute<{ rolbypassrls: boolean }>(
      sql`SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user`,
    );
    const bypassesRls = Boolean(result.rows[0]?.rolbypassrls);
    if (bypassesRls) {
      throw new Error(
        'Refusing to start in production with a PostgreSQL role that has BYPASSRLS enabled. Use DATABASE_URL_APP_USER with the non-bypass app_user role.',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
    }
  }

  getDb(): DatabaseClient {
    if (!this.db) {
      throw new Error('Database is not configured');
    }
    return this.db;
  }

  async checkHealth(): Promise<DbHealthStatus> {
    if (!this.db) {
      return 'unconfigured';
    }

    try {
      await this.db.execute(sql`SELECT 1`);
      return 'connected';
    } catch {
      return 'error';
    }
  }

  async withTenant<T>(
    tenantId: string,
    fn: (tx: TenantTransaction) => Promise<T>,
  ): Promise<T> {
    if (!UUID_PATTERN.test(tenantId)) {
      throw new Error(`Invalid tenant ID format: ${tenantId}`);
    }

    if (!this.db) {
      throw new Error('Database is not configured');
    }

    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`,
      );
      return fn(tx);
    });
  }
}
