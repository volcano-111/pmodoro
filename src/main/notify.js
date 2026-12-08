'use strict';

function describePhaseComplete(info, settings) {
  if (!info || info.completed === false) return null;

  if (info.from === 'focus') {
    if (info.to === 'longBreak') {
      return {
        title: '专注结束',
        body: `长休 ${settings.longBreakMin} 分钟，离开屏幕走一走`,
      };
    }
    return {
      title: '专注结束',
      body: `休息 ${settings.shortBreakMin} 分钟，起来走两步`,
    };
  }

  return {
    title: '休息结束',
    body: `开始下一个 ${settings.focusMin} 分钟专注`,
  };
}

module.exports = { describePhaseComplete };
