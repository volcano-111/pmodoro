# 番茄钟 Mini 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付一个 Windows 上可安装的极简置顶番茄钟：25/5/15 自动循环、托盘常驻、到点通知，计时不因睡眠或重启漂移。

**Architecture:** Electron 三进程结构。`src/main/timer.js` 是不依赖 Electron 的纯状态机，以墙钟 `endsAt` 为唯一权威；主进程持有计时器、窗口、托盘、通知，渲染进程只负责显示，通过 preload 暴露的窄 API 与主进程通信。设置与会话状态存 `settings.json`，重启后恢复。

**Tech Stack:** Electron 45.6.1、原生 HTML/CSS/JS（无框架）、Node 24 内置 `node:test`、Playwright 1.65.2（仅开发期截图）、electron-builder 26.18.0。

**Spec:** `docs/superpowers/specs/2026-12-08-pomodoro-design.md`

## Global Constraints

- 验收平台 Windows 10/11 x64；开发环境 Linux 无图形显示，Electron 窗口与 Windows 打包不在本机验证。
- 零第三方**运行时**依赖；devDependencies 固定：`electron@45.6.1`、`electron-builder@26.18.0`、`playwright@1.65.2`。
- 产品身份：`appId: com.pomodoromini.app`，`productName: 番茄钟 Mini`，`name: pomodoro-mini`。
- 界面文案中文。
- 安全：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`，preload 只暴露白名单方法。
- 计时权威只在主进程；剩余时间 = `endsAt - Date.now()`，不累加 tick。
- 默认值：专注 25、短休 5、长休 15 分钟，长休间隔 4，自动开始开，提示音开。
- 设置范围：专注 1–120、短休 1–30、长休 1–60 分钟，长休间隔 1–10。
- 颜色：专注 `#E5484D`、短休 `#30A46C`、长休 `#3E63DD`；背景 `rgba(18,18,22,0.82)`；文字 `#EDEDEF`。
- 窗口 320×180，无边框、透明、圆角 16px、始终置顶、不进任务栏、不可缩放；设置面板展开为 320×330。
- 快捷键：Space 开始/暂停、R 重置、S 跳过、Esc 关闭设置、Ctrl+Alt+P 全局切换。
- 关闭窗口 = 隐藏到托盘；只有托盘/右键菜单的「退出」真正退出。
- 设置文件：`app.getPath('userData')/settings.json`（Windows 上即 `%APPDATA%/pomodoro-mini/settings.json`）。

## Review Focus

1. **系统睡眠/时钟跳变**：合盖 30 分钟再唤醒，只应补一次阶段完成，下一阶段从「唤醒时刻」重新计时，不能连发通知或让剩余时间变成负数。
2. **关闭期间过期**：运行中退出，几分钟后重开，不能把没完成的专注算进番茄数，也不能补发一串通知。
3. **损坏的设置文件**：`settings.json` 是空文件、缺字段、`NaN`、越界值时，应用必须用默认值正常启动，不能白屏或崩溃。
4. **长休间隔边界 1 和 10**：间隔 1 时每次专注后都进长休；间隔 10 时 10 个点要排得下，不能溢出 320px。
5. **窗口隐藏时的提醒**：托盘/隐藏窗口状态下，通知与托盘数字更新不能依赖渲染进程的动画帧；渲染进程被节流也不影响主进程计时。

---

### Task 1: 项目骨架 + 计时状态机

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `src/main/timer.js`
- Create: `test/timer.test.js`

**Interfaces:**
- Consumes: 无。
- Produces:
  - `PHASES = { FOCUS: 'focus', SHORT_BREAK: 'shortBreak', LONG_BREAK: 'longBreak' }`
  - `defaultSettings() -> { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, longBreakEvery: 4, autoStart: true }`
  - `createTimer({ settings, now = Date.now, onPhaseComplete = () => {}, savedState = null }) -> timer`
  - `timer.start() / pause() / toggle() / reset() / skip() / tick() / applySettings(partial) / getState() / serialize()`
  - `timer.getState() -> { phase, status, remainingMs, totalMs, completedInRound, longBreakEvery, autoStart }`，`status` 为 `'ready' | 'running' | 'paused'`
  - `timer.serialize() -> { phase, status, endsAt, remainingMs, totalMs, completedInRound }`
  - `onPhaseComplete({ from, to, completed, completedInRound })` 只在自然到点时调用；`skip()` 与恢复时不调用。

- [ ] **Step 1: 建骨架**

`package.json`：

```json
{
  "name": "pomodoro-mini",
  "version": "0.1.0",
  "productName": "番茄钟 Mini",
  "private": true,
  "main": "src/main/main.js",
  "scripts": {
    "start": "electron .",
    "test": "node --test test/*.test.js",
    "screens": "playwright test test/screens.spec.js",
    "dist:win": "electron-builder --win nsis portable"
  },
  "devDependencies": {
    "electron": "45.6.1",
    "electron-builder": "26.18.0",
    "playwright": "1.65.2"
  }
}
```

`.gitignore`：`node_modules/`、`dist/`、`test-results/`、`playwright-report/`、`*.log`。

在 `pomodoro-timer/` 目录执行 `git init`，然后 `npm install`（只装 devDependencies）。

- [ ] **Step 2: 写第一批失败测试（初始态 / 开始 / 暂停）**

`test/timer.test.js` 用 `node:test` + `assert`。用一个可手动推进的假时钟：

```js
function fakeClock(t0 = 1_700_000_000_000) {
  let t = t0;
  return { now: () => t, advance: (ms) => { t += ms; } };
}
```

测试与断言：

```js
test('初始为 25:00 专注就绪', () => {
  const timer = createTimer({ settings: defaultSettings(), now: clock.now });
  const s = timer.getState();
  assert.equal(s.phase, 'focus');
  assert.equal(s.status, 'ready');
  assert.equal(s.remainingMs, 25 * 60_000);
  assert.equal(s.completedInRound, 0);
});

test('开始后按墙钟递减', () => {
  timer.start();
  clock.advance(1_000);
  assert.equal(timer.getState().remainingMs, 25 * 60_000 - 1_000);
});

test('暂停后剩余时间不再变化', () => {
  timer.start();
  clock.advance(60_000);
  timer.pause();
  clock.advance(60_000);
  assert.equal(timer.getState().remainingMs, 24 * 60_000);
  assert.equal(timer.getState().status, 'paused');
});
```

- [ ] **Step 3: 运行测试确认失败**

Run: `node --test test/timer.test.js`
Expected: FAIL，`ERR_MODULE_NOT_FOUND` 或 `createTimer is not defined`。

- [ ] **Step 4: 实现最小状态机**

`src/main/timer.js` 用 CommonJS（主进程直接 `require`）。内部保存 `phase`、`status`、`endsAt`、`pausedRemainingMs`、`totalMs`、`completedInRound`、`settings`。关键点：

- `durationMs(phase)` 按当前设置换算分钟。
- `start()`：`status = 'running'`，`endsAt = now() + remainingMs`。
- `pause()`：剩余写入 `pausedRemainingMs`，`status = 'paused'`。
- `getState()` 在 running 时用 `Math.max(0, endsAt - now())` 计算。
- `reset()`：`status = 'ready'`，剩余恢复为本阶段满时长，计数不变。

- [ ] **Step 5: 运行测试确认通过**

Run: `node --test test/timer.test.js`
Expected: PASS（3 个测试）。

- [ ] **Step 6: 写第二批失败测试（阶段推进 / 番茄计数 / 长休 / 自动开始）**

```js
test('专注到点后进入短休并自动开始', () => {
  const events = [];
  const timer = createTimer({ settings: defaultSettings(), now: clock.now, onPhaseComplete: (e) => events.push(e) });
  timer.start();
  clock.advance(25 * 60_000);
  timer.tick();
  assert.deepEqual(events.map((e) => [e.from, e.to, e.completed]), [['focus', 'shortBreak', true]]);
  assert.equal(timer.getState().status, 'running');
  assert.equal(timer.getState().remainingMs, 5 * 60_000);
});

test('第 4 个专注后进入长休，长休结束后计数清零', () => {
  // 连续完成 4 次专注（每段到点后 tick），第 4 次 to === 'longBreak'
  // 长休到点 tick 后回到 focus 且 completedInRound === 0
});

test('长休间隔为 1 时每次专注后都进长休', () => {
  // settings.longBreakEvery = 1，第一个专注到点后 to === 'longBreak'
});

test('睡眠式时钟跳跃只补一次完成', () => {
  // 专注开始后 now 直接前进 30 分钟，tick 一次：onPhaseComplete 只调用 1 次；
  // 新阶段 endsAt 以「唤醒时刻」为起点（remainingMs === 5 分钟，而非负数或已过期）
});

test('autoStart=false 时到点停在下一阶段就绪', () => {
  // settings.autoStart = false，专注到点后 status === 'ready'
});
```

- [ ] **Step 7: 运行确认失败**

Run: `node --test test/timer.test.js`
Expected: FAIL，`tick` 未定义或断言不符。

- [ ] **Step 8: 实现阶段推进**

- `tick()`：只有 running 且 `now() >= endsAt` 时触发一次。`complete({ completed = true })`：
  - focus 完成：`completedInRound += 1`，下一阶段 = `completedInRound >= longBreakEvery ? longBreak : shortBreak`。
  - shortBreak 完成 → focus。
  - longBreak 完成 → focus，且 `completedInRound = 0`。
  - 若 `completed` 为真，调用 `onPhaseComplete({ from, to, completed, completedInRound })`。
  - 新阶段 `totalMs` 取新设置；`autoStart ? start() : status='ready'`。
  - 唤醒后过期只处理一次：新阶段以 `now()` 为起点，不追补。

- [ ] **Step 9: 运行测试确认通过**

Run: `node --test test/timer.test.js`
Expected: PASS。

- [ ] **Step 10: 写第三批失败测试（跳过 / 重置 / 改设置 / 恢复）**

- `skip()`：不增加 `completedInRound`，不触发 `onPhaseComplete`；从 focus 跳到短休/长休（按当前计数），从休息跳回 focus；是否自动开始遵循 `autoStart`。
- `reset()`：运行中重置后状态 `ready`、剩余为满时长、计数不变。
- `applySettings({ focusMin: 50 })`：`ready` 时立即变为 50 分钟；running 时本阶段仍按原 `totalMs` 走完，下一阶段用 50。
- 恢复：`createTimer({ savedState })` 三种情况——`paused` 保留剩余；`running` 且未到点继续倒计时；`running` 且已到点则进入下一阶段、不计数、不触发 `onPhaseComplete`。
- `serialize()` → `createTimer({ savedState })` 往返一致。

- [ ] **Step 11: 实现剩余行为并跑全量测试**

Run: `node --test test/timer.test.js`
Expected: 全部 PASS。

- [ ] **Step 12: 提交**

```bash
git add -A
git commit -m "feat: add pomodoro timer state machine"
```

---

### Task 2: 设置与会话持久化

**Files:**
- Create: `src/main/settings.js`
- Create: `test/settings.test.js`

**Interfaces:**
- Consumes: Task 1 的 `defaultSettings()`。
- Produces:
  - `normalizeSettings(raw) -> settings`：缺字段/非数字/越界时回退或夹取，永不抛异常。
  - `createSettingsStore({ filePath }) -> { get(), update(partial), saveSession(session), loadSession(), flush() }`
  - 磁盘格式：`{ version: 1, settings: {...}, windowBounds: {x,y,width,height} | null, session: {...} | null }`
  - `update(partial)` 合并进 `settings` 并立即落盘，返回新的完整 settings。

- [ ] **Step 1: 写失败测试**

用 `node:fs` + `fs.mkdtempSync(path.join(os.tmpdir(), 'pomo-'))` 建临时目录。测试：

```js
test('文件不存在时返回默认值', ...);                    // get() 深等于 defaults
test('update 合并并持久化，重新加载仍在', ...);           // focusMin 改为 50，重新 createSettingsStore 读出 50
test('损坏 JSON 回退默认值且不抛异常', ...);              // 写入 "{oops"，get() 为默认值
test('缺字段/NaN/越界被夹取', ...);                       // focusMin: NaN -> 25；focusMin: 999 -> 120；longBreakEvery: 0 -> 1
test('session 存取往返，非法 session 返回 null', ...);
```

- [ ] **Step 2: 运行确认失败**

Run: `node --test test/settings.test.js`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现**

- 读取：`JSON.parse` 包 try/catch，失败用默认值。
- 写：`mkdirSync(dirname, { recursive: true })` → 写 `filePath + '.tmp'` → `renameSync` 覆盖，避免半截文件。
- 夹取用 `Math.trunc` + `Math.min/max`；`longBreakEvery` 上限 10。
- `saveSession` 只接受对象或 `null`，其余存 `null`。

- [ ] **Step 4: 运行确认通过**

Run: `node --test test/settings.test.js`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "feat: add settings store with validation"
```

---

### Task 3: 渲染层界面 + 截图测试

**Files:**
- Create: `src/renderer/index.html`
- Create: `src/renderer/style.css`
- Create: `src/renderer/app.js`
- Create: `playwright.config.js`
- Create: `test/screens.spec.js`

**Interfaces:**
- Consumes: 状态载荷 `{ timer: { phase, status, remainingMs, totalMs, completedInRound, longBreakEvery, autoStart }, settings: {...} }`。
- Produces:
  - `window.__pomodoro = { applyState(payload), applySettings(settings), renderTrayIcon({ minutes, phase }) -> dataURL }`（供测试调用；`renderTrayIcon` 在 Task 5 使用）。
  - 若存在 `window.pomodoro`，`app.js` 在加载时订阅 `onState`；按钮调用其 `toggle/reset/skip/hideWindow/updateSettings`。
  - DOM 契约：`#time`、`#phase-label`、`#dots`、`#progress-bar`、`#settings-panel`、`#btn-settings`、`#btn-hide`，均带同名 `data-testid`。

- [ ] **Step 1: 写页面骨架与样式**

`index.html` 结构：

```html
<div id="app">
  <header>
    <span id="phase-label" data-testid="phase-label">专注</span>
    <div class="actions">
      <button id="btn-settings" data-testid="btn-settings" aria-label="设置">⚙</button>
      <button id="btn-hide" data-testid="btn-hide" aria-label="隐藏到托盘">×</button>
    </div>
  </header>
  <main>
    <div id="time" data-testid="time">25:00</div>
    <div id="dots" data-testid="dots"></div>
    <div class="progress"><div id="progress-bar" data-testid="progress-bar"></div></div>
  </main>
  <section id="settings-panel" data-testid="settings-panel" hidden>…数字输入与开关…</section>
</div>
```

样式要点：`body` 透明、无滚动条、`user-select: none`；`#app` 圆角 16px、背景 `rgba(18,18,22,0.82)`、`-webkit-app-region: drag`；按钮/输入 `-webkit-app-region: no-drag`；`#time` 64px 等宽、`font-variant-numeric: tabular-nums`；`#dots` 用 flex 居中，`gap: 6px`，单点 8px，`dots--dense` 时 6px；进度条 2px 高。阶段色通过 `data-phase` 属性驱动 CSS 变量。

- [ ] **Step 2: 实现 `applyState` 与交互**

- `applyState`：写 `#time`（`mm:ss`，剩余向上取整到秒；≥60 分钟显示 `120:00` 形式）、`#phase-label`（专注/短休/长休、暂停时加「· 已暂停」）、`#app.dataset.phase`、`#app.dataset.status`，渲染 `longBreakEvery` 个点，`completedInRound` 个点亮；宽度进度 = `1 - remaining/total`。
- 设置面板：打开时 `#app.classList.add('settings-open')`，面板高 150px；输入 `focusMin/shortBreakMin/longBreakMin/longBreakEvery` 与两个 checkbox；`change` 时调 `window.pomodoro.updateSettings(...)`，`Esc` 关闭；`S` 跳过、`R` 重置、`Space` 切换（输入框聚焦时不拦截）。
- 提示音：`onPhaseComplete` 时若 `settings.sound` 为真，用 `AudioContext` 现场合成三音（例如 880/1100/1320 Hz，各 90ms，`gain` 0.15，指数衰减）；`AudioContext` 失败或处于 `suspended` 时静默跳过（Windows 通知自带声音兜底）。不在截图测试中校验声音。
- 无 `window.pomodoro` 时（截图测试）按钮操作变成空函数，页面不得报错。

- [ ] **Step 3: 写截图测试**

`playwright.config.js`：`use: { browserName: 'chromium', viewport: { width: 320, height: 330 }, deviceScaleFactor: 2 }`，`testDir: './test'`。

`test/screens.spec.js` 用 `addInitScript` 注入假 `window.pomodoro`（全部方法为 `async () => {}`），`page.goto('file://' + path.resolve('src/renderer/index.html'))`，然后依次 `page.evaluate` 调 `__pomodoro.applyState(...)` 并截图到 `docs/screenshots/`：

1. `focus-running.png`：专注 24:13，2/4 点；
2. `focus-paused.png`：已暂停 12:05；
3. `short-break.png`：短休 04:30，绿色；
4. `long-break.png`：长休 14:59，蓝色；
5. `settings.png`：打开设置面板；
6. `dots-10.png`：`longBreakEvery: 10`，确认不溢出。

每个状态断言：`#time` 文本、`document.documentElement.scrollWidth <= 320`、`#dots` 子元素数量。

- [ ] **Step 4: 运行截图测试**

Run: `npx playwright test test/screens.spec.js`
Expected: 6 passed，`docs/screenshots/` 生成 6 张 PNG。

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "feat: add timer window UI and screenshot tests"
```

---

### Task 4: 主进程、窗口与 IPC

**Files:**
- Create: `src/main/main.js`
- Create: `src/preload/preload.js`
- Create: `src/main/notify.js`
- Create: `test/notify.test.js`

**Interfaces:**
- Consumes: Task 1 `createTimer`、Task 2 `createSettingsStore`、Task 3 页面与 `window.pomodoro` 契约。
- Produces（preload 暴露 `window.pomodoro`）：
  - `onState(cb)`、`onPhaseComplete(cb)`
  - `getSettings()`、`updateSettings(partial)`
  - `toggle()`、`reset()`、`skip()`
  - `hideWindow()`、`quit()`
  - `sendTrayIcon(dataUrl)`（Task 5 用）
  - 主进程事件名：`state`（载荷见 Task 3）、`phase-complete`（Task 1 的回调对象）。
  - `describePhaseComplete(info, settings) -> { title, body }`（纯函数，通知文案单测覆盖）。

- [ ] **Step 1: 写 preload**

```js
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pomodoro', {
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
  onPhaseComplete: (cb) => ipcRenderer.on('phase-complete', (_e, info) => cb(info)),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  toggle: () => ipcRenderer.invoke('timer:toggle'),
  reset: () => ipcRenderer.invoke('timer:reset'),
  skip: () => ipcRenderer.invoke('timer:skip'),
  hideWindow: () => ipcRenderer.send('window:hide'),
  sendTrayIcon: (dataUrl) => ipcRenderer.send('tray:icon', dataUrl),
  quit: () => ipcRenderer.send('app:quit'),
});
```

- [ ] **Step 2: 写提醒文案并先失败**

`describePhaseComplete({ from, to, completed }, settings)` 返回：

- `from === 'focus'` → `{ title: '专注结束', body: to === 'longBreak' ? '长休 15 分钟，离开屏幕走一走' : '休息 5 分钟，起来走两步' }`（时长取 `settings.shortBreakMin/longBreakMin`，文案里的数字跟设置走）。
- `from` 为休息 → `{ title: '休息结束', body: '开始下一个 ${settings.focusMin} 分钟专注' }`。
- `completed === false` → 返回 `null`（跳过不提醒）。

`test/notify.test.js` 覆盖三种分支与自定义时长，先跑 `node --test test/notify.test.js` 确认失败，再实现到通过。

- [ ] **Step 3: 写 main 的窗口与生命周期**

- `app.requestSingleInstanceLock()`，失败直接退出；`second-instance` 时显示窗口。
- `app.setAppUserModelId('com.pomodoromini.app')`。
- 窗口：`width: 320, height: 180, frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false, webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true }`，`setAlwaysOnTop(true, 'floating')`；就绪后 `show()`。
- 位置：读 `windowBounds`，夹到主屏 `workArea` 内；没有则右下角距边 24px。
- `close` 拦截：未 `isQuitting` 时 `preventDefault()` + `hide()`；`move/resize` 防抖 500ms 存 bounds。
- 加载 `src/renderer/index.html`；`Esc` 由渲染层处理，不放主进程。

- [ ] **Step 4: 接线计时、设置与 IPC**

- 启动时 `createSettingsStore` + `createTimer({ settings, savedState: store.loadSession() })`。
- `setInterval(tick, 200)`：`timer.tick()`；把 `{ timer: timer.getState(), settings: store.get() }` 发 `state`；会话有变化时（阶段/状态切换、每分钟）`store.saveSession(timer.serialize())`。
- `onPhaseComplete`：`new Notification({ title, body, silent: false }).show()`，文案来自 `describePhaseComplete(info, settings)`（为 `null` 则不弹）；同时 `webContents.send('phase-complete', info)`；更新会话。通知在主进程直接发出，**不等待渲染进程**。
- `window-all-closed` 不退出应用（托盘常驻）。
- IPC：`settings:get` 返回 settings；`settings:update` 校验后 `store.update`、`timer.applySettings`、立即推一次 `state`；`timer:toggle/reset/skip` 调对应方法后立即推 `state`；`window:hide` → `win.hide()`；`app:quit` → 置 `isQuitting = true` 后 `app.quit()`。
- 全局快捷键：`globalShortcut.register('Control+Alt+P', () => toggleTimer())`，失败静默；`will-quit` 时 `unregisterAll()`。
- 退出前 `store.saveSession(timer.serialize())`。

- [ ] **Step 5: 语法检查**

Run: `node --check src/main/main.js && node --check src/preload/preload.js && node --check src/renderer/app.js`
Expected: 无输出、退出码 0。

- [ ] **Step 6: 提交**

```bash
git add -A
git commit -m "feat: wire main process, window, IPC and notifications"
```

---

### Task 5: 托盘与动态图标

**Files:**
- Create: `src/main/tray.js`
- Modify: `src/renderer/app.js`（`renderTrayIcon` 真正实现）
- Modify: `src/main/main.js`（装配托盘）
- Modify: `test/screens.spec.js`（图标尺寸断言）

**Interfaces:**
- Consumes: `window.pomodoro.sendTrayIcon(dataUrl)`、Task 4 的 `state` 事件。
- Produces: `createTray({ tooltip, onToggle, onSkip, onReset, onSettings, onShow, onQuit }) -> { setTooltip(text), setIcon(dataUrl), popup(), destroy() }`。

- [ ] **Step 1: 渲染层生成 32×32 PNG**

`renderTrayIcon({ minutes, phase })`：离屏 `<canvas>` 32×32，深色底圆环 + 阶段色弧线 + 中央 `minutes`（≤99，两位更佳）白色粗体；返回 `canvas.toDataURL('image/png')`。`applyState` 中仅当「显示分钟数或阶段/状态变化」时调用并 `sendTrayIcon`，避免每 200ms 重绘。

- [ ] **Step 2: 写托盘模块**

- `new Tray(nativeImage.createFromDataURL(fallbackIcon))`；fallback 用 `nativeImage.createEmpty()` 不行，改为预置 16×16 深色方块 dataURL 常量。
- `tooltip`：`专注中 · 24:13` / `已暂停 · 12:05` / `休息中 · 04:30` / `就绪 · 25:00`。
- 菜单：开始/暂停、跳过、重置、设置（显示窗口并打开面板）、退出。
- 左键 `click` → `onShow()`；`right-click` → `popup()`。
- `setIcon(dataUrl)` 用 `nativeImage.createFromDataURL` 后 `tray.setImage`，失败时保留旧图标。

- [ ] **Step 3: main 装配**

`ipcMain.on('tray:icon', (_e, dataUrl) => tray.setIcon(dataUrl))`；每次 `state` 推送时 `tray.setTooltip(...)`；菜单项回调复用 IPC 同一批函数；`app:quit` 同时 `tray.destroy()`。

- [ ] **Step 4: 截图/图标测试**

在 `screens.spec.js` 增加：`const url = await page.evaluate(() => __pomodoro.renderTrayIcon({ minutes: 24, phase: 'focus' }))`，断言 `url.startsWith('data:image/png')`，并在页面内用 `Image` 解码后断言 `naturalWidth === 32 && naturalHeight === 32`。

Run: `npx playwright test test/screens.spec.js`
Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "feat: add tray with live countdown icon"
```

---

### Task 6: 打包配置与使用说明

**Files:**
- Create: `electron-builder.yml`
- Create: `README.md`
- Modify: `package.json`（仅当需要补 `author`/`description`）

**Interfaces:**
- Consumes: 前面所有任务。
- Produces: Windows 上可执行的 `npm run dist:win`，产出 `dist/番茄钟 Mini Setup 0.1.0.exe` 与 portable exe。

- [ ] **Step 1: 写 electron-builder 配置**

```yaml
appId: com.pomodoromini.app
productName: 番茄钟 Mini
directories:
  output: dist
files:
  - src/**/*
  - package.json
win:
  target:
    - nsis
    - portable
nsis:
  oneClick: false
  perMachine: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: true
  createStartMenuShortcut: true
```

- [ ] **Step 2: 写 README**

包含：项目一句话、`npm install` / `npm start` / `npm test` / `npm run screens` / `npm run dist:win` 用法；说明 Windows 通知需要安装版；附「验收清单」九条（从 spec 抄录）；说明 Linux 上不能打包 Windows 产物。

- [ ] **Step 3: 全量验证**

Run: `npm test && npx playwright test test/screens.spec.js`
Expected: 单测全 PASS，截图 6 张全部 PASS。

- [ ] **Step 4: 人工看图**

用 read 工具查看 `docs/screenshots/*.png`，确认：数字不溢出、10 个点排得下、设置面板在 320×330 内完整、阶段配色正确。

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "chore: add Windows packaging and docs"
```
