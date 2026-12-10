/**
 * CARDIO TIME, SPEED AND INCLINE: 20261210220337_cardio_time_speed_and_incline.
 *
 * Cardio is planned by time and machine settings, not by sets (UI-26). These tests
 * prove what a cardio set may record (a speed and an incline, cardio only), that a
 * plan holds a cardio exercise as one set with optional targets, that starting the
 * plan copies the targets into the workout, that an exercise in a plan keeps its
 * type, and the numbers the views derive. All writes run as the signed-in owner,
 * as the app does.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { applyRollback, asOwner, buildDb, cloneDb, errorOf, listMigrations, one, snapshotDb } from './harness';

let template: Blob;
let db: PGlite;

beforeAll(async () => {
  const base = await buildDb();
  await asOwner(base, () =>
    base.exec(
      `insert into exercises (name, primary_muscle, equipment, kind) values ('Plank', 'Core', null, 'timed'), ('Running', 'Legs', 'Treadmill', 'cardio')`,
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
const rows = async (sql: string) => (await asOwner(db, () => db.query(sql))).rows;

async function exerciseId(name: string): Promise<number> {
  return (await get<{ id: number }>(`select id::int as id from exercises where name = '${name}'`)).id;
}

/** Saves a new plan through save_workout_plan, as the app does. */
const savePlan = (name: string, items: object[]) =>
  get<{ id: number }>(`select save_workout_plan(null, '${name}', '', '${JSON.stringify(items)}'::jsonb)::int as id`).then((r) => r.id);

/** Starts an empty workout with these exercises, `sets` planned sets each; returns the set ids by exercise name. */
async function workoutWith(sets: number, ...names: string[]): Promise<Record<string, number[]>> {
  const { sid } = await get<{ sid: number }>(`select start_empty_workout(null)::int as sid`);
  const ids: Record<string, number[]> = {};
  for (const name of names) {
    const { we } = await get<{ we: number }>(`select add_exercise_to_workout(${sid}, ${await exerciseId(name)}, ${sets})::int as we`);
    ids[name] = (await get<{ ids: number[] }>(`select array_agg(id::int order by set_number) as ids from workout_sets where workout_exercise_id = ${we}`)).ids;
  }
  return ids;
}

const workoutSets = async (name: string, sets: number) => (await workoutWith(sets, name))[name]!;

describe('cardio sets: speed and incline', () => {
  it('a cardio set records the speed and incline set on the machine; strength and timed sets cannot', async () => {
    const ids = await workoutWith(1, 'Running', 'Plank', 'Lat Pulldown');
    const [running, plank, lat] = [ids['Running']![0], ids['Plank']![0], ids['Lat Pulldown']![0]];
    expect(
      await fails(`update workout_sets set status = 'completed', duration_seconds = 1800, speed_kmh = 10, incline_percent = 2 where id = ${running}`),
    ).toBeNull();
    expect(await get(`select speed_kmh::float8 as speed, incline_percent::float8 as incline from workout_sets where id = ${running}`)).toEqual({
      speed: 10,
      incline: 2,
    });
    expect(await fails(`update workout_sets set speed_kmh = 5 where id = ${plank}`)).toMatch(/A timed set records only a time/);
    expect(await fails(`update workout_sets set incline_percent = 1 where id = ${plank}`)).toMatch(/A timed set records only a time/);
    expect(await fails(`update workout_sets set incline_percent = 1 where id = ${lat}`)).toMatch(/A strength set records weight and reps/);
    expect(await fails(`update workout_sets set speed_kmh = 8 where id = ${lat}`)).toMatch(/A strength set records weight and reps/);
  });

  it('speed and incline must be plausible', async () => {
    const [id] = await workoutSets('Running', 1);
    expect(await fails(`update workout_sets set speed_kmh = 0 where id = ${id}`)).toMatch(/workout_sets_speed_range/);
    expect(await fails(`update workout_sets set speed_kmh = 100.1 where id = ${id}`)).toMatch(/workout_sets_speed_range/);
    expect(await fails(`update workout_sets set speed_kmh = 0.1 where id = ${id}`)).toBeNull();
    expect(await fails(`update workout_sets set incline_percent = -1 where id = ${id}`)).toMatch(/workout_sets_incline_range/);
    expect(await fails(`update workout_sets set incline_percent = 40.5 where id = ${id}`)).toMatch(/workout_sets_incline_range/);
    expect(await fails(`update workout_sets set incline_percent = 0 where id = ${id}`)).toBeNull();
  });

  it('a done cardio set still needs a time: a speed alone is not enough', async () => {
    const [id] = await workoutSets('Running', 1);
    expect(await fails(`update workout_sets set status = 'completed', speed_kmh = 10, incline_percent = 2 where id = ${id}`)).toMatch(
      /workout_sets_completed_complete/,
    );
  });

  it('no set holds weight or reps together with a speed or incline, even with the guard triggers off', async () => {
    const [id] = await workoutSets('Lat Pulldown', 1);
    const error = await errorOf(
      db.exec(`set session_replication_role = replica;
               update workout_sets set weight_kg = 50, incline_percent = 2 where id = ${id};`),
    );
    await db.exec(`set session_replication_role = origin`);
    expect(error).toMatch(/workout_sets_one_measure/);
  });
});

describe('cardio in plans', () => {
  it('a cardio exercise is one planned set with an optional target time, speed and incline', async () => {
    const running = await exerciseId('Running');
    const lat = await exerciseId('Lat Pulldown');
    const plan = await savePlan('Legs and run', [
      { exercise_id: lat, planned_sets: 4, notes: '' },
      { exercise_id: running, planned_sets: 3, notes: '', target_duration_seconds: 1800, target_speed_kmh: 10, target_incline_percent: 2.5 },
    ]);
    expect(
      await rows(`select planned_sets, target_duration_seconds, target_speed_kmh::float8 as speed, target_incline_percent::float8 as incline
                  from workout_plan_exercises where workout_plan_id = ${plan} order by position`),
    ).toEqual([
      { planned_sets: 4, target_duration_seconds: null, speed: null, incline: null },
      { planned_sets: 1, target_duration_seconds: 1800, speed: 10, incline: 2.5 },
    ]);
    // Targets are optional.
    expect(await errorOf(savePlan('Just a run', [{ exercise_id: running, notes: '' }]))).toBeNull();
  });

  it('only a cardio exercise has targets, in a plan or a workout, and they must be plausible', async () => {
    const lat = await exerciseId('Lat Pulldown');
    const plank = await exerciseId('Plank');
    const running = await exerciseId('Running');
    expect(await errorOf(savePlan('Wrong', [{ exercise_id: lat, planned_sets: 3, target_duration_seconds: 60 }]))).toMatch(
      /Only a cardio exercise has a target time, speed and incline/,
    );
    expect(await errorOf(savePlan('Wrong too', [{ exercise_id: plank, planned_sets: 3, target_speed_kmh: 5 }]))).toMatch(/Only a cardio exercise/);
    expect(await errorOf(savePlan('Too fast', [{ exercise_id: running, target_speed_kmh: 0 }]))).toMatch(/workout_plan_exercises_target_speed_range/);
    expect(await errorOf(savePlan('Too steep', [{ exercise_id: running, target_incline_percent: 41 }]))).toMatch(/workout_plan_exercises_target_incline_range/);
    expect(await errorOf(savePlan('Too long', [{ exercise_id: running, target_duration_seconds: 86401 }]))).toMatch(
      /workout_plan_exercises_target_duration_range/,
    );
    // The same rule holds for the copy in a workout.
    const { sid } = await get<{ sid: number }>(`select start_empty_workout(null)::int as sid`);
    const { we } = await get<{ we: number }>(`select add_exercise_to_workout(${sid}, ${lat}, 3)::int as we`);
    expect(await fails(`update workout_exercises set target_duration_seconds = 60 where id = ${we}`)).toMatch(/Only a cardio exercise/);
  });

  it('starting the plan copies the targets into the workout, with one set for the cardio exercise', async () => {
    const running = await exerciseId('Running');
    const lat = await exerciseId('Lat Pulldown');
    const plan = await savePlan('Legs and run', [
      { exercise_id: lat, planned_sets: 3, notes: '' },
      { exercise_id: running, notes: 'Easy pace', target_duration_seconds: 1200, target_speed_kmh: 9.5, target_incline_percent: 1 },
    ]);
    const { sid } = await get<{ sid: number }>(`select start_workout_from_plan(${plan})::int as sid`);
    expect(
      await rows(`select we.planned_sets, we.notes, we.target_duration_seconds, we.target_speed_kmh::float8 as speed,
                         we.target_incline_percent::float8 as incline, (select count(*)::int from workout_sets ws where ws.workout_exercise_id = we.id) as sets
                  from workout_exercises we where we.session_id = ${sid} order by we.position`),
    ).toEqual([
      { planned_sets: 3, notes: null, target_duration_seconds: null, speed: null, incline: null, sets: 3 },
      { planned_sets: 1, notes: 'Easy pace', target_duration_seconds: 1200, speed: 9.5, incline: 1, sets: 1 },
    ]);
  });

  it('an exercise keeps its type while it is in a plan, and can change again once removed', async () => {
    const running = await exerciseId('Running');
    const lat = await exerciseId('Lat Pulldown');
    const plan = await get<{ id: number }>(
      `select save_workout_plan(null, 'Run', '', '${JSON.stringify([{ exercise_id: running, target_duration_seconds: 600 }])}'::jsonb)::int as id`,
    );
    expect(await fails(`update exercises set kind = 'timed' where id = ${running}`)).toMatch(/is in a plan, so its type can't change/);
    await run(`select save_workout_plan(${plan.id}, 'Run', '', '${JSON.stringify([{ exercise_id: lat, planned_sets: 3 }])}'::jsonb)`);
    expect(await fails(`update exercises set kind = 'timed' where id = ${running}`)).toBeNull();
  });
});

describe('read models', () => {
  it('workout_set_log: the speed is the one entered, or else distance divided by time; the incline is shown', async () => {
    const [a, b, c, d] = await workoutSets('Running', 4);
    await run(`update workout_sets set status = 'completed', duration_seconds = 1800, distance_km = 5, speed_kmh = 12 where id = ${a};
               update workout_sets set status = 'completed', duration_seconds = 1500, distance_km = 4.25 where id = ${b};
               update workout_sets set status = 'completed', duration_seconds = 1200, speed_kmh = 9.5, incline_percent = 3 where id = ${c};
               update workout_sets set speed_kmh = 10 where id = ${d};`);
    expect(
      await rows(`select set_number, speed_kmh::float8 as speed, entered_speed_kmh::float8 as entered, incline_percent::float8 as incline,
                         distance_km::float8 as distance
                  from workout_set_log where exercise_name = 'Running' order by set_number`),
    ).toEqual([
      { set_number: 1, speed: 12, entered: 12, incline: null, distance: 5 },
      // Worked out from distance and time, so not offered as a speed to set next time.
      { set_number: 2, speed: 10.2, entered: null, incline: null, distance: 4.25 },
      { set_number: 3, speed: 9.5, entered: 9.5, incline: 3, distance: null },
      // Not done: no speed counts yet.
      { set_number: 4, speed: null, entered: 10, incline: null, distance: null },
    ]);
  });

  it('workout_plan_overview counts the sets of strength and timed exercises, and the cardio separately', async () => {
    const plan = await savePlan('Mixed', [
      { exercise_id: await exerciseId('Lat Pulldown'), planned_sets: 3 },
      { exercise_id: await exerciseId('Plank'), planned_sets: 2 },
      { exercise_id: await exerciseId('Running'), target_duration_seconds: 1800 },
    ]);
    expect(
      await rows(`select name, exercise_count, planned_set_count, cardio_count, planned_cardio_seconds
                  from workout_plan_overview where id = ${plan} or name = 'Back + Biceps' order by name`),
    ).toEqual([
      { name: 'Back + Biceps', exercise_count: 6, planned_set_count: 18, cardio_count: 0, planned_cardio_seconds: 0 },
      { name: 'Mixed', exercise_count: 3, planned_set_count: 5, cardio_count: 1, planned_cardio_seconds: 1800 },
    ]);
  });
});

describe('rollback', () => {
  it('refuses while a speed, an incline or a cardio target exists, because it would destroy them', async () => {
    await savePlan('Run', [{ exercise_id: await exerciseId('Running'), target_duration_seconds: 900 }]);
    const m = listMigrations().find((x) => x.name === 'cardio_time_speed_and_incline')!;
    expect(await errorOf(applyRollback(db, m))).toMatch(/Rollback refused/);
    expect((await one<{ n: number }>(db, `select count(*)::int as n from workout_plan_exercises where target_duration_seconds is not null`)).n).toBe(1);
  });
});
