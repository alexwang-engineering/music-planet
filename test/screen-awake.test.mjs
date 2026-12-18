import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ScreenAwake } from '../app/screen-awake.js';

function fakeWakeLock({ refuse = false, delay = 0 } = {}) {
  const api = {
    requests: 0, live: 0, refuse,
    async request(type) {
      assert.equal(type, 'screen');
      api.requests++;
      if (delay) await new Promise(r => setTimeout(r, delay));
      if (api.refuse) throw new DOMException('not allowed', 'NotAllowedError');
      api.live++;
      const listeners = [];
      const lock = {
        released: false,
        addEventListener(name, fn) { if (name === 'release') listeners.push(fn); },
        async release() { if (lock.released) return; lock.released = true; api.live--; listeners.forEach(fn => fn()); },
      };
      api.last = lock;
      return lock;
    },
  };
  return api;
}

test('ScreenAwake holds one lock while wanted and gives it back after', async () => {
  const api = fakeWakeLock();
  const s = new ScreenAwake(api);
  await s.set(true);
  await s.set(true);
  assert.equal(api.requests, 1, 'asked once');
  assert.equal(s.held, true);
  await s.set(false);
  assert.equal(api.live, 0);
  assert.equal(s.held, false);
  await s.set(false);
  await s.set(true);
  assert.equal(api.requests, 2);
  assert.equal(api.live, 1);
});

test('ScreenAwake: a change of mind while the request is on its way is honoured', async () => {
  const api = fakeWakeLock({ delay: 10 });
  const s = new ScreenAwake(api);
  const first = s.set(true);
  s.set(false);                 // paused before the lock arrived
  await first;
  assert.equal(api.live, 0, 'the late lock is given back');
  assert.equal(s.held, false);
  const again = s.set(true);
  s.set(false); s.set(true);    // off and on again: still one request, lock kept
  await again;
  assert.equal(api.live, 1);
  assert.equal(api.requests, 2);
});

test('ScreenAwake: the browser taking the lock away (window hidden) is noticed, and asked for again', async () => {
  const api = fakeWakeLock();
  const s = new ScreenAwake(api);
  await s.set(true);
  await api.last.release();     // what the browser does when the page is hidden
  assert.equal(s.held, false);
  await s.set(true);            // visible again
  assert.equal(api.requests, 2);
  assert.equal(s.held, true);
});

test('ScreenAwake: a refusal or a missing API never throws', async () => {
  const api = fakeWakeLock({ refuse: true });
  const s = new ScreenAwake(api);
  await s.set(true);
  assert.equal(s.held, false);
  api.refuse = false;
  await s.set(true);
  assert.equal(s.held, true, 'tries again at the next change');
  const none = new ScreenAwake(undefined);
  await none.set(true);
  await none.set(false);
  assert.equal(none.held, false);
});
