import test from 'node:test'
import assert from 'node:assert/strict'
import { readSaved, isRecord, writeSaved } from '../app/saved.js'

const store = data => ({ getItem: k => (k in data ? data[k] : null) })

test('a saved value reads back', () => {
  assert.deepEqual(readSaved('a', {}, isRecord, store({ a: '{"x":1}' })), { x: 1 })
  assert.deepEqual(readSaved('h', [], Array.isArray, store({ h: '[1,2]' })), [1, 2])
})

test('missing, cut short or the wrong shape: the fallback', () => {
  for (const raw of [undefined, '{', '[1,', '', 'null', '"x"', '123', '[]']) {
    const s = store(raw === undefined ? {} : { a: raw })
    assert.deepEqual(readSaved('a', { d: 1 }, isRecord, s), { d: 1 }, `raw ${raw}`)
  }
  assert.deepEqual(readSaved('h', [], Array.isArray, store({ h: '{"0":1}' })), [])
})

test('storage that throws (blocked, quota) is not saved', () => {
  const broken = { getItem() { throw new Error('SecurityError') } }
  assert.equal(readSaved('a', 7, () => true, broken), 7)
})

test('a full storage makes room, then keeps the value', () => {
  const data = {}
  let room = 1
  const s = { setItem(k, v) { if (!(k in data) && Object.keys(data).length >= room) throw new Error('QuotaExceededError'); data[k] = v } }
  data.old = 'x'
  const freed = []
  assert.equal(writeSaved('h', '[1]', { storage: s, makeRoom: () => { if (!('old' in data)) return false; delete data.old; freed.push('old'); return true } }), true)
  assert.deepEqual(freed, ['old'])
  assert.equal(data.h, '[1]')
  // nothing left to free: false, and no throw
  assert.equal(writeSaved('z', '1', { storage: s }), false)
})
