// 输出设备: which speakers or headphones Nebula plays through, without changing the system's setting.
// Pure helpers; the renderer owns the AudioContext and the panel.

// Chromium lists a "default" entry (whatever the system uses) and, on Windows, a
// "communications" one, as well as the real devices. The default entry's label is
// "Default - <device>" (or the OS language's word for default).
const DEFAULT_ID = 'default';

function cleanName(label) {
  return String(label || '').replace(/\s*\((?:[0-9a-f]{4}:[0-9a-f]{4})\)\s*$/i, '').trim();
}

// The device the system default currently points at, from the default entry's label.
export function systemDeviceName(devices) {
  const d = devices.find(x => x.kind === 'audiooutput' && x.deviceId === DEFAULT_ID);
  if (!d) return '';
  const m = cleanName(d.label).match(/^[^-–—]+[-–—]\s*(.+)$/);
  return m ? m[1].trim() : '';
}

// The rows the panel shows: 跟随系统 first, then every real output once.
// savedId is the listener's choice ('' = follow the system).
export function outputChoices(devices, savedId = '') {
  const outs = (devices || []).filter(d => d && d.kind === 'audiooutput' && d.deviceId
    && d.deviceId !== DEFAULT_ID && d.deviceId !== 'communications');
  const present = outs.some(d => d.deviceId === savedId);
  const active = present ? savedId : '';
  const sys = systemDeviceName(devices || []);
  const rows = [{ id: '', name: '跟随系统', hint: sys, active: active === '' }];
  outs.forEach((d, i) => rows.push({ id: d.deviceId, name: cleanName(d.label) || `输出设备 ${i + 1}`, hint: '', active: d.deviceId === active }));
  return rows;
}

// Which sink to use now: the saved device while it is plugged in, otherwise the system's.
export function sinkFor(devices, savedId = '') {
  if (!savedId) return '';
  return (devices || []).some(d => d && d.kind === 'audiooutput' && d.deviceId === savedId) ? savedId : '';
}

// The panel is worth showing only when there is a real choice to make.
export function hasChoice(devices) {
  return outputChoices(devices).length > 2;
}
