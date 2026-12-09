/**
 * ROLLBACK (undo) VERIFICATION.
 *
 * Every migration in supabase/migrations has a hand-written inverse in
 * supabase/rollbacks/<version>_<name>.down.sql. These tests prove, by schema
 * fingerprint, that each inverse restores the previous schema EXACTLY, that the
 * whole chain returns to production's pre-migration schema
 * (supabase/schema/baseline-fingerprint.json), and that the migrations can be
 * re-applied afterwards (redo). Data is present while rolling back, as it would
 * be in production. Procedure: docs/MIGRATIONS.md → "Rolling back".
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { applyMigrations, applyRollback, asOwner, buildDb, errorOf, fingerprint, listMigrations, one, ROOT } from './harness';

const migrations = listMigrations();
const baseline = migrations[0]!;

const hashesOf = async (db: PGlite) => (await fingerprint(db)).hashes;

async function schemaHashes(upTo: string): Promise<Record<string, string>> {
  const db = await buildDb({ upTo, seed: false, users: false });
  try {
    return await hashesOf(db);
  } finally {
    await db.close();
  }
}

/** One finished workout with a completed set, plus a body-weight reading. */
async function addRealData(db: PGlite) {
  await asOwner(db, async () => {
    const { id } = await one<{ id: number }>(db, `select start_workout_from_plan(1)::int as id`);
    await db.exec(`
      update workout_sets set status = 'completed', weight_kg = 40, reps = 10
      where id = (select min(ws.id) from workout_sets ws join workout_exercises we on we.id = ws.workout_exercise_id where we.session_id = ${id});
      select complete_workout_session(${id}, true);
      insert into body_weight (weight_kg) values (75);
    `);
  });
}

const dataCounts = (db: PGlite) =>
  one(
    db,
    `select (select count(*)::int from workout_sessions) as sessions,
            (select count(*)::int from workout_sets where status = 'completed') as completed_sets,
            (select count(*)::int from body_weight) as weights`,
  );

describe('rollback scripts', () => {
  it('exist for every migration', () => {
    for (const m of migrations) expect(existsSync(m.rollback), m.rollback).toBe(true);
  });

  for (let i = migrations.length - 1; i >= 1; i--) {
    const m = migrations[i]!;
    const prev = migrations[i - 1]!;
    it(`${m.version}_${m.name} → restores the schema of ${prev.version}_${prev.name}`, async () => {
      const expected = await schemaHashes(prev.version);
      const db = await buildDb({ upTo: m.version });
      try {
        await applyRollback(db, m);
        expect(await hashesOf(db)).toEqual(expected);
      } finally {
        await db.close();
      }
    });
  }

  it('the full chain returns to the production baseline, keeps the data, and can be re-applied', async () => {
    const snapshot = JSON.parse(readFileSync(join(ROOT, 'supabase', 'schema', 'baseline-fingerprint.json'), 'utf8')) as {
      hashes: Record<string, string>;
    };
    const db = await buildDb();
    try {
      await addRealData(db);
      const before = await dataCounts(db);

      for (const m of [...migrations].reverse()) {
        if (m === baseline) break;
        await applyRollback(db, m);
      }
      expect(await hashesOf(db)).toEqual(snapshot.hashes);
      expect(await dataCounts(db)).toEqual(before);

      await applyMigrations(db, { after: baseline.version });
      expect(await hashesOf(db)).toEqual(await schemaHashes(migrations.at(-1)!.version));
      expect(await dataCounts(db)).toEqual(before);
    } finally {
      await db.close();
    }
  });

  it('the baseline rollback refuses to run while the tracker holds data, and empties a blank database', async () => {
    const db = await buildDb({ upTo: baseline.version, seed: false, users: false });
    try {
      await db.exec(`insert into exercises (name, primary_muscle) values ('Row', 'Back')`);
      expect(await errorOf(applyRollback(db, baseline))).toMatch(/still contains data/);
      await db.exec(`delete from exercises`);
      await applyRollback(db, baseline);
      expect(
        await one(
          db,
          `select (select count(*)::int from pg_class where relnamespace = 'public'::regnamespace) as relations,
                  (select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace) as functions`,
        ),
      ).toEqual({ relations: 0, functions: 0 });
    } finally {
      await db.close();
    }
  });
});
