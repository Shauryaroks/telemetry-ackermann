// Session database: every CSV that is uploaded is stored here, so any analysis can be traced
// back to the exact file it came from. SQLite = a whole SQL database in one file, built into Node.
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import * as Core from './src/core.js';

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys = ON;
    -- one row per uploaded file
    CREATE TABLE IF NOT EXISTS sessions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      filename    TEXT    NOT NULL,
      sha256      TEXT    NOT NULL UNIQUE,   -- fingerprint of the file: same file twice = same hash
      ingested_at TEXT    NOT NULL,          -- when it was uploaded (ISO time)
      total_rows  INTEGER NOT NULL,
      laps        INTEGER NOT NULL,          -- real laps found by Core.segment
      dropped     INTEGER NOT NULL,          -- rows rejected as glitches (> 97 km/h)
      csv         TEXT    NOT NULL           -- the original file, byte for byte
    );
    -- one row per logger sample, so sessions can be queried with SQL
    CREATE TABLE IF NOT EXISTS samples (
      session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      packet_id INTEGER, ts INTEGER, lap INTEGER,
      speed REAL, rpm REAL, bat_temp REAL, motor_temp REAL, volts REAL,
      gx REAL, gy REAL, gz REAL
    );
    CREATE INDEX IF NOT EXISTS samples_by_session ON samples(session_id, lap);
  `);
  return db;
}

// Store one CSV. Uploading the same file again returns the existing session instead of a copy.
export function ingest(db, filename, text) {
  const sha256 = crypto.createHash('sha256').update(text).digest('hex');
  const old = db.prepare('SELECT id FROM sessions WHERE sha256 = ?').get(sha256);
  if (old) return { id: old.id, duplicate: true };

  const rows = Core.parseCSV(text);
  if (!rows.length || !('Speed' in rows[0]) || !('Lap' in rows[0])) throw new Error('not an OORJA logger CSV');
  const { laps, dropped } = Core.segment(rows);

  // Transaction: either the session AND all its samples are saved, or nothing is.
  db.exec('BEGIN');
  try {
    const { lastInsertRowid: id } = db.prepare(
      'INSERT INTO sessions (filename, sha256, ingested_at, total_rows, laps, dropped, csv) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(filename, sha256, new Date().toISOString(), rows.length, laps.length, dropped, text);
    const add = db.prepare('INSERT INTO samples VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const num = v => Number.isFinite(v) ? v : null;      // missing/garbled cells become NULL
    for (const r of rows) add.run(id, num(r.PacketID), num(r.Timestamp), num(r.Lap), num(r.Speed), num(r.RPM),
      num(r.BatTemp), num(r.MotorTemp), num(r.Volts), num(r.Gx), num(r.Gy), num(r.Gz));
    db.exec('COMMIT');
    return { id: Number(id), duplicate: false };
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const listSessions = db =>
  db.prepare('SELECT id, filename, ingested_at, total_rows, laps, dropped, sha256 FROM sessions ORDER BY id DESC').all();

export const getCsv = (db, id) => db.prepare('SELECT filename, csv FROM sessions WHERE id = ?').get(id);
