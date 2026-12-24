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
    raw_user_meta_data jsonb not null default '{}',
    raw_app_meta_data jsonb,
    email_confirmed_at timestamptz,
    last_sign_in_at timestamptz,
    created_at timestamptz default now()
  );
  create table auth.sessions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users on delete cascade, updated_at timestamptz default now()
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
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, owner_id text,
    metadata jsonb
  );
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
  -- Scheduled jobs and web requests: noted down here instead of happening.
  create schema cron;
  create table cron.job (jobname text primary key, schedule text, command text);
  create table cron.job_run_details (end_time timestamptz);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
    insert into cron.job values (job_name, schedule, command) returning 1::bigint
  $$;
  create schema net;
  create table net.sent (id bigint generated always as identity primary key, url text, body jsonb, headers jsonb);
  create table net._http_response (id bigint, status_code integer, content text, timed_out boolean, error_msg text);
  create function net.http_post(
    url text, body jsonb default '{}', params jsonb default '{}',
    headers jsonb default '{"Content-Type": "application/json"}', timeout_milliseconds int default 2000
  ) returns bigint language sql as $$
    insert into net.sent (url, body, headers) values (url, body, headers) returning id
  $$;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

export type Row = Record<string, any>;

export async function createTestDb() {
  const db = new PGlite();
  await db.exec(supabaseShim);
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    // PGlite has no pg_cron or pg_net; the shim above stands in for them.
    await db.exec(readFileSync(join(migrationsDir, file), 'utf8').replace(/^create extension .*$/gm, ''));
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
    async addUser(name: string, data: Row = {}) {
      const email = `${name.toLowerCase()}-${randomUUID()}@example.test`;
      await db.query(`insert into private.invited_emails values ($1)`, [email]);
      const { rows } = await db.query<Row>(
        `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
        [email, JSON.stringify({ display_name: name, ...data })],
      );
      return rows[0].id as string;
    },
  };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;
