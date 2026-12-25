// Regression test for issue #318: mate scores must survive the eval cache.
// The cache table had no mate column, so a cached forced mate came back with
// cp = null and no mate, and the GUI showed 0.00 for it on every later visit.
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')

let sqlite = null
try {
  sqlite = require('node:sqlite')
} catch (err) {
  // node:sqlite needs Node 22.5 or newer
}

// better-sqlite3 is built for Electron, so use node:sqlite (same SQLite engine) with the small part of
// the better-sqlite3 API that evalCache.js uses.
class Database {
  constructor (file) { this.db = new sqlite.DatabaseSync(file) }
  pragma (statement) { this.db.exec(`PRAGMA ${statement}`) }
  prepare (sql) {
    const statement = this.db.prepare(sql)
    return {
      run: (...args) => statement.run(...args.map(v => v === undefined ? null : v)),
      all: (...args) => statement.all(...args)
    }
  }
}

// Load src/main/evalCache.js without Electron.
function loadEvalCache (dir) {
  const src = fs.readFileSync(path.join(__dirname, '../src/main/evalCache.js'), 'utf8')
    .replace(/^import .*$/mg, '')
    .replace(/export function (\w+)/g, 'exports.$1 = function $1')
  const exports = {}
  const app = { getPath: () => dir }
  const quiet = { log () {}, error: console.error }
  new Function('path', 'app', 'Database', 'exports', 'console', src)(path, app, Database, exports, quiet)
  return exports
}

const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq -'

test('a cached mate score is returned as a mate', { skip: !sqlite && 'node:sqlite not available' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liground-cache-'))
  const cache = loadEvalCache(dir)
  cache.createSchema()
  // payload as sent by updateMultiPV for "info depth 19 ... multipv 1 score mate 1 ... pv h5f7"
  cache.insertEval({ positionKey: fen, engineName: 'Fairy-Stockfish 251226 LB', depth: 19, cp: undefined, mate: 1, pv: 'h5f7', multipv: 1, updatedAt: 1 })
  cache.insertEval({ positionKey: fen, engineName: 'Fairy-Stockfish 251226 LB', depth: 20, cp: 324, mate: undefined, pv: 'c4f7 e8e7', multipv: 2, updatedAt: 1 })
  const rows = cache.getEvals(fen, 'Fairy-Stockfish', '251226')
  assert.strictEqual(rows.length, 2)
  assert.strictEqual(rows[0].mate, 1, `mate lost in cache: ${JSON.stringify(rows[0])}`)
  assert.strictEqual(rows[1].cp_eval, 324)
  assert.strictEqual(rows[1].mate, null)
})

test('a deeper mate replaces a cached cp score', { skip: !sqlite && 'node:sqlite not available' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liground-cache-'))
  const cache = loadEvalCache(dir)
  cache.createSchema()
  cache.insertEval({ positionKey: fen, engineName: 'Stockfish 17', depth: 20, cp: 900, pv: 'h5f7', multipv: 1, updatedAt: 1 })
  cache.insertEval({ positionKey: fen, engineName: 'Stockfish 17', depth: 25, mate: 1, pv: 'h5f7', multipv: 1, updatedAt: 2 })
  const [row] = cache.getEvals(fen, 'Stockfish', '17')
  assert.strictEqual(row.mate, 1)
  assert.strictEqual(row.cp_eval, null)
})

test('a cache file from an older version gets the mate column and loses its broken mate rows', { skip: !sqlite && 'node:sqlite not available' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liground-cache-'))
  const old = new sqlite.DatabaseSync(path.join(dir, 'cache.db'))
  old.exec(`CREATE TABLE eval_cache (
    position_key TEXT NOT NULL, engine_name TEXT NOT NULL, engine_version TEXT NOT NULL,
    multipv INTEGER NOT NULL, depth INTEGER NOT NULL, cp_eval REAL, wdl_eval TEXT, pv_line TEXT,
    updated_at INTEGER NOT NULL, PRIMARY KEY (position_key, engine_name, engine_version, multipv))`)
  // a mate row written by the old code (score lost) and a normal cp row
  old.exec(`INSERT INTO eval_cache VALUES ('${fen}', 'Stockfish', '17', 1, 245, NULL, NULL, 'h5f7', 1)`)
  old.exec(`INSERT INTO eval_cache VALUES ('${fen}', 'Stockfish', '17', 2, 30, 324, NULL, 'c4f7 e8e7', 1)`)
  old.close()

  const cache = loadEvalCache(dir)
  cache.createSchema()
  const rows = cache.getEvals(fen, 'Stockfish', '17')
  assert.deepStrictEqual(rows.map(r => r.multipv), [2], 'the old mate row without a score should be dropped')
  cache.insertEval({ positionKey: fen, engineName: 'Stockfish 17', depth: 245, mate: 1, pv: 'h5f7', multipv: 1, updatedAt: 2 })
  assert.strictEqual(cache.getEvals(fen, 'Stockfish', '17')[0].mate, 1)
})
