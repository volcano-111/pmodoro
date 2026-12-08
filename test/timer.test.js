const test = require('node:test');
const assert = require('node:assert/strict');
const { createTimer, defaultSettings } = require('../src/main/timer.js');

function fakeClock(t0 = 1_700_000_000_000) {
  let t = t0;
  return { now: () => t, advance: (ms) => { t += ms; } };
}

test('初始为 25:00 专注就绪', () => {
  const clock = fakeClock();
  const timer = createTimer({ settings: defaultSettings(), now: clock.now });
  const s = timer.getState();
  assert.equal(s.phase, 'focus');
  assert.equal(s.status, 'ready');
  assert.equal(s.remainingMs, 25 * 60_000);
  assert.equal(s.completedInRound, 0);
});

test('开始后按墙钟递减', () => {
  const clock = fakeClock();
  const timer = createTimer({ settings: defaultSettings(), now: clock.now });
  timer.start();
  clock.advance(1_000);
  assert.equal(timer.getState().remainingMs, 25 * 60_000 - 1_000);
  assert.equal(timer.getState().status, 'running');
});

test('暂停后剩余时间不再变化', () => {
  const clock = fakeClock();
  const timer = createTimer({ settings: defaultSettings(), now: clock.now });
  timer.start();
  clock.advance(60_000);
  timer.pause();
  clock.advance(60_000);
  assert.equal(timer.getState().remainingMs, 24 * 60_000);
  assert.equal(timer.getState().status, 'paused');
});

test('专注到点后进入短休并自动开始', () => {
  const clock = fakeClock();
  const events = [];
  const timer = createTimer({
    settings: defaultSettings(),
    now: clock.now,
    onPhaseComplete: (e) => events.push(e),
  });
  timer.start();
  clock.advance(25 * 60_000);
  timer.tick();
  assert.deepEqual(events.map((e) => [e.from, e.to, e.completed]), [
    ['focus', 'shortBreak', true],
  ]);
  const s = timer.getState();
  assert.equal(s.status, 'running');
  assert.equal(s.remainingMs, 5 * 60_000);
  assert.equal(s.completedInRound, 1);
});

test('第 4 个专注后进入长休，长休结束后计数清零', () => {
  const clock = fakeClock();
  const timer = createTimer({ settings: defaultSettings(), now: clock.now });

  for (let i = 1; i <= 4; i += 1) {
    timer.start();
    clock.advance(25 * 60_000);
    timer.tick();
    const s = timer.getState();
    assert.equal(s.phase, i < 4 ? 'shortBreak' : 'longBreak');
    assert.equal(s.completedInRound, i);
    timer.start();
    clock.advance((i < 4 ? 5 : 15) * 60_000);
    timer.tick();
  }

  const s = timer.getState();
  assert.equal(s.phase, 'focus');
  assert.equal(s.completedInRound, 0);
});

test('长休间隔为 1 时每次专注后都进长休', () => {
  const clock = fakeClock();
  const timer = createTimer({
    settings: { ...defaultSettings(), longBreakEvery: 1 },
    now: clock.now,
  });
  timer.start();
  clock.advance(25 * 60_000);
  timer.tick();
  assert.equal(timer.getState().phase, 'longBreak');
  assert.equal(timer.getState().completedInRound, 1);
});

test('autoStart=false 时到点停在下一阶段就绪', () => {
  const clock = fakeClock();
  const timer = createTimer({
    settings: { ...defaultSettings(), autoStart: false },
    now: clock.now,
  });
  timer.start();
  clock.advance(25 * 60_000);
  timer.tick();
  const s = timer.getState();
  assert.equal(s.phase, 'shortBreak');
  assert.equal(s.status, 'ready');
  assert.equal(s.remainingMs, 5 * 60_000);
});

test('睡眠式时钟跳跃只补一次完成，下一阶段从现在起算', () => {
  const clock = fakeClock();
  const events = [];
  const timer = createTimer({
    settings: defaultSettings(),
    now: clock.now,
    onPhaseComplete: (e) => events.push(e),
  });
  timer.start();
  clock.advance(30 * 60_000);
  timer.tick();
  assert.equal(events.length, 1);
  assert.equal(timer.getState().phase, 'shortBreak');
  assert.equal(timer.getState().remainingMs, 5 * 60_000);
});

test('toggle 在开始与暂停间切换', () => {
  const clock = fakeClock();
  const timer = createTimer({ settings: defaultSettings(), now: clock.now });
  timer.toggle();
  assert.equal(timer.getState().status, 'running');
  timer.toggle();
  assert.equal(timer.getState().status, 'paused');
});

test('重置回到本阶段就绪且满时长，计数不变', () => {
  const clock = fakeClock();
  const timer = createTimer({ settings: defaultSettings(), now: clock.now });
  timer.start();
  clock.advance(25 * 60_000);
  timer.tick();
  timer.start();
  clock.advance(60_000);
  timer.reset();
  const s = timer.getState();
  assert.equal(s.phase, 'shortBreak');
  assert.equal(s.status, 'ready');
  assert.equal(s.remainingMs, 5 * 60_000);
  assert.equal(s.completedInRound, 1);
});

test('跳过不计数、不通知，并按 autoStart 进入下一阶段', () => {
  const clock = fakeClock();
  const events = [];
  const timer = createTimer({
    settings: defaultSettings(),
    now: clock.now,
    onPhaseComplete: (e) => events.push(e),
  });
  timer.start();
  timer.skip();
  const s = timer.getState();
  assert.equal(events.length, 0);
  assert.equal(s.phase, 'shortBreak');
  assert.equal(s.status, 'running');
  assert.equal(s.completedInRound, 0);
});

test('改时长对就绪阶段立即生效，对运行中阶段从下一阶段生效', () => {
  const clock = fakeClock();
  const timer = createTimer({ settings: defaultSettings(), now: clock.now });
  timer.applySettings({ focusMin: 50 });
  assert.equal(timer.getState().remainingMs, 50 * 60_000);

  timer.start();
  clock.advance(60_000);
  timer.applySettings({ focusMin: 80 });
  assert.equal(timer.getState().remainingMs, 49 * 60_000);
  assert.equal(timer.getState().totalMs, 50 * 60_000);

  clock.advance(49 * 60_000);
  timer.tick();
  assert.equal(timer.getState().phase, 'shortBreak');
});

test('暂停状态的 serialize/restore 往返一致', () => {
  const clock = fakeClock();
  const timer = createTimer({ settings: defaultSettings(), now: clock.now });
  timer.start();
  clock.advance(5 * 60_000);
  timer.pause();
  const saved = timer.serialize();

  const restored = createTimer({
    settings: defaultSettings(),
    now: clock.now,
    savedState: saved,
  });
  clock.advance(60 * 60_000);
  const s = restored.getState();
  assert.equal(s.status, 'paused');
  assert.equal(s.remainingMs, 20 * 60_000);
  assert.equal(s.completedInRound, 0);
});

test('运行中未到点的 restore 继续倒计时', () => {
  const clock = fakeClock();
  const timer = createTimer({ settings: defaultSettings(), now: clock.now });
  timer.start();
  clock.advance(2 * 60_000);
  const saved = timer.serialize();

  const restored = createTimer({
    settings: defaultSettings(),
    now: clock.now,
    savedState: saved,
  });
  assert.equal(restored.getState().status, 'running');
  clock.advance(60_000);
  assert.equal(restored.getState().remainingMs, 22 * 60_000);
});

test('关闭期间已到点：不计数、不通知，进入下一阶段', () => {
  const clock = fakeClock();
  const events = [];
  const timer = createTimer({
    settings: defaultSettings(),
    now: clock.now,
    onPhaseComplete: (e) => events.push(e),
  });
  timer.start();
  clock.advance(30 * 60_000);
  const saved = timer.serialize();

  const restored = createTimer({
    settings: defaultSettings(),
    now: clock.now,
    onPhaseComplete: (e) => events.push(e),
    savedState: saved,
  });
  const s = restored.getState();
  assert.equal(events.length, 0);
  assert.equal(s.phase, 'shortBreak');
  assert.equal(s.status, 'running');
  assert.equal(s.completedInRound, 0);
  assert.equal(s.remainingMs, 5 * 60_000);
});


