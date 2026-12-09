/**
 * PGlite test harness.
 *
 * Builds a throw-away PostgreSQL 17 database in memory from:
 *   1. tests/db/supabase-bootstrap.sql  (roles, auth.uid(), default grants)
 *   2. every file in supabase/migrations (in version order)
 *   3. optionally supabase/seed.sql
 *
 * Then exposes helpers to act as a particular API role, exactly like PostgREST:
 * `set role authenticated` + `request.jwt.claims` → auth.uid().
 */
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..', '..');
export const MIGRATIONS_DIR = join(ROOT, 'supabase', 'migrations');
export const ROLLBACKS_DIR = join(ROOT, 'supabase', 'rollbacks');

export const OWNER_ID = '00000000-0000-4000-8000-000000000001';
export const STRANGER_ID = '00000000-0000-4000-8000-000000000002';

export interface Migration {
  version: string;
  name: string;
  file: string;
  /** supabase/rollbacks/<version>_<name>.down.sql */
  rollback: string;
}

export function listMigrations(): Migration[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{14}_.+\.sql$/.test(f))
    .sort()
    .map((f) => {
      const version = f.slice(0, 14);
      const name = f.slice(15, -4);
      return { version, name, file: join(MIGRATIONS_DIR, f), rollback: join(ROLLBACKS_DIR, `${version}_${name}.down.sql`) };
    });
}

/** Apply migrations with after < version <= upTo, in order. */
export async function applyMigrations(db: PGlite, range: { after?: string; upTo?: string } = {}): Promise<void> {
  for (const m of listMigrations()) {
    if (range.after && m.version <= range.after) continue;
    if (range.upTo && m.version > range.upTo) break;
    try {
      await db.exec(readFileSync(m.file, 'utf8'));
    } catch (err) {
      throw new Error(`Migration ${m.version}_${m.name} failed: ${(err as Error).message}`, { cause: err });
    }
  }
}

/** Run one migration's rollback script. */
export async function applyRollback(db: PGlite, m: Migration): Promise<void> {
  try {
    await db.exec(readFileSync(m.rollback, 'utf8'));
  } catch (err) {
    throw new Error(`Rollback ${m.version}_${m.name} failed: ${(err as Error).message}`, { cause: err });
  }
}

export interface BuildOptions {
  /** Apply migrations up to and including this version (default: all). */
  upTo?: string;
  /** Load supabase/seed.sql after migrations (default: true). */
  seed?: boolean;
  /** Create the owner + a stranger in auth.users and register the owner (default: true when the owner table exists). */
  users?: boolean;
}

export async function buildDb(opts: BuildOptions = {}): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(join(ROOT, 'tests', 'db', 'supabase-bootstrap.sql'), 'utf8'));
  await applyMigrations(db, { upTo: opts.upTo });
  if (opts.users !== false) {
    await db.exec(`
      insert into auth.users (id, email) values
        ('${OWNER_ID}', 'owner@example.test'),
        ('${STRANGER_ID}', 'stranger@example.test');
    `);
    const hasOwnerTable = await db.query<{ ok: boolean }>(`select to_regclass('private.app_owner') is not null as ok`);
    if (hasOwnerTable.rows[0]?.ok) {
      await db.exec(`insert into private.app_owner (user_id) values ('${OWNER_ID}');`);
    }
  }
  if (opts.seed !== false) {
    await db.exec(readFileSync(join(ROOT, 'supabase', 'seed.sql'), 'utf8'));
  }
  return db;
}

/** Snapshot of a built database; boot copies with cloneDb() instead of replaying migrations per test. */
export async function snapshotDb(db: PGlite): Promise<Blob> {
  return db.dumpDataDir('none');
}

export async function cloneDb(image: Blob): Promise<PGlite> {
  const db = new PGlite({ loadDataDir: image });
  await db.waitReady;
  return db;
}

/** Run `fn` as an API role with the given JWT subject, then restore superuser. */
export async function asRole<T>(db: PGlite, role: 'anon' | 'authenticated' | 'service_role', sub: string | null, fn: () => Promise<T>): Promise<T> {
  const claims = JSON.stringify(sub ? { sub, role } : { role });
  await db.exec(`set role ${role}; select set_config('request.jwt.claims', '${claims}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
  }
}

/** Run `fn` as Supabase Auth's database role, which writes auth.users on sign-up, invitation and sign-in. */
export async function asAuthServer<T>(db: PGlite, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role supabase_auth_admin`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
  }
}

export const asOwner = <T>(db: PGlite, fn: () => Promise<T>) => asRole(db, 'authenticated', OWNER_ID, fn);
export const asStranger = <T>(db: PGlite, fn: () => Promise<T>) => asRole(db, 'authenticated', STRANGER_ID, fn);
export const asAnon = <T>(db: PGlite, fn: () => Promise<T>) => asRole(db, 'anon', null, fn);

/** Execute with triggers disabled (superuser only) — used to fabricate past timestamps for timing tests. */
export async function withTriggersDisabled(db: PGlite, sql: string): Promise<void> {
  await db.exec(`set session_replication_role = replica; ${sql}; set session_replication_role = origin;`);
}

/** Return the error message a statement raises, or null if it succeeds. */
export async function errorOf(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

export async function one<T = Record<string, unknown>>(db: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<T>(sql, params);
  if (r.rows.length !== 1) throw new Error(`Expected 1 row, got ${r.rows.length}: ${sql}`);
  return r.rows[0] as T;
}

export async function fingerprint(db: PGlite): Promise<{ hashes: Record<string, string>; fingerprint: Record<string, unknown> }> {
  const sql = readFileSync(join(ROOT, 'supabase', 'schema', 'fingerprint.sql'), 'utf8');
  const r = await db.query<{ hashes: Record<string, string>; fingerprint: Record<string, unknown> }>(sql);
  return r.rows[0]!;
}
