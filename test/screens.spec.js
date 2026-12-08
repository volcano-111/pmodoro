const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const PAGE = pathToFileURL(path.resolve(__dirname, '../src/renderer/index.html')).href;
const SHOTS = path.resolve(__dirname, '../docs/screenshots');

const BASE_SETTINGS = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  longBreakEvery: 4,
  autoStart: true,
  sound: true,
};

function payload({
  phase = 'focus',
  status = 'running',
  remainingMs = 24 * 60_000 + 13_000,
  totalMs = 25 * 60_000,
  completedInRound = 2,
  settings = {},
} = {}) {
  const merged = { ...BASE_SETTINGS, ...settings };
  return {
    timer: {
      phase,
      status,
      remainingMs,
      totalMs,
      completedInRound,
      longBreakEvery: merged.longBreakEvery,
      autoStart: merged.autoStart,
    },
    settings: merged,
  };
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOTS, name) });
}

test.beforeAll(() => {
  fs.mkdirSync(SHOTS, { recursive: true });
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 180 });
  await page.addInitScript(() => {
    window.__calls = [];
    window.__phaseCallbacks = [];
    window.pomodoro = {
      onState: () => {},
      onPhaseComplete: (cb) => window.__phaseCallbacks.push(cb),
      getSettings: async () => ({}),
      updateSettings: async () => ({}),
      toggle: async () => {},
      reset: async () => {},
      skip: async () => {},
      hideWindow: () => {},
      sendTrayIcon: () => {},
      setPanelOpen: () => {},
      showContextMenu: () => {},
      quit: () => {},
    };
  });
  await page.goto(PAGE);
  await page.addStyleTag({ content: 'html,body{background:#0b0b0f}' });
});

test('专注进行中', async ({ page }) => {
  await page.evaluate((p) => window.__pomodoro.applyState(p), payload());
  await expect(page.locator('#time')).toHaveText('24:13');
  await expect(page.locator('#phase-label')).toHaveText('专注');
  await expect(page.locator('#dots .dot')).toHaveCount(4);
  await expect(page.locator('#dots .dot.is-done')).toHaveCount(2);
  await expect(page.locator('#app')).toHaveAttribute('data-phase', 'focus');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 320);
  expect(overflow).toBe(false);
  await shot(page, 'focus-running.png');
});

test('暂停状态', async ({ page }) => {
  await page.evaluate(
    (p) => window.__pomodoro.applyState(p),
    payload({ status: 'paused', remainingMs: 12 * 60_000 + 5_000 }),
  );
  await expect(page.locator('#time')).toHaveText('12:05');
  await expect(page.locator('#phase-label')).toContainText('已暂停');
  await expect(page.locator('#app')).toHaveAttribute('data-status', 'paused');
  await shot(page, 'focus-paused.png');
});

test('短休绿色', async ({ page }) => {
  await page.evaluate(
    (p) => window.__pomodoro.applyState(p),
    payload({ phase: 'shortBreak', remainingMs: 4 * 60_000 + 30_000, totalMs: 5 * 60_000, completedInRound: 1 }),
  );
  await expect(page.locator('#time')).toHaveText('04:30');
  await expect(page.locator('#phase-label')).toHaveText('短休');
  const accent = await page.evaluate(
    () => getComputedStyle(document.getElementById('app')).getPropertyValue('--accent').trim(),
  );
  expect(accent.toLowerCase()).toBe('#30a46c');
  await shot(page, 'short-break.png');
});

test('长休蓝色', async ({ page }) => {
  await page.evaluate(
    (p) => window.__pomodoro.applyState(p),
    payload({ phase: 'longBreak', remainingMs: 14 * 60_000 + 59_000, totalMs: 15 * 60_000, completedInRound: 4 }),
  );
  await expect(page.locator('#time')).toHaveText('14:59');
  await expect(page.locator('#phase-label')).toHaveText('长休');
  const accent = await page.evaluate(
    () => getComputedStyle(document.getElementById('app')).getPropertyValue('--accent').trim(),
  );
  expect(accent.toLowerCase()).toBe('#3e63dd');
  await shot(page, 'long-break.png');
});

test('设置面板', async ({ page }) => {
  await page.evaluate((p) => window.__pomodoro.applyState(p), payload());
  await page.setViewportSize({ width: 320, height: 330 });
  await page.locator('#btn-settings').click();
  await expect(page.locator('#settings-panel')).toBeVisible();
  await expect(page.locator('#focusMin')).toHaveValue('25');
  await expect(page.locator('#longBreakEvery')).toHaveValue('4');
  await shot(page, 'settings.png');
});

test('10 个番茄点不溢出', async ({ page }) => {
  await page.evaluate(
    (p) => window.__pomodoro.applyState(p),
    payload({ completedInRound: 7, settings: { longBreakEvery: 10 } }),
  );
  await expect(page.locator('#dots .dot')).toHaveCount(10);
  await expect(page.locator('#dots .dot.is-done')).toHaveCount(7);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 320);
  expect(overflow).toBe(false);
  await shot(page, 'dots-10.png');
});

test('托盘图标为 32×32 PNG', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const url = window.__pomodoro.renderTrayIcon({ minutes: 24, phase: 'focus' });
    const image = new Image();
    const loaded = new Promise((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = reject;
    });
    image.src = url;
    await loaded;
    return { url, width: image.naturalWidth, height: image.naturalHeight };
  });
  expect(result.url.startsWith('data:image/png')).toBe(true);
  expect(result.width).toBe(32);
  expect(result.height).toBe(32);
});

test('阶段结束触发窗口边框闪烁', async ({ page }) => {
  await page.evaluate((p) => window.__pomodoro.applyState(p), payload());
  await expect(page.locator('#app')).not.toHaveClass(/flash/);
  await page.evaluate(() => {
    window.__phaseCallbacks.forEach((cb) => cb({ from: 'focus', to: 'shortBreak', completed: true }));
  });
  await expect(page.locator('#app')).toHaveClass(/flash/);
});
