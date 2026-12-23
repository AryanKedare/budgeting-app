// Runs the real migrations in an in-process Postgres (PGlite), so access rules
// can be tested without Docker or a hosted Supabase project.
import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const migrationsDir = join(import.meta.dirname, '..', 'migrations');

// The parts of a Supabase project that the migrations rely on. The default
// privileges are deliberately permissive, as on a hosted project, so a migration
// that forgets to revoke access fails these tests.
const supabaseShim = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  grant usage on schema auth to anon, authenticated;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique,
    raw_user_meta_data jsonb not null default '{}'
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
  $$;
  create schema storage;
  grant usage on schema storage to anon, authenticated;
  create table storage.buckets (
    id text primary key, name text not null, public boolean, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, owner_id text
  );
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

export type Row = Record<string, any>;

export async function createTestDb() {
  const db = new PGlite();
  await db.exec(supabaseShim);
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  }

  async function runAs(role: 'anon' | 'authenticated', userId: string | null, sql: string, params: unknown[] = []) {
    return db.transaction(async (tx) => {
      const claims = JSON.stringify(userId ? { sub: userId, role } : { role });
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
      await tx.exec(`set local role ${role}`);
      const result = await tx.query<Row>(sql, params);
      return { rows: result.rows, affected: result.affectedRows ?? 0 };
    });
  }

  return {
    db,
    as: (userId: string, sql: string, params?: unknown[]) => runAs('authenticated', userId, sql, params),
    asAnon: (sql: string, params?: unknown[]) => runAs('anon', null, sql, params),
    async addUser(name: string) {
      const { rows } = await db.query<Row>(
        `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
        [`${name.toLowerCase()}-${randomUUID()}@example.test`, JSON.stringify({ display_name: name })],
      );
      return rows[0].id as string;
    },
  };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;
