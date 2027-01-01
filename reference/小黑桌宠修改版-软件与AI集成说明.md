# 小黑桌宠修改版 · 软件与 AI 集成说明

小黑桌宠是独立 Electron 软件（原目录 `E:\Xiao hei\xiaohei-pet`，1.0.51）。在「班级 AI 工具箱」里它是**桌面桌宠 / 悬浮球**：常驻桌面最上层，任何全屏应用（WPS 演示等）期间也露在桌面上；点它把工具箱窗口拉回前台；工具箱「息屏」时只留它，点它唤醒界面。

桌宠侧改动全部以**非侵入补丁**形式放在 `app.asar.unpacked/node_modules/xh_touch/`（`app.asar` 原封不动，不触发桌宠自身的代码校验），补丁源文件在本目录 `reference/xiaohei-touch-patch/`。

---

## 一、集成行为（本次新增）

| 场景 | 行为 |
| --- | --- |
| 工具箱运行中（本地桥可达） | 桌宠自动发现工具箱桥：依次探测 `127.0.0.1:5173`（`npm run dev`）与 `5199–5219`（Electron 内置服务），每 0.7s 轮询 `/__petwake/state` |
| 任何应用全屏（`wins` 快照 `fullscreen=true`） | 桌宠**保持可见、可互动**：运行时临时置 `World.showFull = true`（不写设置文件），`fs_pause` 不再隐藏/暂停；桥断开后还原用户原设置 |
| 全屏时点一下桌宠 | `POST /__petwake/raise` → 工具箱 `win-macro.ps1 -Mode raise` 按标题「班级 AI 工具箱」拉回前台（Electron 版先 `show()` 隐藏/最小化窗口再拉前台） |
| 工具箱「息屏 · 小黑唤醒」`armed` | 桌宠保持可见；点一下桌宠 → `POST /__petwake/wake`，工具箱退出息屏（优先于 raise） |
| 拖动桌宠 / 打开右键菜单 / 触屏菜单 / 长按 | 不触发 raise / wake（位移 ≤8px 且 ≤650ms 才算点击） |
| 工具箱未运行 / 桥断开 | 恢复桌宠原有全屏隐藏行为（`fs_pause` 照常隐藏并暂停） |

## 二、补丁文件

```
reference/xiaohei-touch-patch/
├─ apply-patch.mjs            # 把补丁应用到任意一份 xiaohei-pet 便携版目录
├─ koffi-loader/index.js      # @koromix/koffi-win32-x64 的入口：先 require xh_touch/install.js 再导出 koffi
└─ xh_touch/                  # 放进 resources/app.asar.unpacked/node_modules/xh_touch/
   ├─ install.js              # 主进程侧：绑定桌宠窗口，dom-ready 时注入渲染端脚本（已加入 petwake.js）
   ├─ petwake.js              # 【新增】工具箱联动：端口发现 / 轮询 state / 点击判定 / wake / raise / 全屏保活
   ├─ fs_pause.js             # 【修改】全屏隐藏与暂停：尊重 World.showFull 与 __xhPetwakeKeepVisible，桥断开自动恢复
   ├─ touch_catch.js / touch_relay.js / sling_touch.js / hx_touch_menu.js / dblclick_menu.js / quiet_*.js
   └─ TouchCatcher.cs / TouchCatcher.exe   # 原有触屏/鼠标中继助手，未改动
```

### 应用方式

- **直接用集成版便携包**：`xiaohei-pet-集成版便携包-20270101.zip`（解压到任意目录，运行 `xiaohei-pet.exe`）。
- **给已有便携版打补丁**：
  ```powershell
  node reference/xiaohei-touch-patch/apply-patch.mjs "E:\Xiao hei\xiaohei-pet"
  ```
  脚本只覆盖 `resources/app.asar.unpacked/node_modules/xh_touch/` 和 `@koromix/koffi-win32-x64/index.js`，完成后重启桌宠生效。

## 三、工具箱侧配合

- `server/bridges.mjs` → `makePetWakeHandler({ onRaise })`：`/__petwake/raise` 先调 `onRaise`（Electron 主进程把被 × 隐藏/最小化的窗口 `show()` 出来），再由 `win-macro.ps1 -Mode raise` 拉前台；`win-macro` 失败时回退 `onRaise` 结果。
- `electron/main.mjs`：启动时自动拉起桌宠（`startPet()`），退出时结束（`stopPet()`）。查找顺序：
  1. 环境变量 `AITAB_PET_EXE`
  2. `<resources>/pet/xiaohei-pet.exe`
  3. `<exe 同目录>/pet/xiaohei-pet.exe`
  4. `<项目目录>/pet/xiaohei-pet.exe`（开发态）
  5. `<exe 同目录>/xiaohei-pet/xiaohei-pet.exe`
  设置 `AITAB_PET=0` 可关闭自动启动；把集成版便携包解压成安装目录下的 `pet/` 即可随工具箱一起启动。
- 端口发现无需配置：开发端口 `5173`，Electron 端口 `5199–5219` 自动探测并缓存。

## 四、实测记录（2027-01-01）

- 桌宠启动日志：`[petwake] loaded` → `[petwake] bridge found at http://127.0.0.1:5173`；关闭 dev server 后自动切到正在运行的 `班级AI工具箱.exe`（`127.0.0.1:5199`）。
- 息屏：`POST /__petwake/arm` 后点击桌宠 → 桥状态 `wakeTs` 更新、日志 `click -> wake`。
- 全屏：`--start-fullscreen` 的 Edge 全屏窗口前台时，桌宠 `World.showFull=true`、`EnvPolicy` `hidden/renderOff/inputBlocked` 均为 false、窗口 `WS_VISIBLE`；点击桌宠 → `click -> raise`，`lastRaise = { ok:true, hwnd, title:"班级 AI 工具箱 - … Edge", proc:"msedge" }`，目标窗口被拉到前台。
- 拖动桌宠（按住移动 80px 后松开）不触发 raise（`raisedAt` 不变）。
- 强制 `World.showFull` 只改运行时，`%APPDATA%\xiaohei-pet\state.json` 的 `showInFullscreen` 仍为原值；桥断开后还原。

## 五、注意

- 桌宠设置里「全屏时也显示」「全屏时也能互动」保持默认即可：桥在时由补丁临时打开全屏显示，桥不在时按桌宠自己的设置走。
- 独占全屏游戏（DirectX 独占）Windows 本身不允许覆盖，桌宠仍不可见；无边框全屏 / WPS 演示 / 浏览器全屏均正常。
- 桌宠自带的自动更新（electron-updater）若替换了 `resources/app.asar` 或重装便携版，可能覆盖 `xh_touch` 补丁；升级后重新运行一次 `apply-patch.mjs` 即可。
- 全屏时声音仍按桌宠自己的「全屏时也出声」设置，不受本补丁影响。
