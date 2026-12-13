import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiPortFromSearch } from '../app/api-port.js';

test('apiPortFromSearch reads ?api= and falls back to 3000', () => {
  assert.equal(apiPortFromSearch('?api=51234'), 51234);
  assert.equal(apiPortFromSearch('?demo&api=3001'), 3001);
  for (const bad of ['', '?api=', '?api=abc', '?api=0', '?api=70000', '?api=3.5', null]) assert.equal(apiPortFromSearch(bad), 3000, String(bad));
});
