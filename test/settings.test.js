const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { normalizeSettings, createSettingsStore } = require('../src/main/settings.js');
const { defaultSettings } = require('../src/main/timer.js');

function tempFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pomo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'settings.json');
}

test('文件不存在时返回默认值', (t) => {
  const store = createSettingsStore({ filePath: tempFile(t) });
  assert.deepEqual(store.get(), { ...defaultSettings(), sound: true });
});

test('update 合并并持久化，重新加载仍在', (t) => {
  const filePath = tempFile(t);
  const store = createSettingsStore({ filePath });
  const next = store.update({ focusMin: 50 });
  assert.equal(next.focusMin, 50);
  assert.equal(next.shortBreakMin, 5);

  const reloaded = createSettingsStore({ filePath });
  assert.equal(reloaded.get().focusMin, 50);
  assert.equal(reloaded.get().shortBreakMin, 5);
});

test('损坏 JSON 回退默认值且不抛异常', (t) => {
  const filePath = tempFile(t);
  fs.writeFileSync(filePath, '{oops');
  const store = createSettingsStore({ filePath });
  assert.deepEqual(store.get(), { ...defaultSettings(), sound: true });
  store.update({ focusMin: 30 });
  assert.equal(store.get().focusMin, 30);
});

test('缺字段/NaN/越界被夹取', () => {
  const s = normalizeSettings({
    focusMin: NaN,
    shortBreakMin: 999,
    longBreakMin: 0,
    longBreakEvery: 11,
    autoStart: 'yes',
  });
  assert.equal(s.focusMin, 25);
  assert.equal(s.shortBreakMin, 30);
  assert.equal(s.longBreakMin, 1);
  assert.equal(s.longBreakEvery, 10);
  assert.equal(s.autoStart, true);

  assert.deepEqual(normalizeSettings(null), { ...defaultSettings(), sound: true });
  assert.deepEqual(normalizeSettings({}), { ...defaultSettings(), sound: true });
  assert.equal(normalizeSettings({ focusMin: 0 }).focusMin, 1);
  assert.equal(normalizeSettings({ focusMin: 120.9 }).focusMin, 120);
});

test('session 存取往返，非法 session 返回 null', (t) => {
  const store = createSettingsStore({ filePath: tempFile(t) });
  const session = { phase: 'focus', status: 'running', endsAt: 123, remainingMs: 1000, totalMs: 60000, completedInRound: 2 };
  store.saveSession(session);
  assert.deepEqual(store.loadSession(), session);
  store.saveSession('nope');
  assert.equal(store.loadSession(), null);
});

test('窗口位置可存取', (t) => {
  const store = createSettingsStore({ filePath: tempFile(t) });
  assert.equal(store.loadWindowBounds(), null);
  const bounds = { x: 10, y: 20, width: 320, height: 180 };
  store.saveWindowBounds(bounds);
  assert.deepEqual(store.loadWindowBounds(), bounds);
});
