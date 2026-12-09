/**
 * REGRESSION TESTS — the workout lifecycle AFTER the audit fixes.
 *
 * Every defect reproduced in audit-baseline.test.ts (AUD-xx, see docs/AUDIT_LEDGER.md)
 * has a matching test here that asserts the corrected behaviour. All actions run
 * as the signed-in owner (role `authenticated` + JWT `sub`), exactly as the browser
 * app does through PostgREST, so RLS and grants are exercised too.
 *
 * Timing scenarios are built on YESTERDAY's date in Asia/Dubai with fixed clock
 * times, so every deadline is in the past and the earliest limit is deterministic
 * whatever time of day the suite runs.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import {
  applyMigrations,
  asOwner,
  buildDb,
  cloneDb,
  errorOf,
  listMigrations,
  one,
  snapshotDb,
  withTriggersDisabled,
} from './harness';

const BASELINE = listMigrations()[0]!.version;
let template: Blob;
let db: PGlite;

beforeAll(async () => {
  const base = await buildDb();
  template = await snapshotDb(base);
  await base.close();
});
beforeEach(async () => {
  db = await cloneDb(template);
});
afterEach(async () => {
  await db.close();
});

// ---------------------------------------------------------------- helpers ----
const owner = <T>(fn: () => Promise<T>) => asOwner(db, fn);
/** Run SQL as the owner; resolves to the error message or null. */
const ownerErr = (sql: string) => errorOf(owner(() => db.exec(sql)));
const ownerOne = <T = Record<string, unknown>>(sql: string) => owner(() => one<T>(db, sql));

interface SetRow {
  id: number;
  we_id: number;
  pos: number;
  set_number: number;
  status: string;
}

async function startPlan(): Promise<number> {
  const r = await ownerOne<{ id: number }>(
    `select start_workout_from_plan((select id from workout_plans where name = 'Back + Biceps'))::int as id`,
  );
  return r.id;
}

async function setsOf(sid: number): Promise<SetRow[]> {
  const r = await db.query<SetRow>(
    `select ws.id::int as id, we.id::int as we_id, we.position as pos, ws.set_number, ws.status
     from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id
     where we.session_id = ${sid} order by we.position, ws.set_number`,
  );
  return r.rows;
}

async function exerciseStatuses(sid: number): Promise<string[]> {
  const r = await db.query<{ status: string }>(
    `select status from workout_exercises where session_id = ${sid} order by position`,
  );
  return r.rows.map((x) => x.status);
}

const completeSet = (id: number, kg = 50, reps = 10) =>
  owner(() => db.exec(`update workout_sets set status = 'completed', weight_kg = ${kg}, reps = ${reps} where id = ${id}`));

/** Yesterday's date in Asia/Dubai as 'YYYY-MM-DD'. */
async function yesterday(): Promise<string> {
  return (await one<{ d: string }>(db, `select ((now() at time zone 'Asia/Dubai')::date - 1)::text as d`)).d;
}
/** SQL expression for a wall-clock time on a Dubai date. */
const dubai = (date: string, hhmm: string) => `('${date} ${hhmm}'::timestamp at time zone 'Asia/Dubai')`;
const dubaiMidnightAfter = (date: string) => `(('${date}'::date + 1)::timestamp at time zone 'Asia/Dubai')`;

/** Rewrite an open session's clock (superuser, triggers off) to simulate elapsed time. */
async function fabricate(sid: number, t: { started: string; activity: string; paused?: string }) {
  await withTriggersDisabled(
    db,
    `update workout_sessions
     set started_at = ${t.started}, last_activity_at = ${t.activity},
         paused_at = ${t.paused ?? 'null'}, status = '${t.paused ? 'paused' : 'in_progress'}'
     where id = ${sid}`,
  );
}

async function expectExpiry(sid: number, at: string, reason: string, pauseSeconds = 0) {
  const ov = await ownerOne(
    `select expires_at = ${at} as at_ok, expiry_reason from workout_session_overview where id = ${sid}`,
  );
  expect(ov).toEqual({ at_ok: true, expiry_reason: reason });
  expect((await ownerOne<{ n: number }>(`select expire_stale_workout_sessions() as n`)).n).toBe(1);
  const s = await one(
    db,
    `select status, ended_at = ${at} as ended_ok, paused_at is null as unpaused, accumulated_pause_seconds as pause
     from workout_sessions where id = ${sid}`,
  );
  expect(s).toEqual({ status: 'expired', ended_ok: true, unpaused: true, pause: pauseSeconds });
}

// ------------------------------------------------------------------ tests ----
describe('starting a workout', () => {
  it('AUD-15: start_workout_from_plan copies the plan in order and snapshots its name', async () => {
    const sid = await startPlan();
    const s = await one(
      db,
      `select status, title, started_at > now() - interval '1 minute' as fresh, last_activity_at >= started_at as ordered
       from workout_sessions where id = ${sid}`,
    );
    expect(s).toEqual({ status: 'in_progress', title: 'Back + Biceps', fresh: true, ordered: true });

    const sets = await setsOf(sid);
    expect(sets).toHaveLength(18);
    expect(new Set(sets.map((x) => x.status))).toEqual(new Set(['planned']));
    expect([...new Set(sets.map((x) => x.pos))]).toEqual([1, 2, 3, 4, 5, 6]);
    expect(await exerciseStatuses(sid)).toEqual(Array(6).fill('pending'));

    // Renaming the plan later must not rewrite the workout's history.
    await owner(() => db.exec(`update workout_plans set name = 'Pull day' where name = 'Back + Biceps'`));
    expect((await one<{ title: string }>(db, `select title from workout_sessions where id = ${sid}`)).title).toBe('Back + Biceps');
  });

  it('AUD-06: a directly inserted session starts now and in progress; completed or demo inserts are refused', async () => {
    expect(await ownerErr(`insert into workout_sessions (title, status, ended_at) values ('Done', 'completed', now())`)).toMatch(
      /must start in progress/,
    );
    expect(await ownerErr(`insert into workout_sessions (title, is_demo) values ('Demo', true)`)).toMatch(/Demonstration workouts/);

    await owner(() =>
      db.exec(
        `insert into workout_sessions (title, started_at, last_activity_at) values ('Backdated', now() - interval '5 hours', now() - interval '5 hours')`,
      ),
    );
    const s = await one(db, `select status, started_at > now() - interval '1 minute' as fresh from workout_sessions where title = 'Backdated'`);
    expect(s).toEqual({ status: 'in_progress', fresh: true });
  });

  it('only one workout can be open at a time, and an archived plan cannot be started', async () => {
    await startPlan();
    expect(await errorOf(startPlan())).toMatch(/Another workout is already active/);
    expect(await ownerErr(`select start_empty_workout('Extra')`)).toMatch(/Another workout is already active/);

    const fresh = await cloneDb(template);
    try {
      await asOwner(fresh, () => fresh.exec(`update workout_plans set is_active = false`));
      expect(await errorOf(asOwner(fresh, () => fresh.exec(`select start_workout_from_plan(1)`)))).toMatch(/archived/);
    } finally {
      await fresh.close();
    }
  });

  it('a quick workout gets a default title; exercises are appended with planned sets', async () => {
    const sid = (await ownerOne<{ id: number }>(`select start_empty_workout('  ')::int as id`)).id;
    expect((await one<{ title: string }>(db, `select title from workout_sessions where id = ${sid}`)).title).toBe('Quick workout');

    await owner(() =>
      db.exec(`select add_exercise_to_workout(${sid}, (select id from exercises where name = 'Barbell Curl'), 2);
               select add_exercise_to_workout(${sid}, (select id from exercises where name = 'Lat Pulldown'));`),
    );
    expect((await setsOf(sid)).map((x) => [x.pos, x.set_number])).toEqual([
      [1, 1],
      [1, 2],
      [2, 1],
      [2, 2],
      [2, 3],
    ]);

    await owner(() => db.exec(`update exercises set is_active = false where name = 'Seated Cable Row'`));
    expect(await ownerErr(`select add_exercise_to_workout(${sid}, (select id from exercises where name = 'Seated Cable Row'))`)).toMatch(
      /archived/,
    );
    expect(await ownerErr(`select add_exercise_to_workout(${sid}, (select id from exercises where name = 'Barbell Curl'), 0)`)).toMatch(
      /between 1 and 20/,
    );
  });
});

describe('recording sets', () => {
  it('AUD-03: an exercise status follows its sets (pending → in_progress → completed)', async () => {
    const sid = await startPlan();
    const first = (await setsOf(sid)).filter((x) => x.pos === 1);
    await completeSet(first[0]!.id);
    expect((await exerciseStatuses(sid))[0]).toBe('in_progress');
    await completeSet(first[1]!.id);
    await completeSet(first[2]!.id);
    expect((await exerciseStatuses(sid))[0]).toBe('completed');
  });

  it('AUD-03: skipping an exercise skips its planned sets; making them planned again resumes it', async () => {
    const sid = await startPlan();
    const sets = await setsOf(sid);
    const we2 = sets.find((x) => x.pos === 2)!.we_id;

    await owner(() => db.exec(`update workout_sets set status = 'skipped' where workout_exercise_id = ${we2} and status = 'planned'`));
    expect((await exerciseStatuses(sid))[1]).toBe('skipped');
    await owner(() => db.exec(`update workout_sets set status = 'planned' where workout_exercise_id = ${we2} and status = 'skipped'`));
    expect((await exerciseStatuses(sid))[1]).toBe('pending');

    // Partly done, rest skipped → the exercise counts as completed.
    const third = sets.filter((x) => x.pos === 3);
    await completeSet(third[0]!.id);
    await owner(() =>
      db.exec(`update workout_sets set status = 'skipped' where workout_exercise_id = ${third[0]!.we_id} and status = 'planned'`),
    );
    expect((await exerciseStatuses(sid))[2]).toBe('completed');
  });

  it('AUD-03: an exercise status cannot be set by hand against its sets', async () => {
    const sid = await startPlan();
    expect(await ownerErr(`update workout_exercises set status = 'completed' where session_id = ${sid} and position = 1`)).toMatch(
      /follows its sets/,
    );
    expect(await ownerErr(`update workout_exercises set status = 'skipped' where session_id = ${sid} and position = 1`)).toMatch(
      /follows its sets/,
    );
    expect(
      await ownerErr(
        `insert into workout_exercises (session_id, exercise_id, position, planned_sets, status) values (${sid}, 1, 99, 1, 'completed')`,
      ),
    ).toMatch(/starts as pending/);
  });

  it('AUD-14: planned and skipped sets never carry performed_at; undoing a set keeps the entered numbers', async () => {
    const sid = await startPlan();
    const [a, b] = await setsOf(sid);
    await completeSet(a!.id);
    expect((await one<{ ok: boolean }>(db, `select performed_at is not null as ok from workout_sets where id = ${a!.id}`)).ok).toBe(true);

    await owner(() => db.exec(`update workout_sets set status = 'planned' where id = ${a!.id}`));
    expect(await one(db, `select performed_at is null as cleared, weight_kg::float as kg, reps from workout_sets where id = ${a!.id}`)).toEqual({
      cleared: true,
      kg: 50,
      reps: 10,
    });

    await owner(() => db.exec(`update workout_sets set status = 'skipped', performed_at = now() where id = ${b!.id}`));
    expect((await one<{ ok: boolean }>(db, `select performed_at is null as ok from workout_sets where id = ${b!.id}`)).ok).toBe(true);
  });

  it('AUD-17: a completed set needs weight and reps; implausible values are rejected', async () => {
    const sid = await startPlan();
    const [a] = await setsOf(sid);
    expect(await ownerErr(`update workout_sets set status = 'completed' where id = ${a!.id}`)).toMatch(/workout_sets_completed_complete/);
    expect(await ownerErr(`update workout_sets set status = 'completed', weight_kg = 1001, reps = 5 where id = ${a!.id}`)).toMatch(
      /workout_sets_weight_max/,
    );
    expect(await ownerErr(`update workout_sets set status = 'completed', weight_kg = 100, reps = 1001 where id = ${a!.id}`)).toMatch(
      /workout_sets_reps_max/,
    );
    expect(await ownerErr(`insert into body_weight (weight_kg) values (7.5)`)).toMatch(/body_weight_weight_range/);
    expect(await ownerErr(`insert into body_weight (weight_kg) values (450)`)).toMatch(/body_weight_weight_range/);
    expect(await ownerErr(`insert into body_weight (weight_kg) values (74.3)`)).toBeNull();
  });
});

describe('removing things during a workout', () => {
  it('AUD-12: completed sets and an exercise’s last set cannot be deleted; extra planned sets can', async () => {
    const sid = await startPlan();
    const sets = await setsOf(sid);
    const ex1 = sets.filter((x) => x.pos === 1);
    await completeSet(ex1[0]!.id);
    expect(await ownerErr(`delete from workout_sets where id = ${ex1[0]!.id}`)).toMatch(/completed set cannot be deleted/);
    expect(await ownerErr(`delete from workout_sets where id = ${ex1[2]!.id}`)).toBeNull();

    const ex2 = sets.filter((x) => x.pos === 2);
    await owner(() => db.exec(`delete from workout_sets where id = ${ex2[0]!.id}`));
    await owner(() => db.exec(`delete from workout_sets where id = ${ex2[1]!.id}`));
    expect(await ownerErr(`delete from workout_sets where id = ${ex2[2]!.id}`)).toMatch(/at least one set/);
  });

  it('AUD-12: an exercise with completed sets cannot be removed; an untouched one can (with its sets)', async () => {
    const sid = await startPlan();
    const sets = await setsOf(sid);
    await completeSet(sets[0]!.id);
    expect(await ownerErr(`delete from workout_exercises where id = ${sets[0]!.we_id}`)).toMatch(/cannot be removed/);

    const we6 = sets.find((x) => x.pos === 6)!.we_id;
    expect(await ownerErr(`delete from workout_exercises where id = ${we6}`)).toBeNull();
    expect((await one<{ n: number }>(db, `select count(*)::int as n from workout_sets where workout_exercise_id = ${we6}`)).n).toBe(0);
  });

  it('UI-18: a workout with no set done can be discarded with everything in it; one with a done set cannot', async () => {
    const quick = (await ownerOne<{ id: number }>(`select start_empty_workout('Oops')::int as id`)).id;
    expect(await ownerErr(`delete from workout_sessions where id = ${quick}`)).toBeNull();

    // A plan started by mistake: the copied exercises and their planned or skipped sets go with it.
    const sid = await startPlan();
    const sets = await setsOf(sid);
    await owner(() => db.exec(`update workout_sets set status = 'skipped' where id = ${sets[0]!.id}`));
    expect(await ownerErr(`delete from workout_sessions where id = ${sid}`)).toBeNull();
    expect(
      await one(
        db,
        `select (select count(*)::int from workout_exercises where session_id = ${sid}) as exercises,
                (select count(*)::int from workout_sets where id in (${sets.map((x) => x.id).join(', ')})) as sets`,
      ),
    ).toEqual({ exercises: 0, sets: 0 });

    // Cancelled with nothing done: it can still be deleted afterwards.
    const cancelled = await startPlan();
    await owner(() => db.exec(`select cancel_workout_session(${cancelled})`));
    expect(await ownerErr(`delete from workout_sessions where id = ${cancelled}`)).toBeNull();

    // One done set makes it history, open or closed.
    const real = await startPlan();
    await completeSet((await setsOf(real))[0]!.id);
    expect(await ownerErr(`delete from workout_sessions where id = ${real}`)).toMatch(/completed sets cannot be deleted/);
    await owner(() => db.exec(`select cancel_workout_session(${real})`));
    expect(await ownerErr(`delete from workout_sessions where id = ${real}`)).toMatch(/completed sets cannot be deleted/);
    expect((await one<{ n: number }>(db, `select count(*)::int as n from workout_sessions where id = ${real}`)).n).toBe(1);
  });
});

describe('finishing a workout', () => {
  it('completes once every set is done or skipped (optionally skipping the rest in one call)', async () => {
    const sid = await startPlan();
    for (const s of (await setsOf(sid)).filter((x) => x.pos === 1)) await completeSet(s.id, 60, 8);

    expect(await ownerErr(`select complete_workout_session(${sid})`)).toMatch(/Complete or skip every planned set/);
    expect(await ownerErr(`select complete_workout_session(${sid}, true)`)).toBeNull();
    expect(await one(db, `select status, ended_at is not null as ended from workout_sessions where id = ${sid}`)).toEqual({
      status: 'completed',
      ended: true,
    });
    expect(await exerciseStatuses(sid)).toEqual(['completed', 'skipped', 'skipped', 'skipped', 'skipped', 'skipped']);
  });

  it('AUD-04: a workout with nothing recorded cannot be completed — it is cancelled instead', async () => {
    const sid = await startPlan();
    expect(await ownerErr(`select complete_workout_session(${sid}, true)`)).toMatch(/Nothing was recorded/);
    // The failed call is atomic: its "skip remaining" step was rolled back as well.
    const planned = await one<{ n: number }>(
      db,
      `select count(*)::int as n from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id
       where we.session_id = ${sid} and ws.status = 'planned'`,
    );
    expect(planned.n).toBe(18);

    expect(await ownerErr(`select cancel_workout_session(${sid})`)).toBeNull();
    expect((await one<{ status: string }>(db, `select status from workout_sessions where id = ${sid}`)).status).toBe('cancelled');
  });

  it('pausing blocks recording; resuming adds the pause to accumulated_pause_seconds', async () => {
    const sid = await startPlan();
    const [a] = await setsOf(sid);
    await owner(() => db.exec(`select pause_workout_session(${sid})`));
    expect(await ownerErr(`update workout_sets set status = 'completed', weight_kg = 50, reps = 10 where id = ${a!.id}`)).toMatch(
      /active, unpaused session/,
    );
    expect(await ownerErr(`select complete_workout_session(${sid})`)).toMatch(/Only an active, unpaused session/);

    // Pretend the pause began 10 minutes ago (0 if that would cross Dubai midnight).
    const { shift } = await one<{ shift: number }>(
      db,
      `select case when (now() at time zone 'Asia/Dubai')::time >= time '00:20' then 600 else 0 end as shift`,
    );
    await withTriggersDisabled(
      db,
      `update workout_sessions set started_at = started_at - make_interval(secs => ${shift + 60}),
         last_activity_at = last_activity_at - make_interval(secs => ${shift}), paused_at = paused_at - make_interval(secs => ${shift})
       where id = ${sid}`,
    );
    await owner(() => db.exec(`select resume_workout_session(${sid})`));
    const r = await one<{ status: string; cleared: boolean; pause: number }>(
      db,
      `select status, paused_at is null as cleared, accumulated_pause_seconds as pause from workout_sessions where id = ${sid}`,
    );
    expect(r.status).toBe('in_progress');
    expect(r.cleared).toBe(true);
    expect(r.pause).toBeGreaterThanOrEqual(shift);
    expect(r.pause).toBeLessThan(shift + 60);
  });
});

describe('server-owned timing and immutable history', () => {
  it('AUD-07: timing columns of an open workout cannot be edited directly', async () => {
    const sid = await startPlan();
    expect(await ownerErr(`update workout_sessions set started_at = started_at - interval '1 minute' where id = ${sid}`)).toMatch(
      /managed by the database/,
    );
    expect(await ownerErr(`update workout_sessions set accumulated_pause_seconds = 30 where id = ${sid}`)).toMatch(
      /managed by the database/,
    );
    expect(await ownerErr(`update workout_sessions set last_activity_at = last_activity_at - interval '1 second' where id = ${sid}`)).toMatch(
      /cannot move backwards/,
    );
    expect(
      await ownerErr(`update workout_sessions set status = 'paused', started_at = started_at - interval '1 minute' where id = ${sid}`),
    ).toMatch(/Only the status can change/);
    expect(await ownerErr(`update workout_sessions set title = 'Heavy pull', notes = 'felt good' where id = ${sid}`)).toBeNull();
  });

  it('AUD-07: a stale workout cannot be revived by touching last_activity_at', async () => {
    const sid = await startPlan();
    const d = await yesterday();
    await fabricate(sid, { started: dubai(d, '10:00'), activity: dubai(d, '10:20') });
    expect(await ownerErr(`update workout_sessions set last_activity_at = now() where id = ${sid}`)).toMatch(/has expired/);
    expect(await ownerErr(`update workout_sessions set notes = 'still here?' where id = ${sid}`)).toMatch(/has expired/);
  });

  it('AUD-05: a closed workout keeps its timing, status and sets; only title and notes can change', async () => {
    const sid = await startPlan();
    const sets = await setsOf(sid);
    await completeSet(sets[0]!.id);
    await owner(() => db.exec(`select complete_workout_session(${sid}, true)`));

    expect(await ownerErr(`update workout_sessions set started_at = started_at - interval '20 minutes' where id = ${sid}`)).toMatch(
      /only its title and notes/,
    );
    expect(await ownerErr(`update workout_sessions set accumulated_pause_seconds = 99 where id = ${sid}`)).toMatch(/only its title and notes/);
    expect(await ownerErr(`update workout_sessions set is_demo = true where id = ${sid}`)).toMatch(/only its title and notes/);
    expect(await ownerErr(`update workout_sessions set status = 'cancelled' where id = ${sid}`)).toMatch(/cannot change status/);
    expect(await ownerErr(`update workout_sessions set notes = 'Felt strong', title = 'Pull day' where id = ${sid}`)).toBeNull();
    expect(await ownerErr(`update workout_sets set weight_kg = 99 where id = ${sets[0]!.id}`)).toMatch(/active, unpaused session/);
    expect(await ownerErr(`delete from workout_sets where id = ${sets[1]!.id}`)).toMatch(/cannot be edited after the session/);
  });

  it('AUD-09: lowering the maximum duration later does not lock older, longer workouts', async () => {
    const sid = await startPlan();
    await completeSet((await setsOf(sid))[0]!.id);
    await owner(() => db.exec(`select complete_workout_session(${sid}, true)`));
    await withTriggersDisabled(
      db,
      `update workout_sessions set started_at = ended_at - interval '170 minutes', last_activity_at = ended_at where id = ${sid}`,
    );
    await db.exec(`update tracker_settings set max_session_minutes = 60`);
    expect(await ownerErr(`update workout_sessions set notes = 'Long one' where id = ${sid}`)).toBeNull();
  });

  it('AUD-10: a missing settings row stops the lifecycle instead of silently disabling the limits', async () => {
    await db.exec(`delete from tracker_settings`);
    expect(await errorOf(startPlan())).toMatch(/tracker_settings has no configuration row/);
  });
});

describe('automatic expiry (deterministic clock times on yesterday’s Dubai date)', () => {
  it('inactivity: ends 60 minutes after the last activity', async () => {
    const sid = await startPlan();
    const d = await yesterday();
    await fabricate(sid, { started: dubai(d, '10:00'), activity: dubai(d, '10:20') });
    await expectExpiry(sid, dubai(d, '11:20'), 'inactivity');
  });

  it('maximum duration: ends 180 minutes after the start, even with continuous activity', async () => {
    const sid = await startPlan();
    const d = await yesterday();
    await fabricate(sid, { started: dubai(d, '10:00'), activity: dubai(d, '12:50') });
    await expectExpiry(sid, dubai(d, '13:00'), 'max_duration');
  });

  it('pause limit: a paused workout ends 30 minutes into the pause, with the pause counted', async () => {
    const sid = await startPlan();
    const d = await yesterday();
    await fabricate(sid, { started: dubai(d, '10:00'), activity: dubai(d, '10:30'), paused: dubai(d, '10:30') });
    await expectExpiry(sid, dubai(d, '11:00'), 'pause', 1800);
  });

  it('midnight: a late workout ends at midnight in Asia/Dubai', async () => {
    const sid = await startPlan();
    const d = await yesterday();
    await fabricate(sid, { started: dubai(d, '22:30'), activity: dubai(d, '23:50') });
    await expectExpiry(sid, dubaiMidnightAfter(d), 'midnight');
  });

  it('AUD-08: nothing can be recorded or deleted in a stale workout', async () => {
    const sid = await startPlan();
    const sets = await setsOf(sid);
    const d = await yesterday();
    await fabricate(sid, { started: dubai(d, '10:00'), activity: dubai(d, '10:20') });

    expect(await ownerErr(`delete from workout_sets where id = ${sets[2]!.id}`)).toMatch(/has expired/);
    expect(await ownerErr(`update workout_sets set status = 'completed', weight_kg = 40, reps = 8 where id = ${sets[0]!.id}`)).toMatch(
      /has expired/,
    );
    // Lifecycle RPCs expire the session first, then refuse (the error rolls the call back;
    // the app then calls expire_stale_workout_sessions, as the cron job would).
    expect(await ownerErr(`select complete_workout_session(${sid})`)).toMatch(/Only an active, unpaused session/);
    expect((await ownerOne<{ n: number }>(`select expire_stale_workout_sessions() as n`)).n).toBe(1);
  });

  it('a fresh workout is left alone by the expiry job and cannot be marked expired by hand', async () => {
    const sid = await startPlan();
    expect((await ownerOne<{ n: number }>(`select expire_stale_workout_sessions() as n`)).n).toBe(0);
    expect(await ownerErr(`update workout_sessions set status = 'expired' where id = ${sid}`)).toMatch(
      /cannot be marked expired before/,
    );
  });

  it('AUD-20: the single deadline rule picks the earliest limit (ties: pause, inactivity, duration, midnight)', async () => {
    const check = async (started: string, activity: string, paused: string | null, at: string, reason: string) => {
      const r = await one(
        db,
        `select expires_at = '${at}'::timestamptz as at_ok, reason
         from private.workout_session_deadline('${started}', '${activity}', ${paused ? `'${paused}'` : 'null'})`,
      );
      expect(r).toEqual({ at_ok: true, reason });
    };
    await check('2026-03-10 10:00+04', '2026-03-10 10:20+04', null, '2026-03-10 11:20+04', 'inactivity');
    await check('2026-03-10 10:00+04', '2026-03-10 12:50+04', null, '2026-03-10 13:00+04', 'max_duration');
    await check('2026-03-10 10:00+04', '2026-03-10 10:30+04', '2026-03-10 10:30+04', '2026-03-10 11:00+04', 'pause');
    await check('2026-03-10 22:30+04', '2026-03-10 23:50+04', null, '2026-03-11 00:00+04', 'midnight');
    await check('2026-03-10 10:00+04', '2026-03-10 12:00+04', '2026-03-10 12:30+04', '2026-03-10 13:00+04', 'pause');
  });
});

describe('plans', () => {
  it('AUD-11: a plan with workout history can be archived but not deleted; an unused plan can be deleted', async () => {
    await startPlan();
    expect(await ownerErr(`delete from workout_plans where name = 'Back + Biceps'`)).toMatch(/workout_sessions_workout_plan_id_fkey/);
    expect(await ownerErr(`update workout_plans set is_active = false where name = 'Back + Biceps'`)).toBeNull();

    const pid = (
      await ownerOne<{ id: number }>(
        `select save_workout_plan(null, 'Arms', null, jsonb_build_array(jsonb_build_object('exercise_id', (select id from exercises where name = 'Barbell Curl'))))::int as id`,
      )
    ).id;
    expect(await ownerErr(`delete from workout_plans where id = ${pid}`)).toBeNull();
  });

  it('AUD-13: save_workout_plan reorders and replaces a plan’s exercises in one step', async () => {
    const pid = (await one<{ id: number }>(db, `select id::int as id from workout_plans where name = 'Back + Biceps'`)).id;
    const reversed = `(select jsonb_agg(jsonb_build_object('exercise_id', exercise_id, 'planned_sets', 4) order by position desc)
                       from workout_plan_exercises where workout_plan_id = ${pid})`;
    expect(await ownerErr(`select save_workout_plan(${pid}, 'Back + Biceps', 'reversed', ${reversed})`)).toBeNull();

    const rows = (
      await db.query(
        `select e.name, pe.position, pe.planned_sets from workout_plan_exercises pe join exercises e on e.id = pe.exercise_id
         where pe.workout_plan_id = ${pid} order by pe.position`,
      )
    ).rows;
    expect(rows).toHaveLength(6);
    expect(rows[0]).toEqual({ name: 'Seated Biceps Curl', position: 1, planned_sets: 4 });
    expect(rows[5]).toEqual({ name: 'Lat Pulldown', position: 6, planned_sets: 4 });

    expect(await ownerErr(`select save_workout_plan(${pid}, 'Back + Biceps', null, '[]'::jsonb)`)).toMatch(/at least one exercise/);
    expect(
      await ownerErr(
        `select save_workout_plan(${pid}, 'Back + Biceps', null, jsonb_build_array(jsonb_build_object('exercise_id', 1), jsonb_build_object('exercise_id', 1)))`,
      ),
    ).toMatch(/only once/);
    expect(
      await ownerErr(`select save_workout_plan(null, '  back + biceps ', null, jsonb_build_array(jsonb_build_object('exercise_id', 1)))`),
    ).toMatch(/workout_plans_name_ci_uq/);
  });
});

describe('demonstration data', () => {
  it('AUD-16: the migration flags existing DEMO DATA rows and back-fills titles from the plan', async () => {
    const legacy = await buildDb({ upTo: BASELINE, seed: false, users: false });
    try {
      await withTriggersDisabled(
        legacy,
        `insert into workout_plans (name) values ('Back + Biceps');
         insert into workout_sessions (status, started_at, ended_at, last_activity_at, notes, workout_plan_id) values
           ('completed', now() - interval '2 hours', now() - interval '1 hour', now() - interval '1 hour', 'DEMO DATA ONLY - sample', 1),
           ('completed', now() - interval '30 hours', now() - interval '29 hours', now() - interval '29 hours', 'Real workout', null);
         insert into body_weight (weight_kg, notes, measured_at) values (74.2, 'DEMO DATA ONLY', now() - interval '1 day'), (80, null, now())`,
      );
      await applyMigrations(legacy, { after: BASELINE });
      expect(
        await one(
          legacy,
          `select (select array_agg(is_demo order by id) from workout_sessions) as sessions,
                  (select array_agg(title order by id) from workout_sessions) as titles,
                  (select array_agg(is_demo order by id) from body_weight) as weights`,
        ),
      ).toEqual({ sessions: [true, false], titles: ['Back + Biceps', 'Workout'], weights: [true, false] });
    } finally {
      await legacy.close();
    }
  });
});

describe('reporting views', () => {
  it('AUD-18: session overview — active time excludes pauses, volume excludes bodyweight exercises', async () => {
    const sid = await startPlan();
    const sets = await setsOf(sid);
    await completeSet(sets.find((x) => x.pos === 1)!.id, 50, 10); // Lat Pulldown: 500 kg
    await completeSet(sets.find((x) => x.pos === 4)!.id, 10, 12); // Back extension (+10 kg): bodyweight → no tonnage
    await owner(() => db.exec(`select complete_workout_session(${sid}, true)`));
    await withTriggersDisabled(
      db,
      `update workout_sessions set started_at = ended_at - interval '50 minutes', accumulated_pause_seconds = 600 where id = ${sid}`,
    );

    const ov = await ownerOne(
      `select active_seconds, exercise_count, completed_exercises, skipped_exercises, completed_sets, skipped_sets,
              remaining_sets, total_reps, volume_kg::float as volume, expires_at
       from workout_session_overview where id = ${sid}`,
    );
    expect(ov).toEqual({
      active_seconds: 2400,
      exercise_count: 6,
      completed_exercises: 2,
      skipped_exercises: 4,
      completed_sets: 2,
      skipped_sets: 16,
      remaining_sets: 0,
      total_reps: 22,
      volume: 500,
      expires_at: null,
    });
  });

  it('set log — volume and estimated 1RM only for completed sets of loaded exercises with at most 12 reps', async () => {
    const sid = await startPlan();
    const sets = await setsOf(sid);
    const ex1 = sets.filter((x) => x.pos === 1);
    const bw = sets.find((x) => x.pos === 4)!;
    await completeSet(ex1[0]!.id, 100, 1);
    await completeSet(ex1[1]!.id, 80, 10);
    await completeSet(ex1[2]!.id, 50, 15);
    await completeSet(bw.id, 0, 15);

    const rows = (
      await owner(() =>
        db.query(
          `select set_id::int as id, volume_kg::float as volume, estimated_1rm_kg::float as e1rm
           from workout_set_log where session_id = ${sid} and status = 'completed' order by set_id`,
        ),
      )
    ).rows;
    const expected = [
      { id: ex1[0]!.id, volume: 100, e1rm: 100 },
      { id: ex1[1]!.id, volume: 800, e1rm: 106.7 },
      { id: ex1[2]!.id, volume: 750, e1rm: null },
      { id: bw.id, volume: null, e1rm: null },
    ].sort((p, q) => p.id - q.id);
    expect(rows).toEqual(expected);
  });

  it('exercise catalog and plan overview expose usage, so the UI offers archive instead of delete', async () => {
    const sid = await startPlan();
    await completeSet((await setsOf(sid))[0]!.id);
    await owner(() => db.exec(`select complete_workout_session(${sid}, true)`));

    const cat = (
      await owner(() =>
        db.query(`select name, plan_count, history_count, last_performed_at is not null as performed from exercise_catalog order by id`),
      )
    ).rows;
    expect(cat[0]).toEqual({ name: 'Lat Pulldown', plan_count: 1, history_count: 1, performed: true });
    expect(cat[5]).toEqual({ name: 'Seated Biceps Curl', plan_count: 1, history_count: 1, performed: false });

    expect(
      await ownerOne(
        `select exercise_count, planned_set_count, session_count, has_history from workout_plan_overview where name = 'Back + Biceps'`,
      ),
    ).toEqual({ exercise_count: 6, planned_set_count: 18, session_count: 1, has_history: true });
  });
});
