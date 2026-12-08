const test = require('node:test');
const assert = require('node:assert/strict');
const { clampRect, panelBounds } = require('../src/main/window-position.js');

const WORK_AREA = { x: 0, y: 0, width: 1920, height: 1040 };

test('右下角默认位置打开设置面板时整体留在工作区内', () => {
  const rect = { x: 1920 - 320 - 24, y: 1040 - 180 - 24, width: 320, height: 180 };
  assert.deepEqual(panelBounds(rect, WORK_AREA, 330), {
    x: 1576,
    y: 710,
    width: 320,
    height: 330,
  });
});

test('面板上方空间足够时窗口不移动', () => {
  const rect = { x: 1576, y: 100, width: 320, height: 180 };
  assert.deepEqual(panelBounds(rect, WORK_AREA, 330), {
    x: 1576,
    y: 100,
    width: 320,
    height: 330,
  });
});

test('窗口位置在工作区外时被夹回', () => {
  const rect = { x: -500, y: 2000, width: 320, height: 180 };
  assert.deepEqual(clampRect(rect, WORK_AREA), {
    x: 0,
    y: 860,
    width: 320,
    height: 180,
  });
});

test('副屏坐标保持在该屏工作区，不被拉回主屏', () => {
  const secondary = { x: 1920, y: 0, width: 1280, height: 1024 };
  const rect = { x: 2000, y: 300, width: 320, height: 180 };
  assert.deepEqual(clampRect(rect, secondary), {
    x: 2000,
    y: 300,
    width: 320,
    height: 180,
  });
});
