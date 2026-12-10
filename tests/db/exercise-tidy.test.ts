/**
 * UI-23 — the data-only migration that tidied the exercise library in production
 * (*_tidy_exercise_names_and_muscles). The rows it targets exist only in
 * production, so these tests recreate a few of them as they were, run the
 * migration and its down script again, and check that each touches exactly the
 * rows that still hold the old (or tidied) values.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { buildDb, listMigrations } from './harness';

const migration = listMigrations().find((m) => m.name === 'tidy_exercise_names_and_muscles')!;
let db: PGlite;

beforeEach(async () => {
  db = await buildDb();
  await db.exec(`
    insert into exercises (name, primary_muscle) values
      ('hack squat', 'quadriceps'),
      ('Seated Calf Raise Machine.', 'calf'),
      ('bench press', 'chest , front shoulders,and triceps'),
      ('Dumbbell Shrugs', 'Shoulder'),
      ('incline bench press', 'Chest');  -- already edited by hand: muscle differs, so not touched
  `);
});
afterEach(async () => {
  await db.close();
});

const library = async () =>
  (await db.query<{ name: string; primary_muscle: string; notes: string | null }>(`select name, primary_muscle, notes from exercises where id > 6 order by id`))
    .rows;

describe('tidy_exercise_names_and_muscles', () => {
  it('capitalises names, drops the final full stop, maps muscles to one group and keeps the extra muscles as a note', async () => {
    await db.exec(readFileSync(migration.file, 'utf8'));
    expect(await library()).toEqual([
      { name: 'Hack Squat', primary_muscle: 'Quadriceps', notes: null },
      { name: 'Seated Calf Raise Machine', primary_muscle: 'Calves', notes: null },
      { name: 'Bench Press', primary_muscle: 'Chest', notes: 'Also works the front shoulders and triceps.' },
      { name: 'Dumbbell Shrugs', primary_muscle: 'Shoulders', notes: null },
      { name: 'incline bench press', primary_muscle: 'Chest', notes: null },
    ]);
  });

  it('the down script restores the previous values, and only those', async () => {
    const before = await library();
    await db.exec(readFileSync(migration.file, 'utf8'));
    await db.exec(`update exercises set primary_muscle = 'Traps' where name = 'Dumbbell Shrugs'`); // edited since
    await db.exec(readFileSync(migration.rollback, 'utf8'));
    expect(await library()).toEqual(before.map((row) => (row.name === 'Dumbbell Shrugs' ? { ...row, primary_muscle: 'Traps' } : row)));
  });

  it('matches the seed, so a fresh database has the same muscle groups as production', async () => {
    const seed = await db.query<{ primary_muscle: string }>(`select distinct primary_muscle from exercises where id <= 6 order by 1`);
    expect(seed.rows.map((r) => r.primary_muscle)).toEqual(['Back', 'Biceps', 'Lower back']);
  });
});
