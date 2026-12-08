'use strict';

const PHASES = Object.freeze({
  FOCUS: 'focus',
  SHORT_BREAK: 'shortBreak',
  LONG_BREAK: 'longBreak',
});

const MINUTE = 60_000;

function defaultSettings() {
  return {
    focusMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    longBreakEvery: 4,
    autoStart: true,
  };
}

function createTimer({
  settings = defaultSettings(),
  now = Date.now,
  onPhaseComplete = () => {},
  savedState = null,
} = {}) {
  let config = { ...defaultSettings(), ...settings };
  let phase = PHASES.FOCUS;
  let status = 'ready';
  let endsAt = null;
  let remainingMs = config.focusMin * MINUTE;
  let totalMs = remainingMs;
  let completedInRound = 0;

  function remainingAt(nowMs) {
    if (status !== 'running') return remainingMs;
    return Math.max(0, endsAt - nowMs);
  }

  function start() {
    if (status === 'running') return;
    status = 'running';
    endsAt = now() + remainingMs;
  }

  function pause() {
    if (status !== 'running') return;
    remainingMs = Math.max(0, endsAt - now());
    endsAt = null;
    status = 'paused';
  }

  function durationFor(p) {
    if (p === PHASES.SHORT_BREAK) return config.shortBreakMin * MINUTE;
    if (p === PHASES.LONG_BREAK) return config.longBreakMin * MINUTE;
    return config.focusMin * MINUTE;
  }

  function advance({ completed, notify }) {
    const from = phase;
    let to;
    if (from === PHASES.FOCUS) {
      if (completed) completedInRound += 1;
      to = completed && completedInRound >= config.longBreakEvery
        ? PHASES.LONG_BREAK
        : PHASES.SHORT_BREAK;
    } else {
      if (from === PHASES.LONG_BREAK) completedInRound = 0;
      to = PHASES.FOCUS;
    }

    phase = to;
    totalMs = durationFor(to);
    remainingMs = totalMs;
    endsAt = null;
    status = 'ready';

    if (notify && completed) {
      onPhaseComplete({ from, to, completed, completedInRound });
    }
    if (config.autoStart) start();
  }

  function tick() {
    if (status !== 'running') return;
    if (now() < endsAt) return;
    advance({ completed: true, notify: true });
  }

  function toggle() {
    if (status === 'running') pause();
    else start();
  }

  function reset() {
    totalMs = durationFor(phase);
    remainingMs = totalMs;
    endsAt = null;
    status = 'ready';
  }

  function skip() {
    advance({ completed: false, notify: false });
  }

  function applySettings(partial) {
    config = { ...config, ...partial };
    if (status === 'ready') {
      totalMs = durationFor(phase);
      remainingMs = totalMs;
    }
  }

  function serialize() {
    return {
      phase,
      status,
      endsAt: status === 'running' ? endsAt : null,
      remainingMs: remainingAt(now()),
      totalMs,
      completedInRound,
    };
  }

  function restore(saved) {
    if (!saved || !Object.values(PHASES).includes(saved.phase)) return;
    phase = saved.phase;
    completedInRound = Math.max(0, Math.floor(Number(saved.completedInRound) || 0));
    totalMs = Number(saved.totalMs) > 0 ? Number(saved.totalMs) : durationFor(phase);
    if (saved.status === 'paused') {
      remainingMs = Math.max(0, Number(saved.remainingMs) || 0);
      status = 'paused';
      return;
    }
    if (saved.status === 'running') {
      const savedEndsAt = Number(saved.endsAt);
      if (Number.isFinite(savedEndsAt) && savedEndsAt > now()) {
        endsAt = savedEndsAt;
        remainingMs = Math.max(0, endsAt - now());
        status = 'running';
        return;
      }
      remainingMs = 0;
      status = 'ready';
      advance({ completed: false, notify: false });
      return;
    }
    remainingMs = durationFor(phase);
    totalMs = remainingMs;
    status = 'ready';
  }

  function getState() {
    return {
      phase,
      status,
      remainingMs: remainingAt(now()),
      totalMs,
      completedInRound,
      longBreakEvery: config.longBreakEvery,
      autoStart: config.autoStart,
    };
  }

  if (savedState) restore(savedState);

  return {
    start,
    pause,
    toggle,
    reset,
    skip,
    tick,
    applySettings,
    getState,
    serialize,
  };
}

module.exports = { PHASES, defaultSettings, createTimer };
