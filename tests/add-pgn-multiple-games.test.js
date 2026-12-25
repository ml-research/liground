// Regression test: "Add PGN" must load every game of a PGN file, not just the first one.
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

// Load the methods of AddPgnModal.vue without a Vue toolchain.
const sfc = fs.readFileSync(path.join(__dirname, '../src/renderer/components/AddPgnModal.vue'), 'utf8')
const script = sfc.match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(/^import .*$/mg, '')
  .replace('export default', 'return')

// Small stand-in for ffish.readGamePGN: it only needs to read the headers back.
const ffish = {
  readGamePGN: pgn => ({
    headers: key => (pgn.match(new RegExp(`\\[${key} "([^"]*)"\\]`)) || [])[1] || ''
  })
}
const component = new Function('mapGetters', 'ffish', 'fs', script)(() => ({}), ffish, {})

function load (data) {
  let loaded = null
  const ctx = {
    ...component.methods,
    variantOptions: { revGet: () => undefined },
    $store: { getters: { loadedGames: [] }, dispatch: (name, games) => { loaded = games } }
  }
  ctx.convertAndStorePgn(data)
  return loaded
}

const game = (white, moves) => `[Event "Test"]\n[White "${white}"]\n[Black "B"]\n[Result "*"]\n\n${moves}`

test('every game of a multi-game PGN is loaded', () => {
  const data = [
    game('Anna', '1. e4 e5 2. Nf3 Nc6 *'),
    game('Ben', '1. d4 d5\n2. c4 e6 *'),
    game('Cleo', '1. c4 { [%clk 0:03:00] } 1... e5 { [%clk 0:03:00] } *')
  ].join('\n\n') + '\n'
  const games = load(data)
  assert.deepStrictEqual(games.map(g => g.headers('White')), ['Anna', 'Ben', 'Cleo'])
  assert.ok(!games[0].originalPGN.includes('Ben'), `first game holds the next games: ${JSON.stringify(games[0].originalPGN)}`)
  assert.ok(games[1].originalPGN.includes('2. c4 e6 *'))
  assert.ok(games[2].originalPGN.includes('1... e5 { [%clk 0:03:00] } *'))
})

test('the last game keeps its moves when the file does not end with a newline', () => {
  const games = load(game('Anna', '1. e4 e5 *') + '\n\n' + game('Ben', '1. d4 d5 2. c4 *'))
  assert.deepStrictEqual(games.map(g => g.headers('White')), ['Anna', 'Ben'])
  assert.ok(games[1].originalPGN.endsWith('1. d4 d5 2. c4 *'), JSON.stringify(games[1].originalPGN))
})

test('a single pasted game is loaded with all its moves', () => {
  const games = load(game('Anna', '1. e4 e5\n2. Nf3 Nc6 3. Bb5 *'))
  assert.strictEqual(games.length, 1)
  assert.ok(games[0].originalPGN.endsWith('3. Bb5 *'))
})
