/**
 * Schema drift detection.
 *
 * 1. Rebuilding ONLY the baseline migration must reproduce the production schema
 *    as it was before version control (baseline-fingerprint.json).
 * 2. Rebuilding ALL migrations must reproduce production as it is now
 *    (live-fingerprint.json, refreshed after every production migration).
 *
 * A failure means either a migration file was edited after being applied, or
 * someone changed production directly (dashboard / SQL editor) without a migration.
 * See docs/MIGRATIONS.md → "Drift check".
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { buildDb, fingerprint, ROOT } from './harness';

interface Snapshot {
  migration_version: string;
  hashes: Record<string, string>;
}

function loadSnapshot(name: string): Snapshot | null {
  const file = join(ROOT, 'supabase', 'schema', name);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Snapshot) : null;
}

async function diff(snapshot: Snapshot, upTo?: string) {
  const db = await buildDb({ upTo, seed: false, users: false });
  try {
    const fp = await fingerprint(db);
    const mismatched = Object.keys({ ...snapshot.hashes, ...fp.hashes }).filter(
      (k) => snapshot.hashes[k] !== fp.hashes[k],
    );
    // Print the local side of every mismatching section to make drift easy to diagnose.
    for (const k of mismatched) {
      console.error(`\n[fingerprint] section "${k}" differs. Local (migrations) value:\n` + JSON.stringify(fp.fingerprint[k], null, 2));
    }
    return mismatched;
  } finally {
    await db.close();
  }
}

describe('schema fingerprint', () => {
  it('baseline migration reproduces the pre-migration production schema exactly', async () => {
    const snap = loadSnapshot('baseline-fingerprint.json');
    expect(snap).not.toBeNull();
    expect(await diff(snap!, snap!.migration_version)).toEqual([]);
  });

  it('all migrations reproduce the current production schema exactly', async () => {
    const snap = loadSnapshot('live-fingerprint.json');
    if (!snap) {
      console.warn('live-fingerprint.json not captured yet — skipping live comparison');
      return;
    }
    expect(await diff(snap)).toEqual([]);
  });
});
