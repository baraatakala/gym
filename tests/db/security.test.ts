/**
 * SECURITY — the single-owner access model (AUD-01, AUD-02).
 *
 * Three callers, exactly as PostgREST sees them:
 *   anon      — no session (publishable key only)       → no privileges at all
 *   stranger  — any other signed-in Supabase Auth user  → authenticated, but sees/changes nothing
 *   owner     — the user registered in private.app_owner → full use of the tracker
 * Plus catalogue checks that keep the model from silently eroding.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asAnon, asOwner, asStranger, buildDb, cloneDb, errorOf, one, snapshotDb, STRANGER_ID } from './harness';

const TABLES = [
  'exercises',
  'workout_plans',
  'workout_plan_exercises',
  'workout_sessions',
  'workout_exercises',
  'workout_sets',
  'body_weight',
  'tracker_settings',
];
const VIEWS = ['workout_session_overview', 'workout_set_log', 'exercise_catalog', 'workout_plan_overview'];
const RPCS = [
  'start_workout_from_plan(1)',
  'start_empty_workout(null)',
  'pause_workout_session(1)',
  'resume_workout_session(1)',
  'complete_workout_session(1)',
  'cancel_workout_session(1)',
  'expire_stale_workout_sessions()',
  'add_exercise_to_workout(1, 1)',
  `save_workout_plan(null, 'x', null, '[]'::jsonb)`,
  'is_tracker_owner()',
];

let template: Blob;
let db: PGlite;

beforeAll(async () => {
  const base = await buildDb();
  // A finished workout and a body-weight reading, so "sees nothing" is meaningful.
  await asOwner(base, async () => {
    const { id } = await one<{ id: number }>(base, `select start_workout_from_plan(1)::int as id`);
    await base.exec(`
      update workout_sets set status = 'completed', weight_kg = 40, reps = 10
      where id = (select min(ws.id) from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id where we.session_id = ${id});
      select complete_workout_session(${id}, true);
      insert into body_weight (weight_kg) values (75);
    `);
  });
  template = await snapshotDb(base);
  await base.close();
});
beforeEach(async () => {
  db = await cloneDb(template);
});
afterEach(async () => {
  await db.close();
});

const count = (rel: string) => one<{ n: number }>(db, `select count(*)::int as n from public.${rel}`).then((r) => r.n);

describe('owner', () => {
  it('AUD-01: the owner can read every table and view', async () => {
    await asOwner(db, async () => {
      for (const rel of [...TABLES, ...VIEWS]) expect(await count(rel), rel).toBeGreaterThan(0);
      expect((await one<{ ok: boolean }>(db, `select is_tracker_owner() as ok`)).ok).toBe(true);
    });
  });

  it('can change only the time-format preference in settings', async () => {
    await asOwner(db, async () => {
      const before = await one<{ t: Date }>(db, `select updated_at as t from tracker_settings`);
      expect(await errorOf(db.exec(`update tracker_settings set time_format = '12h'`))).toBeNull();
      const after = await one<{ f: string; t: Date }>(db, `select time_format as f, updated_at as t from tracker_settings`);
      expect(after.f).toBe('12h');
      expect(after.t.getTime()).toBeGreaterThan(before.t.getTime());

      expect(await errorOf(db.exec(`update tracker_settings set time_format = '13h'`))).toMatch(/time_format_check/);
      expect(await errorOf(db.exec(`update tracker_settings set max_session_minutes = 300`))).toMatch(/permission denied/);
      expect(await errorOf(db.exec(`insert into tracker_settings (id) values (true)`))).toMatch(/permission denied/);
      expect(await errorOf(db.exec(`delete from tracker_settings`))).toMatch(/permission denied/);
    });
  });

  it('AUD-02: cannot TRUNCATE, even as the owner (TRUNCATE would bypass RLS and row triggers)', async () => {
    await asOwner(db, async () => {
      for (const t of TABLES) expect(await errorOf(db.exec(`truncate public.${t} cascade`)), t).toMatch(/permission denied/);
    });
  });

  it('cannot read or change the owner registry', async () => {
    await asOwner(db, async () => {
      expect(await errorOf(db.query(`select * from private.app_owner`))).toMatch(/permission denied/);
      expect(await errorOf(db.exec(`insert into private.app_owner (user_id) values ('${STRANGER_ID}')`))).toMatch(/permission denied/);
    });
  });
});

describe('signed-in stranger (authenticated, not the owner)', () => {
  it('AUD-01: sees no rows in any table or view and is told it is not the owner', async () => {
    await asStranger(db, async () => {
      for (const rel of [...TABLES, ...VIEWS]) expect(await count(rel), rel).toBe(0);
      expect((await one<{ ok: boolean }>(db, `select is_tracker_owner() as ok`)).ok).toBe(false);
    });
  });

  it('cannot create, change or delete anything', async () => {
    // A workout with nothing done yet: the owner may delete it, so it must be safe from anyone else.
    await asOwner(db, () => db.exec(`select start_workout_from_plan(1)`));
    await asStranger(db, async () => {
      expect(await errorOf(db.exec(`insert into exercises (name, primary_muscle) values ('Hack', 'x')`))).toMatch(/row-level security/);
      expect(await errorOf(db.exec(`insert into body_weight (weight_kg) values (70)`))).toMatch(/row-level security/);
      expect(await errorOf(db.exec(`select start_empty_workout('Hack')`))).toMatch(/row-level security/);
      expect(await errorOf(db.exec(`select start_workout_from_plan(1)`))).toMatch(/does not exist/);
      expect(await errorOf(db.exec(`select save_workout_plan(null, 'Hack', null, jsonb_build_array(jsonb_build_object('exercise_id', 1)))`))).toMatch(
        /row-level security/,
      );
      // Updates and deletes silently match zero rows under RLS.
      const upd = await db.query(`update exercises set name = 'Hacked'`);
      const del = await db.query(`delete from body_weight`);
      const discard = await db.query(`delete from workout_sessions`);
      expect([upd.affectedRows, del.affectedRows, discard.affectedRows]).toEqual([0, 0, 0]);
    });
    expect(await count('body_weight')).toBe(1);
    expect(await count('workout_sessions')).toBe(2);
    expect((await one<{ n: number }>(db, `select count(*)::int as n from exercises where name = 'Hacked'`)).n).toBe(0);
  });
});

describe('anonymous (publishable key, no session)', () => {
  it('AUD-02: has no access to any table, view or RPC', async () => {
    await asAnon(db, async () => {
      for (const rel of [...TABLES, ...VIEWS]) expect(await errorOf(db.query(`select 1 from public.${rel} limit 1`)), rel).toMatch(/permission denied/);
      for (const call of RPCS) expect(await errorOf(db.query(`select public.${call}`)), call).toMatch(/permission denied/);
    });
  });
});

describe('catalogue invariants', () => {
  it('AUD-02: no API role holds TRUNCATE, TRIGGER or REFERENCES; anon holds nothing', async () => {
    const r = await db.query<{ role: string; rel: string; privilege: string }>(`
      select r.role, c.relname as rel, p.privilege
      from (values ('anon'), ('authenticated')) r(role)
      cross join pg_class c
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(privilege)
      where c.relnamespace = 'public'::regnamespace
        and c.relkind in ('r', 'v')
        and has_table_privilege(r.role, c.oid, p.privilege)
        and (r.role = 'anon' or p.privilege in ('TRUNCATE', 'REFERENCES', 'TRIGGER'))
      order by 1, 2, 3`);
    expect(r.rows).toEqual([]);
  });

  it('every table has RLS enabled and every policy is owner-only; views run with invoker rights', async () => {
    const noRls = await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`);
    expect(noRls.rows).toEqual([]);

    const loose = await db.query(`
      select tablename, policyname from pg_policies
      where schemaname = 'public'
        and (coalesce(qual, '') || coalesce(with_check, '')) not like '%private.is_owner()%'`);
    expect(loose.rows).toEqual([]);
    const policyRoles = await db.query<{ roles: string[] }>(`select distinct roles from pg_policies where schemaname = 'public'`);
    expect(policyRoles.rows.map((x) => x.roles)).toEqual([['authenticated']]);

    const views = await db.query<{ relname: string; options: string[] | null }>(
      `select relname, reloptions as options from pg_class where relnamespace = 'public'::regnamespace and relkind = 'v' order by relname`,
    );
    expect(views.rows).toHaveLength(VIEWS.length);
    for (const v of views.rows) expect(v.options, v.relname).toContain('security_invoker=true');
  });

  it('only private.is_owner() is SECURITY DEFINER, and every function pins its search_path', async () => {
    const definers = await db.query<{ fn: string }>(`
      select p.oid::regprocedure::text as fn from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prosecdef`);
    expect(definers.rows.map((x) => x.fn)).toEqual(['private.is_owner()']);

    const unpinned = await db.query(`
      select p.oid::regprocedure::text as fn from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(unpinned.rows).toEqual([]);
  });

  it('trigger functions are not callable as RPCs by any API role', async () => {
    const callable = await db.query(`
      select p.proname, r.role from pg_proc p
      cross join (values ('anon'), ('authenticated')) r(role)
      where p.pronamespace = 'public'::regnamespace
        and p.prorettype = 'trigger'::regtype
        and has_function_privilege(r.role, p.oid, 'EXECUTE')`);
    expect(callable.rows).toEqual([]);
  });

  it('the owner registry holds exactly one user', async () => {
    expect(await errorOf(db.exec(`insert into private.app_owner (user_id) values ('${STRANGER_ID}')`))).toMatch(/app_owner_single_owner/);
  });
});
