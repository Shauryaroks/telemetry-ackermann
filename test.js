// node test.js — smallest check that fails if core logic breaks.
import assert from 'node:assert';
import fs from 'node:fs';
import * as Core from './src/core.js';

// Ackermann: matches MATLAB (L=1060, w=750, δi=20 → δo≈16.14) and inverts
assert.strictEqual(Core.idealOuter(20, 1060, 750).toFixed(2), '16.14');
assert.ok(Math.abs(Core.innerFromOuter(Core.idealOuter(20, 1060, 750), 1060, 750) - 20) < 1e-9);
const dev = Core.deviation(Core.ACTUAL_I, Core.ACTUAL_O, 1060, 750);
const m = Core.maxDeviation(Core.ACTUAL_I, dev, 0, 45);
assert.strictEqual(m.di, 45); assert.strictEqual(m.dev.toFixed(2), '-3.44');
assert.strictEqual(Core.maxDeviation(Core.ACTUAL_I, dev, 50, 60), null);
assert.ok(Math.abs(Core.interp([1, 2, 3], [10, 20, 30], 2.5) - 25) < 1e-9);

// Pipeline on the real log
const { laps, dropped } = Core.segment(Core.parseCSV(fs.readFileSync('public/LOG_03.CSV', 'utf8')));
assert.deepStrictEqual(laps.map(l => l.id), [1, 2, 3, 4, 5, 6, 7, 8]);
assert.strictEqual(dropped, 20);
assert.ok(laps.every(l => l.stats.vmax <= 97));
const l2 = laps[1];
assert.strictEqual(l2.n, 229);
assert.ok(l2.regions.some(r => r.kind === 'brake') && l2.regions.some(r => r.kind === 'accel'));
assert.ok(l2.regions.every(r => r.b - r.a >= Core.REGION.minLen));
console.log('ok —', laps.length, 'laps,', l2.regions.length, 'regions in lap 2');

// Database: ingest stores a session with its samples, the same file twice is not duplicated, bad files are refused
{
  const { openDb, ingest, listSessions, getCsv } = await import('./db.js');
  const db = openDb(':memory:');
  const text = fs.readFileSync('public/LOG_03.CSV', 'utf8');
  const a = ingest(db, 'LOG_03.CSV', text);
  assert.deepStrictEqual(ingest(db, 'copy.csv', text), { id: a.id, duplicate: true });
  const [s] = listSessions(db);
  assert.strictEqual(s.laps, 8); assert.strictEqual(s.dropped, 20);
  assert.strictEqual(getCsv(db, a.id).csv, text);                       // exact original comes back
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM samples').get().n, s.total_rows);
  assert.throws(() => ingest(db, 'junk.csv', 'a,b\n1,2'));
  assert.strictEqual(listSessions(db).length, 1);                        // the failed ingest left nothing behind
  console.log('ok — database');
}
