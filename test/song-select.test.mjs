import test from 'node:test';
import assert from 'node:assert/strict';
import { toggleSelected, selectRange, selectedSongs, pruneSelected, selectionLabel } from '../app/song-select.js';

const shown = [1, 2, 3, 4, 5, 6].map(id => ({ id, name: 's' + id }));
const ids = shown.map(s => s.id);

test('toggleSelected adds and removes by id, as strings, without changing the old set', () => {
  const a = toggleSelected(new Set(), 3);
  assert.deepEqual([...a], ['3']);
  const b = toggleSelected(a, '3');
  assert.deepEqual([...b], []);
  assert.deepEqual([...a], ['3']);
});

test('selectRange takes the songs between the anchor and the row, either way', () => {
  assert.deepEqual([...selectRange(ids, 2, 5)].sort(), ['2', '3', '4', '5']);
  assert.deepEqual([...selectRange(ids, 5, 2)].sort(), ['2', '3', '4', '5']);
  assert.deepEqual([...selectRange(ids, null, 4)], ['4']);
  assert.deepEqual([...selectRange(ids, 99, 4)], ['4']);          // anchor filtered away
  assert.deepEqual([...selectRange(ids, 1, 99)], []);              // row not in the list
  assert.deepEqual([...selectRange(ids, 4, 5, new Set(['1']))].sort(), ['1', '4', '5']);
});

test('selectedSongs keeps the list order and drops repeats', () => {
  const picked = new Set(['5', '1', '3']);
  assert.deepEqual(selectedSongs(shown, picked).map(s => s.id), [1, 3, 5]);
  assert.deepEqual(selectedSongs([...shown, { id: 3 }], picked).map(s => s.id), [1, 3, 5]);
});

test('pruneSelected lets go of songs no longer shown, and keeps the same set when nothing changed', () => {
  const picked = new Set(['1', '2', '9']);
  assert.deepEqual([...pruneSelected(picked, shown)], ['1', '2']);
  const same = new Set(['1', '2']);
  assert.equal(pruneSelected(same, shown), same);
});

test('selectionLabel', () => {
  assert.equal(selectionLabel(3), '已选 3 首');
});
