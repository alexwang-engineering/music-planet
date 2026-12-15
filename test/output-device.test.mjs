import test from 'node:test';
import assert from 'node:assert/strict';
import { outputChoices, sinkFor, hasChoice, systemDeviceName } from '../app/output-device.js';

const devices = [
  { kind: 'audioinput', deviceId: 'mic', label: 'MacBook 麦克风' },
  { kind: 'audiooutput', deviceId: 'default', label: 'Default - MacBook Pro Speakers (Built-in)' },
  { kind: 'audiooutput', deviceId: 'communications', label: 'Communications - Headset' },
  { kind: 'audiooutput', deviceId: 'spk', label: 'MacBook Pro Speakers (Built-in)' },
  { kind: 'audiooutput', deviceId: 'pods', label: 'AirPods Pro (05ac:200e)' },
];

test('rows: follow the system first, then each real output once, with tidy names', () => {
  const rows = outputChoices(devices, '');
  assert.deepEqual(rows.map(r => r.id), ['', 'spk', 'pods']);
  assert.deepEqual(rows.map(r => r.name), ['跟随系统', 'MacBook Pro Speakers (Built-in)', 'AirPods Pro']);
  assert.equal(rows[0].hint, 'MacBook Pro Speakers (Built-in)');
  assert.deepEqual(rows.map(r => r.active), [true, false, false]);
});

test('the saved device is active while it is plugged in; otherwise the system default is', () => {
  assert.deepEqual(outputChoices(devices, 'pods').map(r => r.active), [false, false, true]);
  const gone = devices.filter(d => d.deviceId !== 'pods');
  assert.deepEqual(outputChoices(gone, 'pods').map(r => r.active), [true, false]);
  assert.equal(sinkFor(devices, 'pods'), 'pods');
  assert.equal(sinkFor(gone, 'pods'), '');
  assert.equal(sinkFor(devices, ''), '');
});

test('no labels (no permission) still gives usable names', () => {
  const rows = outputChoices([{ kind: 'audiooutput', deviceId: 'a', label: '' }, { kind: 'audiooutput', deviceId: 'b', label: '' }]);
  assert.deepEqual(rows.map(r => r.name), ['跟随系统', '输出设备 1', '输出设备 2']);
});

test('a choice exists only with two or more real outputs', () => {
  assert.equal(hasChoice(devices), true);
  assert.equal(hasChoice([{ kind: 'audiooutput', deviceId: 'default', label: 'Default' }, { kind: 'audiooutput', deviceId: 'x', label: 'X' }]), false);
  assert.equal(hasChoice([{ kind: 'audiooutput', deviceId: '', label: '' }]), false);   // browsers that hide devices
  assert.equal(hasChoice([]), false);
});

test('the system device name reads the default entry in any language', () => {
  assert.equal(systemDeviceName([{ kind: 'audiooutput', deviceId: 'default', label: '默认 - AirPods' }]), 'AirPods');
  assert.equal(systemDeviceName([{ kind: 'audiooutput', deviceId: 'default', label: 'Default' }]), '');
  assert.equal(systemDeviceName([]), '');
});
