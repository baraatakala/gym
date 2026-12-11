/**
 * CARDIO COUNTED APART FROM SETS: 20261211103154_count_cardio_apart_from_sets.
 *
 * A block of cardio is one row in workout_sets, but it is not a set (UI-26). These
 * tests prove that the workout overview counts the sets of strength and timed
 * exercises only, and the cardio blocks apart, for a workout started from a plan,
 * a workout of only cardio, and skipped cardio; and that before the migration a
 * run was counted as a set (UI-28). All writes run as the signed-in owner.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asOwner, buildDb, cloneDb, one, snapshotDb } from './harness';

const BEFORE = '20261210220337';

/** The seeded library plus a run and a plank. */
async function template(upTo?: string): Promise<Blob> {
  const base = await buildDb({ upTo });
  await asOwner(base, () =>
    base.exec(
      `insert into exercises (name, primary_muscle, equipment, kind) values ('Running', 'Legs', 'Treadmill', 'cardio'), ('Plank', 'Core', null, 'timed')`,
    ),
  );
  const image = await snapshotDb(base);
  await base.close();
  return image;
}

let current: Blob;
let before: Blob;
let db: PGlite;

beforeAll(async () => {
  [current, before] = [await template(), await template(BEFORE)];
});
afterEach(async () => {
  await db.close();
});

const run = (sql: string) => asOwner(db, () => db.exec(sql));
const get = <T = Record<string, unknown>>(sql: string) => asOwner(db, () => one<T>(db, sql));
const exerciseId = async (name: string) => (await get<{ id: number }>(`select id::int as id from exercises where name = '${name}'`)).id;

/** A plan of Lat Pulldown (3 sets) and a 20-minute run, started. Returns the workout and its set ids by exercise. */
async function startLegDay(): Promise<{ sid: number; lat: number[]; run: number }> {
  const items = [
    { exercise_id: await exerciseId('Lat Pulldown'), planned_sets: 3, notes: null },
    { exercise_id: await exerciseId('Running'), planned_sets: 1, notes: null, target_duration_seconds: 1200 },
  ];
  const { pid } = await get<{ pid: number }>(`select save_workout_plan(null, 'Pull and run', '', '${JSON.stringify(items)}'::jsonb)::int as pid`);
  const { sid } = await get<{ sid: number }>(`select start_workout_from_plan(${pid})::int as sid`);
  const setsOf = async (name: string) =>
    (
      await get<{ ids: number[] }>(
        `select array_agg(ws.id::int order by ws.set_number) as ids from workout_sets ws
         join workout_exercises we on we.id = ws.workout_exercise_id join exercises e on e.id = we.exercise_id
         where we.session_id = ${sid} and e.name = '${name}'`,
      )
    ).ids;
  return { sid, lat: await setsOf('Lat Pulldown'), run: (await setsOf('Running'))[0]! };
}

const counts = (sid: number) =>
  get(
    `select completed_sets, skipped_sets, remaining_sets, completed_cardio, skipped_cardio, remaining_cardio
     from workout_session_overview where id = ${sid}`,
  );

describe('workout_session_overview counts cardio apart from sets', () => {
  beforeEach(async () => {
    db = await cloneDb(current);
  });

  it('a plan with a run: 3 sets and 1 cardio, not 4 sets, as they are done and skipped', async () => {
    const { sid, lat, run: runSet } = await startLegDay();
    expect(await counts(sid)).toEqual({ completed_sets: 0, skipped_sets: 0, remaining_sets: 3, completed_cardio: 0, skipped_cardio: 0, remaining_cardio: 1 });

    await run(`update workout_sets set status = 'completed', weight_kg = 50, reps = 10 where id = ${lat[0]};
               update workout_sets set status = 'completed', duration_seconds = 1200, distance_km = 3.5 where id = ${runSet};`);
    expect(await counts(sid)).toEqual({ completed_sets: 1, skipped_sets: 0, remaining_sets: 2, completed_cardio: 1, skipped_cardio: 0, remaining_cardio: 0 });

    await run(`select complete_workout_session(${sid}, true)`);
    expect(await counts(sid)).toEqual({ completed_sets: 1, skipped_sets: 2, remaining_sets: 0, completed_cardio: 1, skipped_cardio: 0, remaining_cardio: 0 });
  });

  it('a skipped run is skipped cardio, not a skipped set', async () => {
    const { sid, lat, run: runSet } = await startLegDay();
    await run(`update workout_sets set status = 'completed', weight_kg = 50, reps = 10 where id = ${lat[0]};
               update workout_sets set status = 'skipped' where id = ${runSet};`);
    expect(await counts(sid)).toMatchObject({ skipped_sets: 0, skipped_cardio: 1, remaining_cardio: 0 });
  });

  it('a workout of only cardio has no sets but still something done, and can be completed', async () => {
    const { sid } = await get<{ sid: number }>(`select start_empty_workout('Run')::int as sid`);
    const { we } = await get<{ we: number }>(`select add_exercise_to_workout(${sid}, ${await exerciseId('Running')}, 1)::int as we`);
    await run(`update workout_sets set status = 'completed', duration_seconds = 1500 where workout_exercise_id = ${we}`);
    expect(await counts(sid)).toEqual({ completed_sets: 0, skipped_sets: 0, remaining_sets: 0, completed_cardio: 1, skipped_cardio: 0, remaining_cardio: 0 });
    await run(`select complete_workout_session(${sid}, false)`);
    expect(await get(`select status, timed_seconds from workout_session_overview where id = ${sid}`)).toEqual({ status: 'completed', timed_seconds: 1500 });
  });

  it('timed sets stay sets', async () => {
    const { sid } = await get<{ sid: number }>(`select start_empty_workout('Core')::int as sid`);
    const { we } = await get<{ we: number }>(`select add_exercise_to_workout(${sid}, ${await exerciseId('Plank')}, 2)::int as we`);
    await run(`update workout_sets set status = 'completed', duration_seconds = 60 where workout_exercise_id = ${we} and set_number = 1`);
    expect(await counts(sid)).toEqual({ completed_sets: 1, skipped_sets: 0, remaining_sets: 1, completed_cardio: 0, skipped_cardio: 0, remaining_cardio: 0 });
  });
});

describe('before 20261211103154', () => {
  beforeEach(async () => {
    db = await cloneDb(before);
  });

  it('UI-28: a run was counted as a set, so a plan of 3 sets and a run had "4 sets"', async () => {
    const { sid } = await startLegDay();
    expect(await get(`select remaining_sets from workout_session_overview where id = ${sid}`)).toEqual({ remaining_sets: 4 });
  });
});
