/**
 * LOGGING A PAST WORKOUT: 20261211103318_log_past_workouts (UI-24).
 *
 * A workout done without the app at hand is logged afterwards with
 * log_past_workout: closed, with the start and end typed in, and its done sets.
 * These tests prove what it saves, the rules it keeps (ended, at most the maximum
 * length, by midnight, no overlap, each set's measure), that nothing else can
 * insert a closed or back-dated workout, that a logged workout is closed like any
 * other, and that it can be deleted. All writes run as the signed-in owner.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asOwner, buildDb, cloneDb, errorOf, one, snapshotDb, withTriggersDisabled } from './harness';

let template: Blob;
let db: PGlite;

beforeAll(async () => {
  const base = await buildDb();
  await asOwner(base, () =>
    base.exec(
      `insert into exercises (name, primary_muscle, equipment, kind) values ('Running', 'Legs', 'Treadmill', 'cardio'), ('Plank', 'Core', null, 'timed');
       insert into exercises (name, primary_muscle, is_active) values ('Old Row', 'Back', false);`,
    ),
  );
  template = await snapshotDb(base);
  await base.close();
});
beforeEach(async () => {
  db = await cloneDb(template);
});
afterEach(async () => {
  await db.close();
});

const run = (sql: string) => asOwner(db, () => db.exec(sql));
const fails = (sql: string) => errorOf(run(sql));
const get = <T = Record<string, unknown>>(sql: string) => asOwner(db, () => one<T>(db, sql));

/** A time yesterday in Dubai, as SQL: always in the past, and on one day. */
const yesterday = (hhmm: string) => `((((now() at time zone 'Asia/Dubai')::date - 1) + time '${hhmm}') at time zone 'Asia/Dubai')`;

const ids: Record<string, number> = {};
async function id(name: string): Promise<number> {
  ids[name] ??= (await get<{ id: number }>(`select id::int as id from exercises where name = '${name}'`)).id;
  return ids[name]!;
}

interface Log {
  title?: string;
  plan?: string;
  start?: string;
  end?: string;
  notes?: string;
  exercises: { exercise_id: number; sets: object[] }[];
}
const text = (v: string | undefined) => (v === undefined ? 'null' : `'${v}'`);
const call = (o: Log) =>
  `select log_past_workout(${text(o.title)}, ${o.plan ?? 'null'}, ${o.start ?? yesterday('18:00')}, ${o.end ?? yesterday('19:00')}, ${text(o.notes)},
     '${JSON.stringify(o.exercises)}'::jsonb)::int as id`;
const log = async (o: Log) => (await get<{ id: number }>(call(o))).id;
const logFails = (o: Log) => errorOf(get(call(o)));

const lat = async (...sets: [number, number][]) => ({ exercise_id: await id('Lat Pulldown'), sets: sets.map(([weight_kg, reps]) => ({ weight_kg, reps })) });

describe('log_past_workout saves a finished workout', () => {
  it('closed, with the times typed in, its done sets, and the marker; the views count it', async () => {
    const sid = await log({
      title: 'Leg day',
      notes: 'From memory',
      exercises: [
        await lat([40, 10], [42.5, 8]),
        { exercise_id: await id('Plank'), sets: [{ duration_seconds: 60 }] },
        { exercise_id: await id('Running'), sets: [{ duration_seconds: 1500, distance_km: 4.2, speed_kmh: 10, incline_percent: 1 }] },
      ],
    });
    expect(
      await get(
        `select title, notes, status, logged_afterwards, started_at = ${yesterday('18:00')} as starts, ended_at = ${yesterday('19:00')} as ends,
                started_on = (now() at time zone 'Asia/Dubai')::date - 1 as on_the_day, active_seconds, exercise_count, completed_exercises,
                completed_sets, completed_cardio, total_reps, volume_kg::float8 as volume, timed_seconds, distance_km::float8 as km
         from workout_session_overview where id = ${sid}`,
      ),
    ).toEqual({
      title: 'Leg day',
      notes: 'From memory',
      status: 'completed',
      logged_afterwards: true,
      starts: true,
      ends: true,
      on_the_day: true,
      active_seconds: 3600,
      exercise_count: 3,
      completed_exercises: 3,
      completed_sets: 3,
      completed_cardio: 1,
      total_reps: 18,
      volume: 740,
      timed_seconds: 1560,
      km: 4.2,
    });
    // When each set was done is not known: every set carries the workout's end.
    expect(
      await get(
        `select count(*)::int as sets, bool_and(status = 'completed') as done, bool_and(performed_at = ${yesterday('19:00')}) as at_the_end
         from workout_set_log where session_id = ${sid}`,
      ),
    ).toEqual({ sets: 4, done: true, at_the_end: true });
    expect(await get(`select history_count from exercise_catalog where name = 'Lat Pulldown'`)).toEqual({ history_count: 1 });
  });

  it('a workout of a plan takes the plan name and counts in the plan history', async () => {
    const sid = await log({ plan: `(select id from workout_plans where name = 'Back + Biceps')`, exercises: [await lat([40, 10])] });
    expect(await get(`select title, workout_plan_id is not null as linked from workout_sessions where id = ${sid}`)).toEqual({
      title: 'Back + Biceps',
      linked: true,
    });
    expect(await get(`select session_count, last_started_at = ${yesterday('18:00')} as last from workout_plan_overview where name = 'Back + Biceps'`)).toEqual({
      session_count: 1,
      last: true,
    });
    expect(
      await get(
        `select title from workout_sessions where id = ${await log({ start: yesterday('20:00'), end: yesterday('20:30'), exercises: [await lat([40, 10])] })}`,
      ),
    ).toEqual({
      title: 'Workout',
    });
  });
});

describe('log_past_workout keeps the rules of a workout', () => {
  it('it has ended, ends after it starts, lasts at most the maximum, and ends by midnight', async () => {
    const exercises = [await lat([40, 10])];
    expect(await logFails({ start: `now() - interval '10 minutes'`, end: `now() + interval '10 minutes'`, exercises })).toMatch(
      /Only a workout that has already ended can be logged/,
    );
    expect(await logFails({ start: yesterday('19:00'), end: yesterday('18:00'), exercises })).toMatch(/A workout must end after it starts/);
    expect(await logFails({ start: yesterday('10:00'), end: yesterday('13:01'), exercises })).toMatch(/A workout can last at most 180 minutes/);
    expect(await logFails({ start: yesterday('23:30'), end: `${yesterday('23:30')} + interval '1 hour'`, exercises })).toMatch(
      /A workout must end by midnight of the day it started/,
    );
    expect(await logFails({ start: yesterday('21:00'), end: yesterday('24:00'), exercises })).toBeNull();
  });

  it('it has exercises, each with a set, none archived, and a plan that exists', async () => {
    expect(await logFails({ exercises: [] })).toMatch(/Add at least one exercise/);
    expect(await logFails({ exercises: [{ exercise_id: await id('Lat Pulldown'), sets: [] }] })).toMatch(/Each exercise needs at least one set/);
    expect(await logFails({ exercises: [{ exercise_id: await id('Old Row'), sets: [{ weight_kg: 40, reps: 10 }] }] })).toMatch(/This exercise is archived/);
    expect(await logFails({ plan: '999999', exercises: [await lat([40, 10])] })).toMatch(/Workout plan does not exist/);
  });

  it('each set records its exercise measure, within the usual limits; a refusal saves nothing', async () => {
    const plank = await id('Plank');
    const running = await id('Running');
    const latId = await id('Lat Pulldown');
    expect(await logFails({ exercises: [{ exercise_id: latId, sets: [{ duration_seconds: 60 }] }] })).toMatch(/A strength set records weight and reps/);
    expect(await logFails({ exercises: [{ exercise_id: latId, sets: [{ weight_kg: 40 }] }] })).toMatch(/workout_sets_completed_complete/);
    expect(await logFails({ exercises: [{ exercise_id: running, sets: [{ duration_seconds: 600, reps: 10 }] }] })).toMatch(/A cardio set records a time/);
    expect(await logFails({ exercises: [{ exercise_id: plank, sets: [{ duration_seconds: 60, distance_km: 1 }] }] })).toMatch(
      /A timed set records only a time/,
    );
    expect(await logFails({ exercises: [await lat([1200, 1])] })).toMatch(/workout_sets_weight_max/);
    expect(await get(`select count(*)::int as n from workout_sessions`)).toEqual({ n: 0 });
  });

  it('it overlaps no other workout, and the refusal names the one it overlaps', async () => {
    await log({ title: 'Leg day', exercises: [await lat([40, 10])] });
    expect(await logFails({ start: yesterday('18:30'), end: yesterday('19:30'), exercises: [await lat([40, 10])] })).toMatch(
      /This time overlaps another workout: Leg day on \d+ \w{3} \d{4} at 18:00/,
    );
    // Back to back is not an overlap.
    expect(await logFails({ start: yesterday('19:00'), end: yesterday('19:45'), exercises: [await lat([40, 10])] })).toBeNull();
  });

  // A workout running for 20 minutes would have ended at midnight before 00:20 Dubai time (ENG-07).
  const dubai = new Date(Date.now() + 4 * 3600_000);
  it.skipIf(dubai.getUTCHours() === 0 && dubai.getUTCMinutes() < 30)('it overlaps no workout that is running now', async () => {
    const { sid } = await get<{ sid: number }>(`select start_empty_workout('Now')::int as sid`);
    await withTriggersDisabled(
      db,
      `update workout_sessions set started_at = now() - interval '20 minutes', last_activity_at = now() - interval '1 minute' where id = ${sid}`,
    );
    expect(await logFails({ start: `now() - interval '15 minutes'`, end: `now() - interval '5 minutes'`, exercises: [await lat([40, 10])] })).toMatch(
      /This time overlaps another workout: Now on/,
    );
  });
});

describe('only log_past_workout can save a workout in the past', () => {
  it('a direct insert still starts now and in progress, and cannot mark itself logged afterwards', async () => {
    expect(
      await fails(
        `insert into workout_sessions (title, status, started_at, ended_at) values ('Fake', 'completed', ${yesterday('18:00')}, ${yesterday('19:00')})`,
      ),
    ).toMatch(/A workout must start in progress/);
    expect(await get(`insert into workout_sessions (title, logged_afterwards) values ('Live', true) returning logged_afterwards, status`)).toEqual({
      logged_afterwards: false,
      status: 'in_progress',
    });
  });

  it('the marker is cleared before log_past_workout returns: the same transaction cannot insert a closed workout', async () => {
    const exercises = [await lat([40, 10])];
    const after = await asOwner(db, () =>
      db.transaction(async (tx) => {
        await tx.query(call({ exercises }));
        const marker = (await tx.query<{ m: string | null }>(`select private.past_workout_being_logged() as m`)).rows[0]!.m;
        const insert = await errorOf(
          tx.query(
            `insert into workout_sessions (title, status, started_at, ended_at) values ('Fake', 'completed', ${yesterday('20:00')}, ${yesterday('21:00')})`,
          ),
        );
        return { marker, insert };
      }),
    );
    expect(after.marker).toBeNull();
    expect(after.insert).toMatch(/A workout must start in progress/);
  });
});

describe('a logged workout afterwards', () => {
  it('is closed: its sets, exercises and times cannot change; its title and notes can', async () => {
    const sid = await log({ exercises: [await lat([40, 10])] });
    const { set } = await get<{ set: number }>(
      `select ws.id::int as set from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id where we.session_id = ${sid}`,
    );
    expect(await fails(`update workout_sets set reps = 12 where id = ${set}`)).toMatch(/only change exercises or sets in an active, unpaused session/);
    expect(await fails(`select add_exercise_to_workout(${sid}, ${await id('Plank')}, 1)`)).toMatch(/only change exercises or sets in an active/);
    expect(await fails(`update workout_sessions set started_at = started_at - interval '1 hour' where id = ${sid}`)).toMatch(
      /A closed workout cannot be changed/,
    );
    expect(await fails(`update workout_sessions set logged_afterwards = false where id = ${sid}`)).toMatch(/A closed workout cannot be changed/);
    await run(`update workout_sessions set title = 'Legs', notes = 'Felt good' where id = ${sid}`);
    expect(await get(`select title, notes from workout_sessions where id = ${sid}`)).toEqual({ title: 'Legs', notes: 'Felt good' });
  });

  it('can be deleted with its sets, to log it again; a workout recorded live with a done set still cannot', async () => {
    const sid = await log({ exercises: [await lat([40, 10], [40, 9])] });
    await run(`delete from workout_sessions where id = ${sid}`);
    expect(await get(`select (select count(*)::int from workout_sessions) as workouts, (select count(*)::int from workout_sets) as sets`)).toEqual({
      workouts: 0,
      sets: 0,
    });

    const { live } = await get<{ live: number }>(`select start_empty_workout('Live')::int as live`);
    const { we } = await get<{ we: number }>(`select add_exercise_to_workout(${live}, ${await id('Lat Pulldown')}, 1)::int as we`);
    await run(`update workout_sets set status = 'completed', weight_kg = 40, reps = 10 where workout_exercise_id = ${we};
               select complete_workout_session(${live}, false);`);
    expect(await fails(`delete from workout_sessions where id = ${live}`)).toMatch(/A workout with completed sets cannot be deleted/);
  });
});
