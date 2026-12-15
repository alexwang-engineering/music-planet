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
