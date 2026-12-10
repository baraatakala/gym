/**
 * AUDIT EVIDENCE — characterisation tests against the ORIGINAL (baseline) schema.
 *
 * Every test here reproduces a defect found during the 2026-12-08 audit, exactly as
 * it behaved in production before the fixes. They intentionally assert the *buggy*
 * behaviour so the finding stays provable. The matching regression tests that
 * assert the FIXED behaviour live in workout-lifecycle.test.ts / security.test.ts.
 * IDs (AUD-xx) match docs/AUDIT_LEDGER.md.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asRole, buildDb, errorOf, listMigrations, one, withTriggersDisabled } from './harness';

const BASELINE = listMigrations()[0]!.version;
let db: PGlite;

async function seedCatalogue() {
  await db.exec(`
    insert into exercises (name, primary_muscle) values ('Row', 'Back'), ('Curl', 'Biceps');
    insert into workout_plans (name) values ('Plan A');
    insert into workout_plan_exercises (workout_plan_id, exercise_id, position, planned_sets)
      select p.id, e.id, row_number() over (order by e.id), 2 from workout_plans p cross join exercises e;
  `);
}

async function startPlan(): Promise<number> {
  const r = await one<{ id: number }>(db, `select start_workout_from_plan((select id from workout_plans limit 1)) as id`);
  return Number(r.id);
}

/**
 * Makes a workout stale by inactivity alone (ENG-07). The original schema also ends a workout at midnight in
 * Asia/Dubai, its only allowed time zone, so the workout must have started today there. With the shortest
 * inactivity limit it allows (5 minutes), such a workout exists from 00:06:30 Dubai time; before that this returns
 * false and the test is skipped, instead of failing on the clock.
 */
async function makeStaleByInactivity(sid: number): Promise<boolean> {
  const { ok } = await one<{ ok: boolean }>(db, `select (now() at time zone 'Asia/Dubai')::time >= time '00:06:30' as ok`);
  if (!ok) return false;
  await db.exec(`update tracker_settings set inactivity_timeout_minutes = 5`);
  await withTriggersDisabled(
    db,
    `update workout_sessions set started_at = now() - interval '6 minutes 30 seconds', last_activity_at = now() - interval '6 minutes' where id = ${sid}`,
  );
  return true;
}
const BEFORE_0630 = 'Before 00:06:30 in Asia/Dubai no workout can be both started today and inactive for 6 minutes (ENG-07).';

beforeEach(async () => {
  db = await buildDb({ upTo: BASELINE, seed: false, users: false });
  await seedCatalogue();
});
afterEach(async () => {
  await db.close();
});

describe('baseline defects (pre-fix behaviour)', () => {
  it('AUD-01: RLS is enabled with no policies, so a signed-in user sees no data and the app cannot work', async () => {
    const rows = await asRole(db, 'authenticated', '00000000-0000-4000-8000-000000000001', async () => (await db.query(`select * from exercises`)).rows);
    expect(rows).toHaveLength(0);
  });

  it('AUD-02: anon and authenticated hold TRUNCATE on every table (TRUNCATE bypasses RLS and row triggers)', async () => {
    const r = await one<{ ok: boolean }>(
      db,
      `select has_table_privilege('anon', 'public.workout_sets', 'TRUNCATE') and has_table_privilege('authenticated', 'public.workout_sets', 'TRUNCATE') as ok`,
    );
    expect(r.ok).toBe(true);
  });

  it('AUD-03: completing every set does not complete the exercise, so the workout cannot be finished without extra client writes', async () => {
    const sid = await startPlan();
    await db.exec(`update workout_sets set status = 'completed', weight_kg = 50, reps = 10
                   where workout_exercise_id in (select id from workout_exercises where session_id = ${sid})`);
    const ex = await one<{ n: number }>(db, `select count(*)::int as n from workout_exercises where session_id = ${sid} and status = 'pending'`);
    expect(ex.n).toBe(2);
    expect(await errorOf(db.query(`select complete_workout_session(${sid})`))).toMatch(/Finish or skip every exercise/);
  });

  it('AUD-04: a workout where every exercise was skipped (zero completed sets) can be recorded as "completed"', async () => {
    const sid = await startPlan();
    await db.exec(`update workout_sets set status = 'skipped' where workout_exercise_id in (select id from workout_exercises where session_id = ${sid});
                   update workout_exercises set status = 'skipped' where session_id = ${sid};`);
    expect(await errorOf(db.query(`select complete_workout_session(${sid})`))).toBeNull();
    const s = await one<{ status: string }>(db, `select status from workout_sessions where id = ${sid}`);
    expect(s.status).toBe('completed');
  });

  it('AUD-05: closed workout history can be silently rewritten (timestamps of a completed session)', async () => {
    const sid = await startPlan();
    await db.exec(`update workout_sets set status = 'completed', weight_kg = 50, reps = 10 where workout_exercise_id in (select id from workout_exercises where session_id = ${sid});
                   update workout_exercises set status = 'completed' where session_id = ${sid};`);
    await db.query(`select complete_workout_session(${sid})`);
    expect(await errorOf(db.query(`update workout_sessions set started_at = started_at - interval '20 minutes' where id = ${sid}`))).toBeNull();
  });

  it('AUD-06: a session can be inserted directly with a back-dated start, bypassing the lifecycle', async () => {
    expect(
      await errorOf(
        db.query(
          `insert into workout_sessions (status, started_at, last_activity_at) values ('in_progress', now() - interval '2 hours', now() - interval '2 hours')`,
        ),
      ),
    ).toBeNull();
  });

  it('AUD-07: a stale (should-be-expired) session can be revived by bumping last_activity_at directly', async (ctx) => {
    const sid = await startPlan();
    if (!(await makeStaleByInactivity(sid))) return ctx.skip(BEFORE_0630);
    expect(await errorOf(db.query(`update workout_sessions set last_activity_at = now() where id = ${sid}`))).toBeNull();
    expect(await one<{ n: number }>(db, `select expire_stale_workout_sessions() as n`)).toEqual({ n: 0 });
  });

  it('AUD-08: deleting a planned set on a stale session is allowed and revives it (delete guard ignores expiry limits)', async (ctx) => {
    const sid = await startPlan();
    if (!(await makeStaleByInactivity(sid))) return ctx.skip(BEFORE_0630);
    expect(
      await errorOf(
        db.query(
          `delete from workout_sets where id = (select max(ws.id) from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id where we.session_id = ${sid})`,
        ),
      ),
    ).toBeNull();
    expect(await one<{ n: number }>(db, `select expire_stale_workout_sessions() as n`)).toEqual({ n: 0 });
  });

  it('AUD-09: lowering max_session_minutes makes older, longer workouts impossible to update (e.g. editing notes)', async () => {
    const sid = await startPlan();
    await db.exec(`update workout_sets set status = 'completed', weight_kg = 50, reps = 10 where workout_exercise_id in (select id from workout_exercises where session_id = ${sid});
                   update workout_exercises set status = 'completed' where session_id = ${sid};`);
    await db.query(`select complete_workout_session(${sid})`);
    await withTriggersDisabled(db, `update workout_sessions set started_at = ended_at - interval '100 minutes', last_activity_at = ended_at where id = ${sid}`);
    await db.exec(`update tracker_settings set max_session_minutes = 60`);
    expect(await errorOf(db.query(`update workout_sessions set notes = 'felt good' where id = ${sid}`))).toMatch(/exceeds the configured maximum duration/);
  });

  it('AUD-10: if the tracker_settings row is missing, every time limit silently stops working', async () => {
    const sid = await startPlan();
    await withTriggersDisabled(
      db,
      `update workout_sessions set started_at = now() - interval '5 hours', last_activity_at = now() - interval '4 hours' where id = ${sid}`,
    );
    await db.exec(`delete from tracker_settings`);
    expect(await one<{ n: number }>(db, `select expire_stale_workout_sessions() as n`)).toEqual({ n: 0 });
  });

  it('AUD-11: deleting a plan detaches its workout history (ON DELETE SET NULL)', async () => {
    const sid = await startPlan();
    await db.query(`select cancel_workout_session(${sid})`);
    await db.exec(`delete from workout_plans`);
    const s = await one<{ workout_plan_id: number | null }>(db, `select workout_plan_id from workout_sessions where id = ${sid}`);
    expect(s.workout_plan_id).toBeNull();
  });

  it('AUD-12: a completed set can be deleted during the workout, silently discarding recorded performance', async () => {
    const sid = await startPlan();
    await db.exec(
      `update workout_sets set status = 'completed', weight_kg = 50, reps = 10 where id = (select min(ws.id) from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id where we.session_id = ${sid})`,
    );
    expect(await errorOf(db.query(`delete from workout_sets where status = 'completed'`))).toBeNull();
  });

  it('AUD-13: reordering plan exercises in one statement fails on the non-deferrable (plan, position) unique key', async () => {
    const err = await errorOf(db.query(`update workout_plan_exercises set position = case position when 1 then 2 else 1 end`));
    expect(err).toMatch(/duplicate key value violates unique constraint/);
  });

  it('AUD-14: un-completing a set keeps its performed_at timestamp', async () => {
    const sid = await startPlan();
    const set = await one<{ id: number }>(
      db,
      `select min(ws.id) as id from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id where we.session_id = ${sid}`,
    );
    await db.exec(`update workout_sets set status = 'completed', weight_kg = 50, reps = 10 where id = ${set.id};
                   update workout_sets set status = 'planned' where id = ${set.id};`);
    const r = await one<{ performed_at: Date | null }>(db, `select performed_at from workout_sets where id = ${set.id}`);
    expect(r.performed_at).not.toBeNull();
  });

  it('AUD-15: renaming a plan retroactively renames every past workout (no title snapshot on the session)', async () => {
    const cols = await db.query(`select 1 from information_schema.columns where table_name = 'workout_sessions' and column_name = 'title'`);
    expect(cols.rows).toHaveLength(0);
  });

  it('AUD-16: demonstration data is identified only by free-text notes, which the owner can edit', async () => {
    const cols = await db.query(`select 1 from information_schema.columns where table_schema = 'public' and column_name = 'is_demo'`);
    expect(cols.rows).toHaveLength(0);
  });

  it('AUD-17: no plausibility limits — a 7,000 kg set or a 0.5 kg body weight is accepted', async () => {
    const sid = await startPlan();
    expect(
      await errorOf(
        db.query(
          `update workout_sets set status = 'completed', weight_kg = 7000, reps = 10 where id = (select min(ws.id) from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id where we.session_id = ${sid})`,
        ),
      ),
    ).toBeNull();
    expect(await errorOf(db.query(`insert into body_weight (weight_kg) values (0.5)`))).toBeNull();
  });
});
