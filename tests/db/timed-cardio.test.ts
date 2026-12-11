/**
 * TIMED AND CARDIO SETS — 20261210195827_timed_and_cardio_sets.
 *
 * An exercise is strength (weight × reps), timed (a hold: time only) or cardio
 * (time, and a distance if there is one). These tests prove what each kind of set
 * may record, what a completed set needs (the strength rule exactly as strict as
 * before), that an exercise's kind is fixed once it has been used, and the derived
 * numbers in the views. All writes run as the signed-in owner, as the app does.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { applyRollback, asOwner, buildDb, cloneDb, errorOf, listMigrations, one, snapshotDb } from './harness';

let template: Blob;
let db: PGlite;

beforeAll(async () => {
  const base = await buildDb();
  await asOwner(base, () =>
    base.exec(`insert into exercises (name, primary_muscle, kind) values ('Plank', 'Core', 'timed'), ('Treadmill Run', 'Full body', 'cardio')`),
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

/** Starts an empty workout with these exercises (two planned sets each); returns the set ids by exercise name. */
async function workoutWith(...names: string[]): Promise<{ sid: number; sets: Record<string, [number, number]> }> {
  const { sid } = await get<{ sid: number }>(`select start_empty_workout(null)::int as sid`);
  const sets: Record<string, [number, number]> = {};
  for (const name of names) {
    const { weId } = await get<{ weId: number }>(`select add_exercise_to_workout(${sid}, (select id from exercises where name = '${name}'), 2)::int as "weId"`);
    const { ids } = await get<{ ids: number[] }>(`select array_agg(id::int order by set_number) as ids from workout_sets where workout_exercise_id = ${weId}`);
    sets[name] = [ids[0]!, ids[1]!];
  }
  return { sid, sets };
}

describe('exercise kind', () => {
  it('existing and new exercises are strength unless chosen otherwise, and only the three kinds exist', async () => {
    const kinds = await db.query<{ kind: string; n: number }>(`select kind, count(*)::int as n from exercises group by kind order by kind`);
    expect(kinds.rows).toEqual([
      { kind: 'cardio', n: 1 },
      { kind: 'strength', n: 6 },
      { kind: 'timed', n: 1 },
    ]);
    expect(await fails(`insert into exercises (name, primary_muscle, kind) values ('Yoga', 'Full body', 'stretch')`)).toMatch(/exercises_kind_valid/);
  });

  it('bodyweight applies to strength exercises only', async () => {
    expect(await fails(`insert into exercises (name, primary_muscle, kind, is_bodyweight) values ('Wall Sit', 'Quadriceps', 'timed', true)`)).toMatch(
      /exercises_bodyweight_strength_only/,
    );
    expect(await fails(`insert into exercises (name, primary_muscle, kind, is_bodyweight) values ('Push-up', 'Chest', 'strength', true)`)).toBeNull();
  });

  it('can change until the exercise is used in a workout, then is fixed', async () => {
    expect(await fails(`update exercises set kind = 'cardio' where name = 'Plank'`)).toBeNull();
    expect(await fails(`update exercises set kind = 'timed' where name = 'Plank'`)).toBeNull();
    await workoutWith('Plank');
    expect(await fails(`update exercises set kind = 'cardio' where name = 'Plank'`)).toMatch(/used in a workout, so its type can't change/);
    // Other edits stay possible.
    expect(await fails(`update exercises set name = 'Front Plank', notes = 'Elbows under shoulders' where name = 'Plank'`)).toBeNull();
  });
});

describe('what a set may record', () => {
  it('a timed set records a time only', async () => {
    const { sets } = await workoutWith('Plank');
    const [first, second] = sets['Plank']!;
    expect(await fails(`update workout_sets set status = 'completed', duration_seconds = 75 where id = ${first}`)).toBeNull();
    expect(await fails(`update workout_sets set weight_kg = 10 where id = ${second}`)).toMatch(/A timed set records only a time/);
    expect(await fails(`update workout_sets set reps = 5 where id = ${second}`)).toMatch(/A timed set records only a time/);
    expect(await fails(`update workout_sets set duration_seconds = 60, distance_km = 1 where id = ${second}`)).toMatch(/A timed set records only a time/);
  });

  it('a cardio set records a time and, if there is one, a distance', async () => {
    const { sets } = await workoutWith('Treadmill Run');
    const [first, second] = sets['Treadmill Run']!;
    expect(await fails(`update workout_sets set status = 'completed', duration_seconds = 1800, distance_km = 5 where id = ${first}`)).toBeNull();
    expect(await fails(`update workout_sets set status = 'completed', duration_seconds = 600 where id = ${second}`)).toBeNull();
    expect(await fails(`update workout_sets set reps = 10 where id = ${second}`)).toMatch(/A cardio set records a time and a distance, not weight or reps/);
  });

  it('a strength set records weight and reps, never a time or distance', async () => {
    const { sets } = await workoutWith('Lat Pulldown');
    const [first, second] = sets['Lat Pulldown']!;
    expect(await fails(`update workout_sets set status = 'completed', weight_kg = 50, reps = 10 where id = ${first}`)).toBeNull();
    expect(await fails(`update workout_sets set duration_seconds = 60 where id = ${second}`)).toMatch(
      /A strength set records weight and reps, not a time or distance/,
    );
    expect(await fails(`update workout_sets set distance_km = 1 where id = ${second}`)).toMatch(/A strength set records weight and reps/);
  });

  it('time and distance must be plausible', async () => {
    const { sets } = await workoutWith('Treadmill Run');
    const [id] = sets['Treadmill Run']!;
    expect(await fails(`update workout_sets set duration_seconds = 0 where id = ${id}`)).toMatch(/workout_sets_duration_range/);
    expect(await fails(`update workout_sets set duration_seconds = 86401 where id = ${id}`)).toMatch(/workout_sets_duration_range/);
    expect(await fails(`update workout_sets set duration_seconds = 86400 where id = ${id}`)).toBeNull();
    expect(await fails(`update workout_sets set distance_km = 0 where id = ${id}`)).toMatch(/workout_sets_distance_range/);
    expect(await fails(`update workout_sets set distance_km = 1000.001 where id = ${id}`)).toMatch(/workout_sets_distance_range/);
    expect(await fails(`update workout_sets set distance_km = 0.4 where id = ${id}`)).toBeNull();
  });

  it('no set holds both weight/reps and a time, even with the guard triggers off', async () => {
    const { sets } = await workoutWith('Lat Pulldown');
    const [id] = sets['Lat Pulldown']!;
    const error = await errorOf(
      db.exec(`set session_replication_role = replica;
               update workout_sets set weight_kg = 50, duration_seconds = 60 where id = ${id};`),
    );
    await db.exec(`set session_replication_role = origin`);
    expect(error).toMatch(/workout_sets_one_measure/);
  });
});

describe('what a completed set needs', () => {
  it('a strength set still needs both weight and reps (the rule before this migration)', async () => {
    const { sets } = await workoutWith('Lat Pulldown');
    const [id] = sets['Lat Pulldown']!;
    expect(await fails(`update workout_sets set status = 'completed', weight_kg = 50 where id = ${id}`)).toMatch(/workout_sets_completed_complete/);
    expect(await fails(`update workout_sets set status = 'completed', reps = 10 where id = ${id}`)).toMatch(/workout_sets_completed_complete/);
    expect(await fails(`update workout_sets set status = 'completed' where id = ${id}`)).toMatch(/workout_sets_completed_complete/);
  });

  it('timed and cardio sets need a time; a distance alone is not enough', async () => {
    const { sets } = await workoutWith('Plank', 'Treadmill Run');
    expect(await fails(`update workout_sets set status = 'completed' where id = ${sets['Plank']![0]}`)).toMatch(/workout_sets_completed_complete/);
    expect(await fails(`update workout_sets set status = 'completed', distance_km = 2 where id = ${sets['Treadmill Run']![0]}`)).toMatch(
      /workout_sets_completed_complete/,
    );
  });

  it('a workout of timed and cardio sets completes like any other, and skips what is left', async () => {
    const { sid, sets } = await workoutWith('Plank', 'Treadmill Run');
    await run(`update workout_sets set status = 'completed', duration_seconds = 60 where id = ${sets['Plank']![0]};
               update workout_sets set status = 'completed', duration_seconds = 1200, distance_km = 3.2 where id = ${sets['Treadmill Run']![0]};
               select complete_workout_session(${sid}, true);`);
    const session = await get<{ status: string; skipped: number }>(
      `select status, (select count(*)::int from workout_set_log where session_id = ${sid} and status = 'skipped') as skipped from workout_sessions where id = ${sid}`,
    );
    expect(session).toEqual({ status: 'completed', skipped: 2 });
  });
});

describe('read models', () => {
  it('workout_set_log carries the kind, time, distance and speed; volume and 1RM stay strength-only', async () => {
    const { sets } = await workoutWith('Treadmill Run', 'Plank', 'Lat Pulldown');
    await run(`update workout_sets set status = 'completed', duration_seconds = 1800, distance_km = 5 where id = ${sets['Treadmill Run']![0]};
               update workout_sets set status = 'completed', duration_seconds = 900 where id = ${sets['Treadmill Run']![1]};
               update workout_sets set status = 'completed', duration_seconds = 45 where id = ${sets['Plank']![0]};
               update workout_sets set status = 'completed', weight_kg = 50, reps = 10 where id = ${sets['Lat Pulldown']![0]};`);
    const rows = await asOwner(db, () =>
      db.query(`
        select exercise_name, exercise_kind, duration_seconds, distance_km::float8 as distance_km, speed_kmh::float8 as speed_kmh,
               volume_kg::float8 as volume_kg, estimated_1rm_kg::float8 as e1rm
        from workout_set_log where status = 'completed' order by set_id`),
    );
    expect(rows.rows).toEqual([
      { exercise_name: 'Treadmill Run', exercise_kind: 'cardio', duration_seconds: 1800, distance_km: 5, speed_kmh: 10, volume_kg: null, e1rm: null },
      { exercise_name: 'Treadmill Run', exercise_kind: 'cardio', duration_seconds: 900, distance_km: null, speed_kmh: null, volume_kg: null, e1rm: null },
      { exercise_name: 'Plank', exercise_kind: 'timed', duration_seconds: 45, distance_km: null, speed_kmh: null, volume_kg: null, e1rm: null },
      { exercise_name: 'Lat Pulldown', exercise_kind: 'strength', duration_seconds: null, distance_km: null, speed_kmh: null, volume_kg: 500, e1rm: 66.7 },
    ]);
  });

  it('workout_session_overview adds up the time and distance of completed sets only', async () => {
    const { sid, sets } = await workoutWith('Treadmill Run', 'Plank');
    await run(`update workout_sets set status = 'completed', duration_seconds = 1500, distance_km = 4.25 where id = ${sets['Treadmill Run']![0]};
               update workout_sets set duration_seconds = 600, distance_km = 2 where id = ${sets['Treadmill Run']![1]};
               update workout_sets set status = 'completed', duration_seconds = 60 where id = ${sets['Plank']![0]};`);
    const overview = await get(
      `select completed_sets, completed_cardio, total_reps, volume_kg::float8 as volume_kg, timed_seconds, distance_km::float8 as distance_km
       from workout_session_overview where id = ${sid}`,
    );
    // The run is counted apart from the sets since 20261211103154_count_cardio_apart_from_sets.
    expect(overview).toEqual({ completed_sets: 1, completed_cardio: 1, total_reps: 0, volume_kg: 0, timed_seconds: 1560, distance_km: 4.25 });
  });

  it('exercise_catalog shows the kind', async () => {
    const rows = await asOwner(db, () =>
      db.query(`select name, kind from exercise_catalog where name in ('Plank', 'Treadmill Run', 'Lat Pulldown') order by name`),
    );
    expect(rows.rows).toEqual([
      { name: 'Lat Pulldown', kind: 'strength' },
      { name: 'Plank', kind: 'timed' },
      { name: 'Treadmill Run', kind: 'cardio' },
    ]);
  });
});

describe('rollback', () => {
  it('refuses while timed or cardio exercises exist, because it would destroy them', async () => {
    const m = listMigrations().find((x) => x.name === 'timed_and_cardio_sets')!;
    expect(await errorOf(applyRollback(db, m))).toMatch(/Rollback refused/);
    expect((await one<{ n: number }>(db, `select count(*)::int as n from exercises where kind <> 'strength'`)).n).toBe(2);
  });
});
