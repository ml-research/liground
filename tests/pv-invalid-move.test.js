// Regression test for issue #154: when a PV cannot be converted to SAN (e.g. the
// engine output belongs to a position the user has already scrolled away from),
// the PV line must not be stored without its `pv` text, otherwise PVLines
// fails to render and the PV lines disappear.
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

// Pull the updateMultiPV action out of store.js without loading its dependencies.
const src = fs.readFileSync(path.join(__dirname, '../src/renderer/store.js'), 'utf8')
const start = src.indexOf('    updateMultiPV (context, payload) {')
const end = src.indexOf('    loadedGames (context, payload) {')
const body = src.slice(start, end).replace('    updateMultiPV (context, payload) {', '').replace(/\},\s*$/, '')
const updateMultiPV = new Function('context', 'payload', body)

test('an engine PV that fails SAN conversion is not stored without its pv text', () => {
  const board = {
    legalMoves: () => ['e2e4'],
    variationSan: () => { throw new Error('invalid move') },
    setFen () {},
    fen: () => 'invalid-fen'
  }
  let committed = null
  const context = {
    state: { active: true, board, fen: 'startpos', engineStats: {} },
    getters: { multipv: [{ cp: 0, pv: '', ucimove: '' }] },
    commit (name, value) {
      if (name === 'multipv') committed = value
    }
  }
  updateMultiPV(context, { multipv: 1, pv: 'e2e4 e7e5', cp: 10 })
  const entry = committed[0]
  assert.ok(entry === undefined || typeof entry.pv === 'string', `unexpected multipv entry: ${JSON.stringify(entry)}`)
})
