(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const app = $('app');
  const timeEl = $('time');
  const labelEl = $('phase-label');
  const dotsEl = $('dots');
  const progressEl = $('progress-bar');
  const panel = $('settings-panel');

  const PHASE_TEXT = { focus: '专注', shortBreak: '短休', longBreak: '长休' };
  const NUMBER_FIELDS = ['focusMin', 'shortBreakMin', 'longBreakMin', 'longBreakEvery'];

  let current = null;

  function formatTime(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(totalSec / 60);
    const seconds = totalSec % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function renderDots(timer, settings) {
    const rawCount = Number(settings.longBreakEvery ?? timer.longBreakEvery);
    const count = Math.min(10, Math.max(1, Number.isFinite(rawCount) ? Math.trunc(rawCount) : 4));
    const rawDone = Number(timer.completedInRound);
    const done = Math.min(count, Math.max(0, Number.isFinite(rawDone) ? Math.trunc(rawDone) : 0));

    dotsEl.classList.toggle('dots--dense', count > 6);
    if (dotsEl.children.length !== count) {
      dotsEl.replaceChildren();
      for (let i = 0; i < count; i += 1) {
        const dot = document.createElement('span');
        dot.className = 'dot';
        dotsEl.appendChild(dot);
      }
    }
    Array.from(dotsEl.children).forEach((dot, i) => {
      dot.classList.toggle('is-done', i < done);
    });
  }

  function applyState(payload) {
    if (!payload || !payload.timer) return;
    current = payload;
    const { timer } = payload;
    const settings = payload.settings || {};

    app.dataset.phase = timer.phase;
    app.dataset.status = timer.status;
    timeEl.textContent = formatTime(timer.remainingMs);
    labelEl.textContent = PHASE_TEXT[timer.phase] + (timer.status === 'paused' ? ' · 已暂停' : '');
    renderDots(timer, settings);

    const total = Math.max(1, Number(timer.totalMs) || 1);
    const elapsed = Math.min(1, Math.max(0, 1 - timer.remainingMs / total));
    progressEl.style.width = `${(elapsed * 100).toFixed(2)}%`;

    if (!panel.hidden && !panel.contains(document.activeElement)) {
      syncSettingsInputs(settings);
    }
  }

  function syncSettingsInputs(settings) {
    NUMBER_FIELDS.forEach((field) => {
      if (typeof settings[field] === 'number') $(field).value = String(settings[field]);
    });
    if (typeof settings.autoStart === 'boolean') $('autoStart').checked = settings.autoStart;
    if (typeof settings.sound === 'boolean') $('sound').checked = settings.sound;
  }

  function readSettings() {
    const next = {};
    NUMBER_FIELDS.forEach((field) => {
      next[field] = Number($(field).value);
    });
    next.autoStart = $('autoStart').checked;
    next.sound = $('sound').checked;
    return next;
  }

  function setPanelOpen(open) {
    panel.hidden = !open;
    app.classList.toggle('settings-open', open);
    if (open && current) syncSettingsInputs(current.settings || {});
    if (window.pomodoro && typeof window.pomodoro.setPanelOpen === 'function') {
      window.pomodoro.setPanelOpen(open);
    }
    if (open) $('focusMin').focus();
  }

  function call(name) {
    const api = window.pomodoro;
    if (api && typeof api[name] === 'function') api[name]();
  }

  function playChime() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      [880, 1100, 1320].forEach((freq, index) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const at = ctx.currentTime + index * 0.11;
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.15, at + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
        osc.connect(gain).connect(ctx.destination);
        osc.start(at);
        osc.stop(at + 0.1);
      });
      setTimeout(() => ctx.close().catch(() => {}), 700);
    } catch {
      // 通知自带声音兜底
    }
  }

  $('btn-settings').addEventListener('click', () => setPanelOpen(panel.hidden));
  $('btn-hide').addEventListener('click', () => call('hideWindow'));
  timeEl.addEventListener('click', () => call('toggle'));

  panel.addEventListener('change', () => {
    if (window.pomodoro && typeof window.pomodoro.updateSettings === 'function') {
      window.pomodoro.updateSettings(readSettings());
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!panel.hidden) {
        setPanelOpen(false);
        event.preventDefault();
      }
      return;
    }
    const target = event.target;
    if (target instanceof HTMLElement && target.tagName === 'INPUT') return;

    if (event.code === 'Space') {
      event.preventDefault();
      call('toggle');
    } else if (event.key === 'r' || event.key === 'R') {
      call('reset');
    } else if (event.key === 's' || event.key === 'S') {
      call('skip');
    }
  });

  if (window.pomodoro) {
    if (typeof window.pomodoro.onState === 'function') window.pomodoro.onState(applyState);
    if (typeof window.pomodoro.onPhaseComplete === 'function') {
      window.pomodoro.onPhaseComplete(() => {
        if (!current || !current.settings || current.settings.sound !== false) playChime();
      });
    }
  }

  window.__pomodoro = {
    applyState,
    applySettings(settings) {
      if (!current) return;
      applyState({ ...current, settings: { ...current.settings, ...settings } });
    },
  };
})();
