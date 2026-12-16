import test from 'node:test';
import assert from 'node:assert/strict';
import { SLEEP_STEPS, secondsLeft, sleepIndicator, sleepLabel, sleepToast } from '../app/sleep-timer.js';

test('steps end with 本曲 before going back to off', () => {
  assert.deepEqual(SLEEP_STEPS, [0, 15, 30, 45, 60, 'song']);
});

test('secondsLeft counts from the deadline, never below 0', () => {
  assert.equal(secondsLeft(10_000, 0), 10);
  assert.equal(secondsLeft(10_000, 9_001), 1);
  assert.equal(secondsLeft(10_000, 12_000), 0);
  // a timer that only woke up after 59 s still shows the right time
  assert.equal(secondsLeft(15 * 60_000, 59_000), 15 * 60 - 59);
});

test('indicator, label and toast for each kind of step', () => {
  assert.equal(sleepIndicator(0, 0), '');
  assert.equal(sleepIndicator(30, 29 * 60 + 5), '29m');
  assert.equal(sleepIndicator(15, 42), '42s');
  assert.equal(sleepIndicator('song', 0), '本曲');
  assert.equal(sleepLabel(0, 0), '睡眠定时：关');
  assert.equal(sleepLabel(30, 29 * 60 + 5), '睡眠定时：30 分钟后停止');
  assert.equal(sleepLabel(15, 42), '睡眠定时：42 秒后停止');
  assert.equal(sleepLabel('song', 0), '睡眠定时：这首歌播完后停止');
  assert.equal(sleepToast(45), '45 分钟后停止播放');
  assert.equal(sleepToast('song'), '这首歌播完后停止');
});

test('sleepGain: untouched until the last minute, then down 40 dB evenly', async () => {
  const { sleepGain } = await import('../app/sleep-timer.js');
  assert.equal(sleepGain(600), 1);
  assert.equal(sleepGain(60), 1);
  assert.ok(Math.abs(sleepGain(30) - 0.1) < 1e-9);   // halfway: -20 dB
  assert.ok(Math.abs(sleepGain(0) - 0.01) < 1e-9);   // the end: -40 dB, then it stops
  assert.ok(sleepGain(45) > sleepGain(44));
  assert.ok(Math.abs(sleepGain(10, 20) - 0.1) < 1e-9);   // 本曲: over 20 s
  assert.equal(sleepGain(NaN), 1);
});
