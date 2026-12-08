const test = require('node:test');
const assert = require('node:assert/strict');
const { describePhaseComplete } = require('../src/main/notify.js');

const settings = { focusMin: 25, shortBreakMin: 5, longBreakMin: 15 };

test('专注结束进入短休', () => {
  const msg = describePhaseComplete({ from: 'focus', to: 'shortBreak', completed: true }, settings);
  assert.deepEqual(msg, { title: '专注结束', body: '休息 5 分钟，起来走两步' });
});

test('专注结束进入长休', () => {
  const msg = describePhaseComplete({ from: 'focus', to: 'longBreak', completed: true }, settings);
  assert.deepEqual(msg, { title: '专注结束', body: '长休 15 分钟，离开屏幕走一走' });
});

test('休息结束回到专注', () => {
  assert.deepEqual(describePhaseComplete({ from: 'shortBreak', to: 'focus', completed: true }, settings), {
    title: '休息结束',
    body: '开始下一个 25 分钟专注',
  });
  assert.deepEqual(describePhaseComplete({ from: 'longBreak', to: 'focus', completed: true }, settings), {
    title: '休息结束',
    body: '开始下一个 25 分钟专注',
  });
});

test('文案跟随自定义时长', () => {
  const custom = { focusMin: 50, shortBreakMin: 10, longBreakMin: 20 };
  assert.equal(
    describePhaseComplete({ from: 'focus', to: 'shortBreak', completed: true }, custom).body,
    '休息 10 分钟，起来走两步',
  );
  assert.equal(
    describePhaseComplete({ from: 'focus', to: 'longBreak', completed: true }, custom).body,
    '长休 20 分钟，离开屏幕走一走',
  );
  assert.equal(
    describePhaseComplete({ from: 'shortBreak', to: 'focus', completed: true }, custom).body,
    '开始下一个 50 分钟专注',
  );
});

test('跳过不产生提醒', () => {
  assert.equal(describePhaseComplete({ from: 'focus', to: 'shortBreak', completed: false }, settings), null);
  assert.equal(describePhaseComplete(null, settings), null);
});
