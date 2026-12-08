'use strict';

const { Tray, Menu, nativeImage } = require('electron');

const FALLBACK_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR4nGMQEhL7TwlmGDVg1IBRA4aLAQCLtjkQJgZ/jgAAAABJRU5ErkJggg==';

function createTray({ tooltip, onToggle, onSkip, onReset, onSettings, onShow, onQuit }) {
  const tray = new Tray(nativeImage.createFromDataURL(FALLBACK_ICON));

  function buildMenu() {
    return Menu.buildFromTemplate([
      { label: '开始 / 暂停', click: () => onToggle && onToggle() },
      { label: '跳过', click: () => onSkip && onSkip() },
      { label: '重置', click: () => onReset && onReset() },
      { type: 'separator' },
      { label: '设置…', click: () => onSettings && onSettings() },
      { type: 'separator' },
      { label: '退出', click: () => onQuit && onQuit() },
    ]);
  }

  function popup() {
    tray.popUpContextMenu(buildMenu());
  }

  function setTooltip(text) {
    if (text) tray.setToolTip(text);
  }

  function setIcon(dataUrl) {
    try {
      const image = nativeImage.createFromDataURL(String(dataUrl));
      if (!image.isEmpty()) tray.setImage(image);
    } catch {
      // 保留旧图标
    }
  }

  tray.setToolTip(tooltip || '番茄钟 Mini');
  tray.on('click', () => onShow && onShow());
  tray.on('right-click', popup);

  return {
    setTooltip,
    setIcon,
    popup,
    destroy() {
      tray.destroy();
    },
  };
}

module.exports = { createTray };
