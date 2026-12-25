import path from 'path'
import { app } from 'electron'
import Database from 'better-sqlite3'

const dbPath = path.join(app.getPath('userData'), 'cache.db')
const db = new Database(dbPath, { verbose: console.log })
db.pragma('journal_mode = WAL')
export function createSchema () {
  const CREATE_EVAL_CACHE_TABLE = `
  CREATE TABLE IF NOT EXISTS eval_cache (
    position_key TEXT NOT NULL,
    engine_name TEXT NOT NULL,
    engine_version TEXT NOT NULL,
    multipv INTEGER NOT NULL,
    depth INTEGER NOT NULL,
    cp_eval REAL, 
    mate INTEGER,
    wdl_eval TEXT,
    pv_line TEXT,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (position_key, engine_name, engine_version, multipv)
  );
  `
  const ddl = db.prepare(CREATE_EVAL_CACHE_TABLE)
  const ddlInfo = ddl.run()
  console.log(ddlInfo)

  // cache files from older versions have no mate column; their mate rows were stored
  // without any score, so drop them while adding the column
  const columns = db.prepare('PRAGMA table_info(eval_cache)').all()
  if (!columns.some(column => column.name === 'mate')) {
    db.prepare('ALTER TABLE eval_cache ADD COLUMN mate INTEGER').run()
    db.prepare('DELETE FROM eval_cache WHERE cp_eval IS NULL').run()
  }
}

export function insertEval (evaluation) {
  const engineName = evaluation.engineName.split(' ')[0]
  const engineVersion = evaluation.engineName.split(' ')[1]
  const wdlValue = Array.isArray(evaluation.wdl)
    ? JSON.stringify(evaluation.wdl)
    : null
  const mate = typeof evaluation.mate === 'number' ? evaluation.mate : null
  const insert = db.prepare(`
    INSERT INTO eval_cache (
    position_key, engine_name, engine_version, multipv, depth, cp_eval, mate, wdl_eval, pv_line, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(position_key, engine_name, engine_version, multipv) DO UPDATE SET
    depth      = excluded.depth,
    cp_eval    = excluded.cp_eval,
    mate       = excluded.mate,
    wdl_eval   = excluded.wdl_eval,
    pv_line    = excluded.pv_line,
    updated_at = excluded.updated_at
    WHERE excluded.depth > eval_cache.depth;
  `)
  return insert.run(
    evaluation.positionKey,
    engineName,
    engineVersion,
    evaluation.multipv,
    evaluation.depth,
    evaluation.cp,
    mate,
    wdlValue,
    evaluation.pv,
    evaluation.updatedAt
  )
}

export function getEvals (positionKey, engineName, engineVersion) {
  const select = db.prepare(`
  SELECT * FROM eval_cache
  WHERE position_key = ?
    AND engine_name = ?
    AND engine_version = ?
  ORDER BY multipv ASC;
  `)
  return select.all(positionKey, engineName, engineVersion)
}
