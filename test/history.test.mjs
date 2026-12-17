import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remoteRecent, mergeHistory, deviceLabel } from '../app/history.js';

const song = (id, name = 'S' + id) => ({ id, name, ar: [{ id: 1, name: 'A' }], al: { id: 2, name: 'Al', picUrl: 'p' }, dt: 1000 });
const body = { code: 200, data: { total: 3, list: [
  { resourceId: '11', playTime: 5000, resourceType: 'SONG', data: song(11), banned: false, multiTerminalInfo: { osText: 'iPhone' } },
  { resourceId: '12', playTime: 3000, data: song(12), banned: true },
  { resourceId: '13', playTime: 1000, data: song(13), multiTerminalInfo: { osText: 'PC' } },
  { resourceId: 'x', playTime: 1, data: null },
] } };

test('remoteRecent reads data.list, skips banned and empty', () => {
  const r = remoteRecent(body);
  assert.deepEqual(r.map(x => [x.song.id, x.at, x.device]), [[11, 5000, 'iPhone'], [13, 1000, 'PC']]);
  assert.equal(r[0].song.al.picUrl, 'p');
  assert.deepEqual(remoteRecent(null), []);
  assert.deepEqual(remoteRecent({ code: 301 }), []);
});

test('mergeHistory: newest first, each song once, local play wins the label', () => {
  const local = [{ ...song(13), at: 6000 }, { ...song(14), at: 2000 }];
  const out = mergeHistory(local, remoteRecent(body), { now: 10000 });
  assert.deepEqual(out.map(s => [s.id, s.device]), [[13, ''], [11, 'iPhone'], [14, '']]);
});

test('mergeHistory: a newer remote play of a local song shows where it was played', () => {
  const out = mergeHistory([{ ...song(11), at: 100 }], remoteRecent(body), { now: 10000 });
  assert.deepEqual(out.map(s => [s.id, s.device]), [[11, 'iPhone'], [13, 'PC']]);
});

test('mergeHistory: 清除 and per-song hide only hide plays up to that time', () => {
  const remote = remoteRecent(body);
  assert.deepEqual(mergeHistory([], remote, { clearedAt: 1000, now: 9e3 }).map(s => s.id), [11]);
  assert.deepEqual(mergeHistory([{ ...song(20), at: 8000 }], remote, { clearedAt: 6000, now: 9e3 }).map(s => s.id), [20]);
  assert.deepEqual(mergeHistory([], remote, { hidden: { 11: 5000 }, now: 9e3 }).map(s => s.id), [13]);
  assert.deepEqual(mergeHistory([], [{ song: song(11), at: 7000, device: 'iPhone' }], { hidden: { 11: 5000 } }).map(s => s.id), [11]);
});

test('mergeHistory: old untimed local entries keep their order; max caps the list', () => {
  const out = mergeHistory([song(1), song(2), song(3)], [], { now: 1e9 });
  assert.deepEqual(out.map(s => s.id), [1, 2, 3]);
  assert.equal(mergeHistory(Array.from({ length: 80 }, (_, i) => ({ ...song(i), at: 1000 - i })), [], { max: 50 }).length, 50);
});

test('deviceLabel hides this-computer labels', () => {
  assert.equal(deviceLabel('iPhone'), 'iPhone');
  assert.equal(deviceLabel('PC'), '');
  assert.equal(deviceLabel('Mac'), '');
  assert.equal(deviceLabel('网页版'), '');
  assert.equal(deviceLabel(''), '');
});

test('handoffCandidate offers the phone song played after this computer, once, while fresh', async () => {
  const { handoffCandidate } = await import('../app/history.js');
  const now = 10 * 3600e3;
  const phone = { song: { id: 1, name: '晴天' }, at: now - 600e3, device: 'iPhone' };
  const pc = { song: { id: 2 }, at: now - 1200e3, device: 'pc' };
  assert.equal(handoffCandidate([pc, phone], { localAt: now - 3600e3, now }), phone);
  assert.equal(handoffCandidate([pc, phone], { localAt: now - 60e3, now }), null, 'this computer played later');
  assert.equal(handoffCandidate([pc, phone], { localAt: 0, seenAt: phone.at, now }), null, 'already offered');
  assert.equal(handoffCandidate([{ ...phone, at: now - 7 * 3600e3 }], { now }), null, 'too old');
  assert.equal(handoffCandidate([{ ...pc, at: now - 10e3 }, phone], { now }), null, 'newest play was on a PC');
  assert.equal(handoffCandidate([], { now }), null);
});
