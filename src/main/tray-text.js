'use strict';

function formatTime(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function tooltipFor(state) {
  const timer = state && state.timer;
  if (!timer) return '番茄钟 Mini';

  const time = formatTime(timer.remainingMs);
  if (timer.status === 'paused') return `已暂停 · ${time}`;
  if (timer.status === 'ready') return `就绪 · ${time}`;
  if (timer.phase === 'focus') return `专注中 · ${time}`;
  return `休息中 · ${time}`;
}

module.exports = { tooltipFor, formatTime };
