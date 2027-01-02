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
| 放射右键菜单（2027-01-02 新增，晚已改版） | 原「找文件 / 动作 / 撸猫 / 变成人」文案改为「文件 / 快速识别屏幕 / 快捷计时 / 快捷抽号」（图标不变，去掉子菜单箭头、快捷键提示与禁用灰显）；点击 `POST /__petwake/action` `{action:'files'|'screen'|'timer'|'rollcall'}`，仅「文件」额外 `POST /__petwake/raise` 拉回主窗口。菜单文字使用主界面同款字体（桥 `/__fonts/*` 提供 HarmonyOS Sans SC + Archivo）；注入样式覆盖 `.mk.dim`（拖到屏幕边缘 / 悬停时其余项不再变灰变小） |
| 工具箱下发气泡指令（2027-01-02 深度融合） | `pet_control.js` 每 0.6s 轮询 `/__petwake/cmd?since=seq`：`say` → `Bubble.say(text, seconds, undefined, tone)`（工具箱「让它说句话」、随机点名播报、AI `pet_say` 工具），`ping` 仅回执；执行后 `POST /__petwake/ack` |
| 工具箱未运行 / 桥断开 | 恢复桌宠原有全屏隐藏行为（`fs_pause` 照常隐藏并暂停） |

## 二、补丁文件

```
reference/xiaohei-touch-patch/
├─ apply-patch.mjs            # 把补丁应用到任意一份 xiaohei-pet 便携版目录
├─ koffi-loader/index.js      # @koromix/koffi-win32-x64 的入口：先 require xh_touch/install.js 再导出 koffi
└─ xh_touch/                  # 放进 resources/app.asar.unpacked/node_modules/xh_touch/
   ├─ install.js              # 主进程侧：绑定桌宠窗口，dom-ready 时注入渲染端脚本（已加入 petwake.js、pet_control.js、toolbox_menu.js）
   ├─ petwake.js              # 【新增】工具箱联动：端口发现 / 轮询 state / 点击判定 / wake / raise / 全屏保活；暴露 __xhPetwakeSend 发送队列、__xhPetwakeGet 查询桥、__xhPetwakeBase 当前桥地址
   ├─ pet_control.js          # 【新增】指令执行端：轮询 /__petwake/cmd（附带小黑贴图框 bx/by/bw/bh 上报，取 Pet.x/y/headTop）并调用 Bubble.say / ping 回执 POST /__petwake/ack
   ├─ toolbox_menu.js         # 【新增】放射菜单改造：改写主菜单文案与字号、清除禁用/子菜单字段、注入主界面字体样式；三层拦截（Menu2.init.send / ipcRenderer.send / DOM 捕获）屏蔽原功能，四项转发 /__petwake/action（仅 files 额外 raise）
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

- `server/bridges.mjs` → `makePetWakeHandler({ onRaise, petHost })`：`/__petwake/raise` 先调 `onRaise`（Electron 主进程把被 × 隐藏/最小化的窗口 `show()` 出来），再由 `win-macro.ps1 -Mode raise` 拉前台；`win-macro` 失败时回退 `onRaise` 结果。`/__petwake/action` 记录 `action` 与自增 `actionSeq`（`files/screen/timer/rollcall`，旧 `ai/tools` 兼容），工具箱前端轮询 `/state` 发现新序号后执行动作；`/__petwake/cmd` GET 顺带接收小黑贴图框 `bx/by/bw/bh/pdpr`（`Pet.x/y/headTop` 换算）存 `state.petRect`，供主进程把计时浮层贴到小黑头顶；`/__petwake/pet` 调 `petHost` 启停 / 重启 / 开关；`/__petwake/cmd`（POST 入队 `say`/`ping`，GET `?since=` 取指令，TTL 10s）+ `/__petwake/ack` 回执；`/__petwake/*` 统一带 CORS 头并应答 `OPTIONS`。同文件另导出 `makeFontHandler` 提供 `/__fonts/*`（白名单伺服主界面字体）。
- `electron/petHost.mjs` + `electron/main.mjs`（2027-01-02 深度融合）：桌宠改由主进程 `petHost` 统一托管——启动时自动拉起、退出时 `taskkill /T /F` 结束进程树、设置页可启停 / 重启、「随工具箱启动」存 `userData/pet-state.json`；每次拉起前把 `resources/pet-patch/xh_touch`（打包自 `reference/xiaohei-touch-patch`）与 `pet/resources/app.asar.unpacked/node_modules/` 增量同步，**升级工具箱后自动更新补丁，不再需要手动 `apply-patch.mjs`**。查找顺序：
  1. 环境变量 `AITAB_PET_EXE` / `AITAB_PET_DIR`
  2. `<resources>/pet/xiaohei-pet.exe`
  3. `<exe 同目录>/pet/xiaohei-pet.exe`
  4. `<项目目录>/pet/xiaohei-pet.exe`（开发态）
  5. `<exe 同目录>/xiaohei-pet/xiaohei-pet.exe`
  设置 `AITAB_PET=0` 可临时关闭自动启动（不写盘）；把集成版便携包解压成安装目录下的 `pet/` 即可随工具箱一起启动。
- 工具箱前端：设置页「桌宠 · 小黑」卡片（状态 / 随工具箱启动 / 点名结果播报 / 让它说句话 / 重新召唤 / 休息）；随机点名与 AI `pet_say` 工具通过 `/__petwake/cmd` 驱动气泡。
- 工具箱前端浮层（2027-01-02 晚新增）：`src/overlays/` —— `RollCallOverlay.vue`（屏幕正中抽号卡片，不打开主窗口）、`TimerOverlay.vue`（280×136 小计时卡，按 `petRect` 贴在小黑头顶并跟随，与主窗口计时 `BroadcastChannel` 同步）、`ScreenOverlay.vue`（420×620 快速识别屏幕：主进程先截屏再弹窗，软件内模型/思考档位选择面板，会话存入 AI 历史记录）；主进程 `electron/main.mjs` 的 `OVERLAY_SPECS` / `createOverlayWindow` / `captureScreenJpeg` / IPC `aitab-overlay-*`、`aitab-capture-screen`、`aitab-open-main`，定位纯函数在 `electron/overlayLayout.mjs`。
- 端口发现无需配置：开发端口 `5173`，Electron 端口 `5199–5219` 自动探测并缓存。

## 四、实测记录（2027-01-01）

- 桌宠启动日志：`[petwake] loaded` → `[petwake] bridge found at http://127.0.0.1:5173`；关闭 dev server 后自动切到正在运行的 `班级AI工具箱.exe`（`127.0.0.1:5199`）。
- 息屏：`POST /__petwake/arm` 后点击桌宠 → 桥状态 `wakeTs` 更新、日志 `click -> wake`。
- 全屏：`--start-fullscreen` 的 Edge 全屏窗口前台时，桌宠 `World.showFull=true`、`EnvPolicy` `hidden/renderOff/inputBlocked` 均为 false、窗口 `WS_VISIBLE`；点击桌宠 → `click -> raise`，`lastRaise = { ok:true, hwnd, title:"班级 AI 工具箱 - … Edge", proc:"msedge" }`，目标窗口被拉到前台。
- 拖动桌宠（按住移动 80px 后松开）不触发 raise（`raisedAt` 不变）。
- 强制 `World.showFull` 只改运行时，`%APPDATA%\xiaohei-pet\state.json` 的 `showInFullscreen` 仍为原值；桥断开后还原。

## 四之二、2027-01-02 放射菜单实测

- 在 Node `vm` 中加载真实 `menu2/model.js` 的菜单数据与 `toolbox_menu.js` 模拟三种时序：① 注入晚于 `Menu2.init`（真实故障场景，原实现仍触发旧功能）→ `ipcRenderer.send` 拦截生效，只收到 `menu-close`，不再收到四项的 `menu2-pick`；② 注入早于赋值/init → `init.send` 拦截生效；③ 冻结 `ipcRenderer.send` → DOM 捕获兜底拦截并关闭菜单。三种情况四项均只转发 `{action:'files'|'ai'|'tools'|'rollcall'}`，`hide` 仍正常回传 `menu2-pick`。主菜单为 `更多 | 快捷抽号 | 工具箱 | AI | 嘿咻 | 文件 | 躲起来`，四项 `next/hint/keys` 已清除。
- `petwake.js` 发送队列在桥未发现时入队、发现后自动补发（`/__petwake/action` + `/__petwake/raise`）。
- 未启动真实桌宠窗口；实际菜单外观需在桌宠重启后人工确认（本机 `pet/` 已重新 `apply-patch`）。

## 四之三、2027-01-02 深度融合实测（新分支 `feature/pet-integration`）

- `test-pet-control.mjs`（Node vm 加载真实 `pet_control.js`，模拟桥 + `Bubble`）：`say` 调 `Bubble.say('抽到 36 号', 5)`、`ping` 回执、未知指令 `unknown-cmd`、空文本 `empty-text`，ack 均 `POST /__petwake/ack`；新指令 seq 递增继续送达。
- `test-pet-bridges.mjs`（真实 http 起 `makePetWakeHandler`）：`/pet` 的 status/start/stop/restart/enable/disable 调用 mock `petHost`、未知 op 400、无 `petHost` 返回 `desktop-only`；`/cmd` 的 `say` 截断（120 字 / 1–15 秒）、空文本 400、未知指令 400、`?since=` 增量、TTL；`/ack` 写回 `state.cmdAck`；旧 `/action`、`/arm`、`/wake`、`/raise`、404 均正常；CORS 与 `OPTIONS 204`。
- `test-pet-host.mjs`（假 spawn / taskkill + 临时目录）：补丁增量同步 `copied=3` 且二次 `copied=0 skipped=3`、koffi loader 同步、重复 start 不重复 spawn、exit 事件更新 `running/lastExitAt`、`setEnabled(false)` 调 `taskkill /pid /T /F` 并写 `pet-state.json`、新实例读取持久化、`restart()` await、`dispose()`、`AITAB_PET=0` 强制关闭、未找到桌宠返回 `not-found`。
- 真实 `pet/` 目录 `ensurePatch()`：`copied=0 skipped=16`（已是最新），`findPetExe()` 命中 `C:\ai project\aitab\pet\xiaohei-pet.exe`。
- 无头 Edge（5173）：设置 → 通用设置 → 「桌宠 · 小黑」卡片渲染（状态「需桌面版托管」、开关、按钮）；点「让它说句话」→ `/__petwake/cmd?since=0` 出现 `say` 指令；`POST /__petwake/action rollcall` → 屏幕正中悬浮框 + `cmdSeq=2` 气泡「抽到 余俊杰 40 号」；关闭「点名结果播报」后 `roll_call` 工具不再入队；`executeToolboxTool('pet_say')` → `cmdSeq=3`、`roll_call` → `cmdSeq=4`。
- 未启动真实 Electron / 桌宠窗口；实际气泡外观与托盘交互需在桌面版重启后人工确认。

### 2027-01-02 12:33 实机修复：菜单点了没反应
- 现象：已安装桌面版里右键菜单文案已是「文件 / AI / 工具箱 / 快捷抽号」，但点击后工具箱没反应；桥状态 `actionSeq` 一直为 0。
- 根因 1（桥被 dev server 抢走）：`petwake.js` 原本把 5173 与 5199–5219 一起 `Promise.any` 探测，本机残留的 vite dev server（5173）抢先应答，桌宠连到了 5173（日志 `bridge found at http://127.0.0.1:5173`），菜单动作与气泡指令全发到开发桥，桌面版 5199 收不到。修复：`discover()` 改为桌面版 5199–5219 优先、5173 仅兜底；已连 5173 时每 5 秒探测桌面桥并自动升级（`bridge upgraded to`）。
- 根因 2（后台节流）：主窗口隐藏 / 最小化后 Chromium 节流 600ms 轮询，动作延迟可达约 1 分钟。修复：`electron/main.mjs` 主窗口 `webPreferences.backgroundThrottling: false`。
- 验证：`test-petwake-discovery.mjs` 四种场景通过；停掉 5173 后运行中的桌宠自动 `bridge lost` → `bridge found at http://127.0.0.1:5199`，`ping` 回执 `cmdAck ok:true`；对 5199 发 `action rollcall` → 页面悬浮框 + `say 抽到 22 号` 指令 + 桌宠日志 `[pet-control] say ok` + `cmdAck ok:true`。

## 四之四、2027-01-02 晚 菜单五项改版 + 屏幕浮层实测

- 菜单补丁（Node vm，真实 `menu2/model.js`）：主菜单 `morph:快捷抽号 | hand:快捷计时 | act:快速识别屏幕 | find:文件`，四项 `dis/off/sub/next/hint/keys/dot` 全清；`#xh-menu2` Shadow DOM 注入 `<style id="aitab-menu-style">`（含 `@font-face 'Aitab Sans'` / `'Aitab Archivo'` 指向 `/__fonts/*` 与 `data-id` 字号规则）；点击只发 `files / screen / timer / rollcall`，仅 `files` 额外 `raise`；桥地址变化后样式重写。
- 桥/定位：`test-overlay-bridges.mjs` 通过（`screen/timer` 动作入白名单、旧 `ai/tools` 兼容、`petRect` 上报与非法忽略、`getPetRect`、`/__fonts` 白名单 / CORS / 哈希文件名 / `OPTIONS 204`、`overlayLayout` 的 `clampToArea / centerInArea / rightCenterInArea / abovePet / pickArea`）。
- 无头 Edge 4173：计时浮层 280×136 卡片正常，浮层点 5 分 → 主窗口 `倒计时 05:00`，主窗口广播 120s → 浮层 `01:59`，浮层暂停 → 主窗口 `已暂停 01:59`；识别浮层（本地模式）显示提示、模型按钮「High」、面板「模型与思考档位（当前 4 档）/ 在线搜索 / 思考档位 Off·Low·High·Max」，无主 agent / 闪电 / 语音图标，模拟截图后出现截图预览 + 用户气泡 + AI 回复，会话写入 `aitab-ai-conversations-v1`（2 条消息，附件 `屏幕截图.jpg`），追问后同会话 4 条，预截图路径不重复调用截屏；抽号浮层 640×420 居中显示「随机点名 张同学 22 号 第 3 次抽中 概率 27.3%」；主界面 mock `window.aitab`：`rollcall` → `showRollFlash` 且无窗口内卡片、`timer/screen` → `openOverlay`、`files` → 文件页且主窗口未关、`onNavigate('settings')` 切设置页。
- 未启动真实 Electron / 桌宠窗口：真实浮层外观、桌面截屏内容、桌宠菜单字体与「拖到边缘偶发变灰（`.mk.dim`）」需在桌面版重启后人工确认。
- 需求 5（拖到边缘菜单变灰）已修复并验证：`toolbox_menu.js` 注入样式追加 `.mroot .mk.dim{opacity:1 !important;filter:drop-shadow(0 3px 4px rgba(40,60,40,.22)) !important;transform:none !important}`；无头 Edge 加载真实 `menu2.css` 实测 `dim` 项 `opacity=1`、`filter=基础 drop-shadow`（无 `grayscale`）、`transform=none`，`cur` 项仍为 `scale(1.07)`；移除注入样式对照时 `filter=grayscale(0.35) drop-shadow(0 2px 3px rgba(0,0,0,.25))`。

### 2027-01-02 14:00 修正：计时浮层定位到小黑头顶 + 滑动数字调时间
- 现象：计时浮层出现在屏幕顶部而不是小黑头顶。根因：桌宠窗口是整屏透明 canvas（运行中桥里 `petRect` 为 `{x:0,y:0,w:1920,h:1032}`），按窗口矩形算的 y 被夹到工作区顶部 0。
- 修复：`pet_control.js` 新增 `petBox()`，用 `Pet.x/Pet.y`（脚底中心）、`Pet.headTop()`（头顶 y）、`FormProtocol.bodyR(Pet)`（半宽，回退 `Pet.bodyR()`，夹 30–220）加 `screenX/screenY` 换算成贴图框 `bx/by/bw/bh` 上报；`Pet.hidden` 时不上报；`bridges.mjs` 只采用 `bx/by/bw/bh`（忽略旧 `px..`）；`overlayLayout.abovePet(area, petRect, w, h, overlapPx=12)` 底边压头顶 12px；`main.mjs` 打开计时浮层若 `petRect` 为空最多等 1.4s、跟随间隔 800→350ms。
- 滑动数字调时间：`TimerOverlay.vue` 的 `.to-time` 上下拖动每 20px = 1 分钟（上滑加、下滑减，拖动中高亮），滚轮每格 ±1 分钟，`useTimer.setTimerSeconds()` 倒计时改剩余/总时长、正计时改已走时间，跨窗口同步。
- 实测：`test-pet-control.mjs`（贴图框查询串 `bx=1400&by=640&bw=200&bh=260`、隐藏不上报）、`test-overlay-bridges.mjs`（贴图框生效、非法与旧窗口字段忽略、`abovePet` 新公式）通过；无头 Edge 9388 拖动/滚轮全部符合预期（见 `timer-overlay-drag.png`）。桌宠需重启后才会用新 `pet_control.js` 上报贴图框。

## 五、注意

- 桌宠设置里「全屏时也显示」「全屏时也能互动」保持默认即可：桥在时由补丁临时打开全屏显示，桥不在时按桌宠自己的设置走。
- 独占全屏游戏（DirectX 独占）Windows 本身不允许覆盖，桌宠仍不可见；无边框全屏 / WPS 演示 / 浏览器全屏均正常。
- 桌宠自带的自动更新（electron-updater）若替换了 `resources/app.asar` 或重装便携版，可能覆盖 `xh_touch` 补丁；升级后重新运行一次 `apply-patch.mjs` 即可。
- 全屏时声音仍按桌宠自己的「全屏时也出声」设置，不受本补丁影响。
