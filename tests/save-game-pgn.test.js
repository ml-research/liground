// Regression test: "Save game" must write the main line of the move tree.
// It used to write the store's flat `moves` list, which holds every move the
// user played, variations included, in the order they were played.
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

// Load the methods of SaveGameModal.vue without a Vue toolchain.
const sfc = fs.readFileSync(path.join(__dirname, '../src/renderer/components/SaveGameModal.vue'), 'utf8')
const script = sfc.match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(/^import .*$/mg, '')
  .replace('export default', 'return')
const component = new Function('mapGetters', 'ffish', script)(() => ({}), {})

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

// Build move objects the way the store's appendMoves does: `moves` keeps every move in the
// order it was played, `prev.main` / `mainFirstMove` mark the main line.
function tree () {
  const moves = []
  let mainFirstMove = null
  const add = (name, prev, comment) => {
    const move = { name, prev, next: [], main: undefined, comment }
    moves.push(move)
    if (prev) {
      prev.next.push(move)
      if (!prev.main) prev.main = move
    } else if (!mainFirstMove) {
      mainFirstMove = move
    }
    return move
  }
  return { moves, add, get mainFirstMove () { return mainFirstMove }, set mainFirstMove (m) { mainFirstMove = m } }
}

function movesText (t) {
  const ctx = { ...component.methods, moves: t.moves, mainFirstMove: t.mainFirstMove, startFen: START }
  return ctx.generateMovesSAN()
}

test('a black variation is not written into the main line', () => {
  const t = tree()
  const e4 = t.add('e4')
  const e5 = t.add('e5', e4)
  t.add('Nf3', e5)
  t.add('c5', e4) // user went back to 1. e4 and tried 1... c5
  assert.strictEqual(movesText(t), '1. e4 e5 2. Nf3 *')
})

test('a white variation is not written into the main line', () => {
  const t = tree()
  const e4 = t.add('e4')
  const e5 = t.add('e5', e4)
  const nf3 = t.add('Nf3', e5)
  t.add('Bc4', e5)
  t.add('Nc6', nf3)
  assert.strictEqual(movesText(t), '1. e4 e5 2. Nf3 Nc6 *')
})

test('a promoted variation is saved as the main line', () => {
  const t = tree()
  const e4 = t.add('e4')
  t.add('e5', e4)
  const d4 = t.add('d4')
  const d5 = t.add('d5', d4)
  t.mainFirstMove = d4 // "Promote variation" on 1. d4 d5
  assert.ok(d4.main === d5)
  assert.strictEqual(movesText(t), '1. d4 d5 *')
})

test('comments on main line moves are kept', () => {
  const t = tree()
  const e4 = t.add('e4', undefined, 'best by test')
  t.add('e5', e4, 'solid')
  t.add('d5', e4, 'Scandinavian')
  assert.strictEqual(movesText(t), '1. e4 {best by test} e5 {solid} *')
})

test('an empty game is saved as *', () => {
  assert.strictEqual(movesText(tree()), '*')
})
