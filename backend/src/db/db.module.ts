import { Global, Module, OnModuleDestroy, Inject } from '@nestjs/common';
import { Pool } from 'pg';
import { createDb } from './client';

export const DB = Symbol('DB');
const POOL = Symbol('POOL');

const conn = { instance: undefined as ReturnType<typeof createDb> | undefined };
const get = () => (conn.instance ??= createDb());

@Global()
@Module({
  providers: [
    { provide: DB, useFactory: () => get().db },
    { provide: POOL, useFactory: () => get().pool },
  ],
  exports: [DB],
})
export class DbModule implements OnModuleDestroy {
  constructor(@Inject(POOL) private readonly pool: Pool) {}
  async onModuleDestroy() {
    await this.pool.end();
  }
}
