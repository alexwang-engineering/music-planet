import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, easePresence, galaxyLayout, spinStep, armAngle, VINYL_RPM } from '../app/visual-modes.js';

test('layout is deterministic (same galaxy every launch)', () => {
  const a = galaxyLayout(500), b = galaxyLayout(500);
  assert.deepEqual([...a.radius.slice(0, 20)], [...b.radius.slice(0, 20)]);
  assert.notEqual(mulberry32(1)(), mulberry32(2)());
});

test('stars stay inside the disc and crowd toward the core', () => {
  const { radius, rnd } = galaxyLayout(4000, { maxR: 1.9 });
  let inner = 0;
  for (const r of radius) { assert.ok(r >= 0.05 && r <= 1.9 + 1e-6); if (r < 0.95) inner++; }
  // the inner half of the radius is a quarter of the area but holds over half the stars
  assert.ok(inner / radius.length > 0.5, `inner share ${inner / radius.length}`);
  for (let i = 1; i < rnd.length; i += 3) assert.ok(rnd[i] > 0.5 && rnd[i] < 2.8);   // sizes
});

test('presence eases 0→1 smoothly and clamps', () => {
  assert.equal(easePresence(-1), 0);
  assert.equal(easePresence(0), 0);
  assert.equal(easePresence(0.5), 0.5);
  assert.equal(easePresence(1), 1);
  assert.equal(easePresence(3), 1);
  assert.ok(easePresence(0.1) < 0.1 && easePresence(0.9) > 0.9);
});

test('the platter spins up to 33⅓ rpm, follows the playback speed, and coasts to a stop', () => {
  const full = (VINYL_RPM / 60) * Math.PI * 2;
  let s = 0;
  for (let i = 0; i < 300; i++) s = spinStep(s, { playing: true, dt: 1 / 60 });
  assert.ok(Math.abs(s - full) < 0.01, `up to speed: ${s}`);
  let half = 0;
  for (let i = 0; i < 300; i++) half = spinStep(half, { playing: true, speed: 0.5, dt: 1 / 60 });
  assert.ok(Math.abs(half - full / 2) < 0.01);
  const after1s = (() => { let x = full; for (let i = 0; i < 60; i++) x = spinStep(x, { playing: false, dt: 1 / 60 }); return x; })();
  assert.ok(after1s > 0 && after1s < full * 0.3, `slowing: ${after1s}`);
  let stop = full; for (let i = 0; i < 600; i++) stop = spinStep(stop, { playing: false, dt: 1 / 60 });
  assert.ok(stop < 1e-3);
});

test('armAngle: off the record at rest, lead-in at the start, run-out at the end', () => {
  // Same pivot and arm length as createVinyl; the arm swings clockwise (negative z).
  const stylusR = (a) => Math.hypot(1.08 + 1.13 * Math.sin(-a), 0.86 - 1.13 * Math.cos(-a));
  assert.equal(armAngle({ down: 0, progress: 0.5 }), 0);
  assert.ok(stylusR(armAngle({ down: 0, progress: 0 })) > 1.05, 'rest is off the disc');
  const start = stylusR(armAngle({ down: 1, progress: 0 }));
  const end = stylusR(armAngle({ down: 1, progress: 1 }));
  assert.ok(start > 0.9 && start < 1, `lead-in near the edge (${start})`);
  assert.ok(end > 0.36 && end < 0.5, `run-out just outside the label (${end})`);
  assert.equal(armAngle({ down: 1, progress: 7 }), armAngle({ down: 1, progress: 1 }));
  assert.equal(armAngle({ down: 1, progress: NaN }), armAngle({ down: 1, progress: 0 }));
});
