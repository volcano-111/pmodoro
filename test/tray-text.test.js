const test = require('node:test');
const assert = require('node:assert/strict');
const { tooltipFor } = require('../src/main/tray-text.js');

function state(phase, status, remainingMs) {
  return { timer: { phase, status, remainingMs } };
}

test('专注运行中显示剩余时间', () => {
  assert.equal(tooltipFor(state('focus', 'running', 24 * 60_000 + 13_000)), '专注中 · 24:13');
});

test('暂停优先于阶段文案', () => {
  assert.equal(tooltipFor(state('focus', 'paused', 12 * 60_000 + 5_000)), '已暂停 · 12:05');
  assert.equal(tooltipFor(state('shortBreak', 'paused', 60_000)), '已暂停 · 01:00');
});

test('休息阶段显示休息中', () => {
  assert.equal(tooltipFor(state('shortBreak', 'running', 4 * 60_000 + 30_000)), '休息中 · 04:30');
  assert.equal(tooltipFor(state('longBreak', 'running', 14 * 60_000 + 59_000)), '休息中 · 14:59');
});

test('就绪阶段显示就绪与满时长', () => {
  assert.equal(tooltipFor(state('focus', 'ready', 25 * 60_000)), '就绪 · 25:00');
  assert.equal(tooltipFor(state('longBreak', 'ready', 15 * 60_000)), '就绪 · 15:00');
});

test('剩余不足一秒按一秒显示', () => {
  assert.equal(tooltipFor(state('focus', 'running', 400)), '专注中 · 00:01');
});
