# 番茄钟 Mini

Windows 上的极简置顶番茄钟：25 分钟专注 / 5 分钟短休 / 每 4 个番茄 15 分钟长休，自动循环，到点通知，托盘常驻并显示剩余分钟。

![专注中](docs/screenshots/focus-running.png)

## 功能

- 320×180 无边框半透明小窗，始终置顶，拖到屏幕角落即可
- 空格开始/暂停，R 重置，S 跳过，Esc 关闭设置
- 全局快捷键 `Ctrl+Alt+P` 在任何窗口下开始/暂停
- 阶段结束：Windows 通知 + 提示音 + 窗口边框闪动，不抢焦点
- 托盘图标实时显示剩余分钟，左键唤回窗口，右键菜单控制
- 关闭窗口 = 隐藏到托盘；只有菜单里的「退出」才真正退出
- 计时以系统时间为准，睡眠/唤醒不漂移；退出重开会接着走
- 设置持久化：时长、长休间隔、自动开始、提示音、窗口位置

## 开发

需要 Node.js 22.12+（推荐 24，CI 使用 24）。

```bash
npm install        # 安装 electron / electron-builder / playwright
npm test           # 计时状态机、设置、通知文案的单测（node:test）
npm run screens    # 用无头 Chromium 渲染界面并截图到 docs/screenshots/
npm start          # 启动 Electron 应用（需要图形界面）
```

首次运行 `npm run screens` 前如需浏览器：

```bash
npx playwright install chromium
```

## Windows 打包

### 方式一：GitHub Actions（Windows 上不需要装 Node）

仓库自带 `.github/workflows/build-windows.yml`：

1. 打开仓库的 **Actions → Build Windows → Run workflow**
2. 约 2–3 分钟后，在该次运行页面底部下载 `pomodoro-mini-windows` 压缩包
3. 解压得到 `番茄钟 Mini Setup 0.1.0.exe`（安装版）和 portable exe

推 `v*` 标签会自动打包，并把两个 exe 挂到对应的 GitHub Release 上：

```bash
git tag v0.1.0
git push origin v0.1.0
```

### 方式二：在 Windows 本地打包

在 **Windows** 机器上执行：

```bash
npm install
npm run dist:win
```

产物在 `dist/`：

- `番茄钟 Mini Setup 0.1.0.exe`：NSIS 安装包，按当前用户安装，不需要管理员权限，创建桌面与开始菜单快捷方式。**要收到 Windows 通知，请用安装版**（通知依赖安装身份 `appId`）。
- `番茄钟 Mini 0.1.0.exe`：portable 单文件版，方便拷走直接用，但通知可能不显示。

Linux 上无法直接产出 Windows 安装包（需要 wine 与 Windows 签名工具链），因此本仓库不提供 Linux 出包脚本。

## 验收清单（Windows）

1. 启动出现 320×180 小窗，显示 25:00，浮在其他窗口上方。
2. 空格开始，数字每秒递减；窗口能拖到屏幕角落并留在原地。
3. 设置里把专注改成 1 分钟，到点弹 Windows 通知、响一声、自动进入 5:00 休息。
4. 连续完成 4 个专注后进入 15:00 长休，4 个番茄点全亮，之后重新计数。
5. 点 × 窗口消失、托盘还在且图标数字在走；左键托盘窗口回来。
6. 退出重启后，改过的时长、窗口位置仍在。
7. 专注进行中退出应用再启动，剩余时间接着走；若关闭期间已到点，则停在下一阶段就绪态且番茄数没有虚增。
8. 合盖睡眠 10 分钟再唤醒，显示剩余时间正确，不会多跑或少跑。
9. 全局快捷键 `Ctrl+Alt+P` 在任意窗口下可暂停/继续。

## 目录

```
src/main/timer.js      # 纯计时状态机（无 Electron 依赖，单测覆盖）
src/main/settings.js   # settings.json 读写、校验、会话/窗口位置持久化
src/main/notify.js     # 通知文案（纯函数）
src/main/tray-text.js  # 托盘 tooltip 文案（纯函数）
src/main/tray.js       # 托盘图标与菜单
src/main/main.js       # 窗口、IPC、通知、快捷键、生命周期
src/preload/preload.js # contextBridge 白名单 API
src/renderer/          # 界面（原生 HTML/CSS/JS）
test/                  # node:test 单测 + Playwright 截图
docs/                  # 设计文档、实施计划、截图
```

## 设计文档

- 设计：`docs/superpowers/specs/2026-12-08-pomodoro-design.md`
- 实施计划：`docs/superpowers/plans/2026-12-08-pomodoro-mini.md`
