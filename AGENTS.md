# 开工指令 · 班级 AI 工具箱（给接手本项目的 AI Agent）

本项目是面向教室大屏 / 投影（Windows 1920×1080）的「班级 AI 工具箱」，Vue 3 + Vite，纯前端 + Vite 本地中间件，数据保存在 `localStorage` / `IndexedDB`。先读完本文件再动手，里面是用户在多轮对话中明确提出的硬性要求和已经踩过的坑。

---

## 一、最高优先级：用户的硬性规则

1. **绝对不要自己画界面图标 / 手绘 SVG 图标**
   - 所有界面图标只能使用现成图标库：**Bootstrap Icons**（`bootstrap-icons` 已安装，字体在 `main.js` 引入，统一通过 `src/components/Icon.vue` 使用）。
   - 优先用 `Icon.vue` 里已映射的名字；没有映射时可以用 Bootstrap Icons 原生图标名（如 `arrow-up`、`mouse2`），但**必须先确认该图标在 `bootstrap-icons` 中存在**。
   - **找不到合适图标时直接告诉用户，请用户提供/选择**，禁止临时手画 SVG、emoji 或 CSS 拼图充当图标。
   - 唯一例外：天气图标来自用户提供的 MultiWeather 图标集（`src/assets/weather-icons/*.svg`、`WeatherIcon.vue`、`services/weatherIcons.js`）。已告知用户缺失的类别：夜间月亮、雪、雷阵雨、雾霾、大风。

2. **优先使用组件库和现成设计，不要凭空造**
   - UI 动效来自用户提供的 Motion Studio 组件库，原样存放在 `src/motion/`（24 个组件）。接入方式见 README 第六节与 `MotionComp.vue`。
   - 新动效/新控件优先从库里找（如 `ai-glow-input`、`ios-pill-tabbar`、`text-effect`、`suggest-chips` 等），按库源码接入，只做文案/变量/实例 API 适配，不要重写一套「简化版」。
   - 用户会直接给参考链接或 zip（如 `dsh-codex-effort-slider`、PIX/鸿蒙天气卡片、MultiWeather、`ai-glow-input`）。**必须对照参考把样式、动效、交互完整移植**，不能只做静态近似；之前做简化版被用户指出「你做的不完全」。

3. **字体：西文 Archivo + 中文 HarmonyOS Sans SC（2027-01-01 用户同意引入 Archivo）**
   - 西文 / 数字优先 `Archivo`（可变字重 100–900 + 宽度 62–125），字体文件 `src/assets/fonts/Archivo-Variable.woff2` 本地自托管（来自 npm `@fontsource-variable/archivo`，**不走 Google Fonts**，用户访问不了谷歌），`@font-face` 在 `src/styles/base.css`，只含 latin 子集。
   - 中文回落到 `HarmonyOS Sans` / `HarmonyOS Sans SC`（`src/assets/fonts/HarmonyOS_Sans(_SC).woff2`）；全局用 `var(--font-sans)`（定义在 `src/motion/theme.css`），不要引入其他字体。

4. **语言与沟通**
   - 全程简体中文，回复简洁直接。改完必须汇报「改了什么 + 实测验证结果」，并附上相关文件链接。
   - 对外说明文档在 `docs/软件说明.md`（功能、设计、Git 拉取更新指南）；新增或修改用户可见功能后同步更新该文档与 README 索引。
   - 用户经常在浏览器里选中元素后直接说「删掉」「合并进去」「做大一点」「参考这个」：按要求做，不要加回已删除元素（见「禁止回退清单」）。
   - **文案不称呼「老师 / 学生 / 同学」**（2027-01-01 用户要求）：软件是师生共用的，界面文案、系统提示词、AI 回复、工具描述里直接去掉这类称呼，用中性表述（如「抽 2 人回答问题」「请起立回答」「共 41 人」「课堂帮手」）。仅本地意图识别正则保留这些词以兼容用户输入。

---

## 二、运行环境与启动

- 工作目录：`e:\Ai\tare\aitab`，Windows + PowerShell 5。
- 命令：`npm start` / `npm run dev`（http://localhost:5173/）、`npm run build`、`npm run preview`。
- 用户经常说「http://localhost:5173/ 无法访问，请启动服务器」：直接启动本地 Vite 服务，**用隐藏后台进程，不要弹出可见黑窗**。
- **不要重新创建开机自启计划任务**：之前用计划任务 `AitabDevServer`（每 1 分钟重复 + 错过补跑）导致用户开机弹出 Node 控制台窗口，用户明确不满；该任务已禁用，旧任务 `aitab-vite-dev` 已删除。不要再加开机启动、登录启动或高频重复计划任务。
- 密钥与凭据：
  - `.env.local`（已被 `.gitignore` 忽略）中可能有和风天气等凭据，`vite.config.js` 的 `devCredentialsPlugin` 在开发期注入 `/__dev_credentials`，每个浏览器只注入一次。
  - AI API Key 存在浏览器 `localStorage`（`aitab-settings-v1`）。
  - **不要把任何密钥写进源码、构建产物、文档或提交**。
  - **不要用用户的真实 API Key 去测试 AI 功能**（用户明确要求）。测试 `/models` 拉取用模拟响应/请求拦截，或使用无 Key 的全新无头浏览器配置。

---

## 三、视觉、导航与全局交互约定

- **默认设计语言（2027-01-01 用户要求）**：后续修改 / 新增如无用户特别要求，一律按 **Swiss × iOS 18 v2** 规范（`C:/ai project/swiss-ios-ui`，令牌见其 `assets/swiss-ios.css`，合规检查 `python scripts/check_ui.py <路径>`）；设计上下文见项目根 `.impeccable.md`。要点：五个零（零阴影 / 渐变 / 模糊 / 3D / 装饰）、OKLCH 有色中性（禁纯黑纯白纯灰）、全视图单一强调色、Archivo 优先（规范字体栈含 HarmonyOS Sans SC 兜底）、44px 命中区、八态交互、动效只动 `transform` / `opacity` 且禁回弹、按钮「动词+对象」。**例外（用户明确保留，不改）**：左侧竖向悬浮液态导航（`ios-pill-tabbar`）与 Motion Studio 组件库（`src/motion/`，如流光输入框、思考滑块）。既有页面不主动整站推翻，被点名修改的页面 / 组件按此规范落地。
- 风格：液态玻璃（Liquid Glass）；深浅色跟随 `data-theme`。
- **左侧竖向悬浮液态导航**：`App.vue` + 组件库 `ios-pill-tabbar`，当前尺寸 62×261，5 个页签：主页 / 文件 / AI / 工具 / 设置；液态高亮滑块跟随页签滑动。旧的顶部/底部横向导航已弃用。
- **顶栏**：去掉 logo、班级名、全屏按钮；品牌胶囊只保留「班级 AI 工具箱」；状态文字 `.fb-status`（如 `deepseek-flash 在线`）已按用户要求删除，不要加回。
- **页面切换**：必须在同一底面内完成——旧页面内容模糊淡出、新页面淡入（`App.vue` 的 `MotionPanes`/过渡），不要整页跳转或白屏。注意 `MotionPanes` 每个 pane 只放一个根子节点（设置页头像卡片就是因此放进现有 section 里的）。
- **图标**：Bootstrap Icons（`Icon.vue`）；新功能不要手绘 SVG。
- **字体**：西文 Archivo + 中文 HarmonyOS Sans SC（`--font-sans`，Archivo 已本地自托管，不走 Google）。
- **计时灵动岛**：`TimerIsland.vue` 是计时器专属样式，**不是播放器样式**——不要出现旋转唱片、均衡器音柱、播放进度条（`.lc-disc/.lc-eq/.lc-rail` 已删）。紧凑胶囊（图标+状态+时间）+ 展开面板（图标徽章、标题、状态胶囊、大号时钟、圆形进度环：倒计时「剩余 %」/ 正计时「本分钟 %」、打开计时器入口）；正常蓝、最后 30 秒橙、到时红并闪烁；点击展开、点空白/收起按钮折叠；未计时自动隐藏。
- **天气**：主页小组件参照 PIX / 鸿蒙服务卡片重做，图标用 MultiWeather；和风天气 QWeather 严格按新版文档（专属 API Host、API Key 或 JWT、请求头认证、10 分钟缓存、不持久化 GeoAPI、归因链接），未配置或失败降级 Open-Meteo。详见 README 第五节和 `src/services/weather.js`。
- **主页小组件网格**：`HomeView.vue` 的 `layout`（`order/cols/rows/pos/hidden`，localStorage `aitab-home-layout-v5`，6 列 × 行高 114px）支持编辑模式拖动（顶部把手）、缩放（右下角把手）、隐藏/恢复；卡片固定卡位，不自动补位。现有小组件（默认）：
  - `countdown` 倒数日（2027-01-02 由「日期倒计时」改名，3×1，可 2/3/4/6 列 × 1/2/3 行）
  - `weather` 天气（3×2，可 2/3/4/6 列 × 1/2/3 行；1 行高显示高/低温与未来 6 小时降水概率）
  - `duty` 今日值日（3×2，可 2/3/4/6 列 × 1/2/3 行；视觉在 `DutyCard.vue`，点击卡片打开班级值日工具；2 列隐藏姓名、1 行隐藏底栏）
  - `exam` 考试日程（2027-01-02 新增，3×2 默认位 `x:3, y:2`，可 2/3/4/6 列 × 1/2/3 行；视觉在 `ExamCard.vue`，点击卡片打开考试日程工具；空态引导填写场次与科目，下一科临近显示「今天 / 明天 / N 天后 / 进行中」状态 chip）
  - **组件宽度最小 2 格**：`ALLOWED_COLS = [2, 3, 4, 6]`（6 = 整行，排除 5 列留空）。任何小组件、任何新增形态的设计都不得窄于 2 列；设计新卡片/新形态时按最小 2 列（约 172px 宽）校验不溢出、不重叠（用户 2027-01-01 明确要求，以后都要遵守）。
  - 新增小组件要注册 `WIDGET_REG`、`DEFAULT_ORDER`、模板与 CSS；旧布局迁移时把缺失的新组件补到前面，保留用户已有顺序/尺寸/隐藏状态。`MotionPanes` 无关，但编辑模式下卡片按钮会被禁用，点击导航要判断 `editMode`。
- **文件页**：保留文件列表、顶部工具条、右下角悬浮上传、拖拽上传、真实 IndexedDB 存储、预览、搜索等。**不要恢复**已被用户删除的存储概览卡片 `.storage` 和蓝色 `.upload-btn` 按钮（及其上传图标）。
  - **「我的文件」不放任何演示/种子数据**（2027-01-01 用户要求）：`fileStore.js` 已删除全部种子注入（`buildSeedRecords` / `makePosterSvg` / `SEED_KEY`），初始化时会自动清除旧库里 `isSeed: true` 的演示记录；列表只显示用户真实上传的文件，首次为空显示空状态。`src/data/mock.js` 已删除。「上传文件」按钮走根节点隐藏 `<input ref="fileInput" type="file" multiple>`（此前 ref 缺失导致按钮无效，勿再删掉这个 input）。
- **设置页**：AI 模型配置、AI 自定义头像、天气接口、主题、缩放、音效、通知、备份等。
  - 自定义头像：`AiAvatar.vue` 读取 `settings.ai.avatar`（空值显示渐变机器人图标）；设置页上传图片居中裁切 192×192、canvas 转 `image/webp` 0.88、限制 8MB，存 localStorage；聊天消息与设置预览共用；支持恢复默认。
  - 开机自启（2027-01-01 新增）：「关于」卡片内「开机自动启动」开关，走 Electron 登录项 `app.setLoginItemSettings`（Windows 写 HKCU Run 注册表键）。**严禁用计划任务实现**（之前计划任务弹黑窗的坑）。IPC：`aitab-autostart-get / aitab-autostart-set`；preload `getAutoStart / setAutoStart`；渲染端封装在 `services/updater.js`。浏览器 / vite dev 下 `getAutoStart` 返回 `{ok:false, reason:'web'}`，开关显示「需桌面版支持」提示并禁止切换。安装版与便携版各自注册自身 exe 路径。
  - Our Free Model 联动（2027-01-02 新增，用户最终要求「打开 OFM 然后把它最小化就行」）：桌面版启动（含 Windows 开机自启）时若本机 **Our Free Model**（OFM，独立安装的本地 AI 网关，默认 `http://127.0.0.1:18900`）未运行，就 `launchOfmMinimized`（隐藏 PowerShell `Start-Process -WindowStyle Minimized`）打开桌面壳，并**立即启动 `minimizeOfmWatch(15)`**（单条隐藏 PowerShell 每 400ms 找一次 ofm-desktop 主窗口，一出现就 `ShowWindowAsync(hwnd, 7)` 最小化——桌面壳 WebView2 首帧前是纯黑窗口，若等服务就绪才最小化，黑框会在桌面停留数秒，用户 2027-01-02 实测截图「启动会有黑框框」，**不要改回等 /health 后才最小化**）；轮询 `/health` 就绪后 `minimizeOfmWindow` 再补一次（1.5s 后又补一次）；`AITAB_OFM=0` 关闭、`AITAB_OFM_EXE` 指定 exe。**严禁工具箱单独启动 OFM 的内置服务**（曾因先隐藏启动 `service-host.mjs` 占住 `~/.our-free-model/service.lock`，桌面壳弹「DATA_DIRECTORY_IN_USE / EEXIST」错误窗——2027-01-02 用户实测截图），内置服务完全交给 OFM 桌面壳自己管理；**也不要改成直接 `spawn(ofm-desktop.exe)` 或可见窗口启动**（用户要求静默；直接 spawn 继承 `NODE_OPTIONS` 等会干扰内置 Node，子进程统一用 `ofmCleanEnv()` 去掉 NODE_OPTIONS/NODE_PATH/ELECTRON_RUN_AS_NODE/NODE_EXTRA_CA_CERTS）。定位 exe：`AITAB_OFM_EXE` → `userData/ofm.json` → 注册表卸载项（PowerShell 查 `DisplayName -like '*Our Free Model*'` 的 DisplayIcon / InstallLocation，隐藏窗口）→ 常见安装目录（`Program Files\Our Free Model\ofm-desktop.exe` 等，兜底 `E:\Ai\our free model\ofm-desktop.exe`）；运行检测：`~/.our-free-model/service.lock` 的 pid 存活 或 `GET http://127.0.0.1:<standalonePort>/health` 返回 `{ok:true,version}`（端口读 `~/.our-free-model/settings.json` 的 `standalonePort`，默认 18900）。IPC：`aitab-ofm-status` / `aitab-ofm-start`；preload `getOfmStatus / startOfm`；渲染端封装 `services/ofm.js`，设置页「关于」卡片显示状态行（运行中 / 未运行 / 未安装 + 启动 / 重新检测按钮，浏览器模式提示需桌面版）。AI 服务商预设新增 `ofm`（Our Free Model（本机），Base URL `http://127.0.0.1:18900/v1`，默认模型 `combo:recommended-free`，API Key 填 OFM 里创建的 `ofm_sk_…` 网关密钥；OFM 的 `/v1/*` 需要该 Key，`/health` 免鉴权）。

---

## 四、AI 模块约定

涉及文件：`src/views/AiAssistant.vue`、`src/composables/useAiChat.js`、`src/services/ai.js`、`src/services/efforts.js`、`src/composables/useSettings.js`、`src/components/GlowInput.vue`、`ThinkingSlider.vue`、`AiAvatar.vue`。

- 接口：OpenAI 兼容 `/chat/completions` 与 `/models`；SSE 流式、停止生成、重新生成；Function Calling 工具调用；浏览器直连 CORS 失败自动回退 Vite 中间件 `/__ai_relay`；未配置 Key 时本地智能引擎（自然语言控制计时/点名/打开工具/主题/页面/天气/课表等）。**本地引擎只保留工具控制与查询类能力（计时、点名、主题、打开页面/工具、天气、课表、附件总结、问候与兜底）**：写通知 / 邀请函、出数学题、班级口号、作业整理、课文讲解等硬编码模板回复已按用户要求（2027-01-02）删除，不要加回；「班名 / 班级名称」（`settings.className`、点名工具里的班级名编辑）也已整体移除，产品不绑定具体班级名。
- **顶栏已删除元素**：`.model-pill`（模型选择胶囊）、`.status-tag.local`（「本地智能 · 可直接控屏」）、`.connect-btn`（「接入大模型」）及原顶部模型菜单，不要加回。生成中提示 `.gen-badge` 移到右上角按钮旁。
- **欢迎页**：副标题 `<p class="welcome-sub">学习答疑 · 大屏控场 · 备课事务，一句话搞定</p>` 已按用户要求删除，不要加回。
- **AI 回答排版 `src/utils/markdown.js`（2027-01-02 用户要求「markdown 转日常人阅读格式，除号用手写 ÷ 不用斜杠」）**：
  - `formatMarkdown(raw)` 输出安全 HTML（全部先转义、链接只允许 http/https/mailto/tel/#，不执行模型原始 HTML）：标题 `md-h1..4`、嵌套列表（`buildList` 栈式，支持 `- [ ] / - [x]` 任务清单，图标用 Bootstrap Icons `bi-square / bi-check-square`）、GFM 表格（`md-table-wrap/md-table`）、引用 `md-quote`、分割线 `md-hr`、链接 `md-link`、删除线、粗斜体、代码块 `md-pre`（带 `md-lang`）、块级公式 `md-math`；行内代码/链接/裸链接先抽成占位符再处理，避免内部斜杠被改写。
  - 数学：`latexToText()` 递归解析 `\frac \sqrt \div \times \cdot \le \ge \ne \pi \angle \triangle ...`、上下标转 Unicode（`x²`、`x₁`，不可映射回退 `^(...)`）、`^\circ → °`；`\frac{a}{b}` 输出 `a÷b`，与 ×/÷ 相邻或后接字母时自动加括号；`$...$ / $$...$$ / \(...\) / \[...\]` 及裸露 LaTeX 命令都会转换。
  - 除号：`convertOperators()` 把算式里的 `/ ／ ⁄` 改成 `÷`（含 `6/2`、`x/y`、`(a+b)/c`、`a/(b+c)`），**不动**日期 `2027/01/02`、单位 `km/h`/`m/s²`/`g/L`、路径 `C:/...`、链接、代码、`A/B`（大写单字母对）、CJK 之间的 `/`（和/或）；`数字*数字 → ×`。
  - `toPlainText(raw)` 供语音朗读去掉 Markdown 记号；`ai.js` 系统提示词新增【排版规则】要求模型用 ÷、×、x²、√ 并避免输出 LaTeX 源码。
  - 不要改回「原样显示 Markdown」或把除号改回斜杠（用户明确要求手写 ÷）。
- **流光输入框 `GlowInput.vue`**（封装组件库 `ai-glow-input`）：
  - 真实 `<textarea class="gi-textarea">` 通过 Teleport 挂进 `.ag-slot`；清空库的 demo 文案，隐藏 `.ag-reel` 演示滚动文字；保留 v-model、Enter 发送、Shift+Enter 换行、中文输入法组合输入判断。
  - 布局撑满行宽，光斑放大为 760×760 覆盖整条输入框；真实点击 textarea 不会被 `label` 误触 checkbox（隐藏 checkbox 已 `disabled` + 点击 preventDefault 双保险；`onRootClick` 对任意位置点击后都会把焦点拉回 textarea，防止 label 激活抢焦点导致「无法输入」）。
  - **聚焦 / 输入时不要点亮流光**（用户明确要求）。只有发送消息后触发「流光收束」动画（shell 缩放 + halo 收缩，参考组件演示效果）+ 输入框内渐变扫光「思考中…」+ 按钮变为停止方块；生成结束后流光淡出。
  - 组件库把 `input:checked` 同时用于「点亮流光」和「显示停止方块」，必须用高优先级 CSS 解耦：
    - 空闲/输入/聚焦：发送上箭头（无内容灰色禁用、有内容蓝色）；
    - 生成中：深色停止方块。
  - **不要用 `classList.toggle` 手动改根节点 `.glow-input` 的 class**——它有 Vue 动态 `:class`，重渲染会覆盖手动类导致 `is-stop` 等失效；状态类必须走响应式绑定。
  - 输入框内部集成（用户要求合并进来）：最左侧 `+` 按钮（菜单拍照/图片/文件向上弹出，打开时 `+` 旋转成 `×`）、中间 textarea、右侧思考档位胶囊（`💡 档位 ▾`）、发送/停止按钮；占位文案「问点什么…」。**输入框右侧的麦克风按钮（语音输入）已按用户要求删除（2027-01-01），不要加回**；`toggleVoice`/`listening` 等语音识别代码已一并移除。
- **思考档位与模型选择**：
  - 入口是输入框内右侧胶囊，面板向上弹出，含模型选择 chips + 思考强度滑块 `ThinkingSlider.vue`。
  - **面板定位（2027-01-02 用户指出「框框错位」后修正）**：不要用 `position: relative; left: 58px` 之类的偏移去挪 `.effort-pop` 内容——那只会挪内容，`.ui-popper` 外框留在原地导致框与内容错位。正确做法：`UiPopover` 支持 `anchor` 属性（真实 DOM 元素），AI 页在 `#trailing` 里放一个铺满 `.glow-input` 的 `.effort-anchor`（`position: absolute; inset: 0; pointer-events: none`）作为锚点，`align="end"` 让外框右缘与输入框右缘对齐；`.effort-pop` 宽度 = `var(--stage-w) - var(--shell-left) - var(--shell-right) - 10px`（减去 `.ui-popper` 左右内边距 4px + 描边 1px），外框正好落在主内容列内。
  - **滑块不要改形态**：思考档位区 `.eff-section-slider` 靠右（`margin-left: auto`），`ThinkingSlider.vue` 的几何尺寸统一由 `--ts-s` 等比缩放（默认 `0.8`：轨道 33.6px 高、旋钮 33.6px、圆角同步；基准 42px/21px 见 `--ts-knob` / `--ts-knob-r`），宽度 246px（2027-01-02 用户要求「档位条做小点」）。JS 里的 `pctAt` 用 `rect.height / 2` 取旋钮半径，`knobOffsetOf` 用 CSS 变量，禁止再写死 42/21px 常量，否则缩放后拖动位置会偏。
  - `ThinkingSlider.vue` 完整移植 `dsh-codex-effort-slider` 2.0.7 `panel.html`：42px 轨道 / 17px 圆角、42×42 白旋钮 15px 圆角、蓝→紫→深紫渐变、能量层+扫光、22 颗星尘随进度显现并移动（速度 0.55×→2×）、物理惯性/吸附；保留刻度标签与说明文字。不要退回简化静态滑块。
  - **档位严格对应上游**：`services/efforts.js` 优先解析上游 `/models` 返回的档位元数据（`efforts` / `supported_efforts` / `reasoning_efforts` / `thinking_levels` / `capabilities.*` 等，兼容字符串、数组、对象、逗号串、数字）；上游没返回就用标准四档 `Off / Low / High / Max`。**禁止按模型名硬编码或自行编造档位**；上游给 3 档就显示 3 档、给 4 档就显示 4 档，id / 顺序 / 数量严格一致（上游自带显示名时原样保留）。
  - 切换模型时校验档位并按强度映射到新模型可用档位；档位写 `settings.ai.effort` 并持久化；`buildSystemPrompt` 按档位追加系统提示。
  - 模型列表：已拉取上游列表时**只显示上游实际返回的模型**，不再显示 DeepSeek V3（推荐）/ DeepSeek R1（推理）等内置演示占位和「推荐」角标；拉取后若当前模型不在上游列表中自动选用上游第一个模型。设置页与 AI 面板共用合并后的 `modelOptions`；切换服务商清空旧上游模型与档位目录。
- **设置页拉取模型**：模型名称右侧有「拉取可用列表」按钮，请求当前 Base URL 的 `/models`，将上游模型写入 `settings.ai.remoteModels`、档位写入 `settings.ai.modelCatalog`；下方「上游可用模型」面板显示模型总数、拉取时间、每个模型及其实际档位（如 `4档 · Off / Low / High / Max`、`未返回档位 · 标准四档`），点击即可选用并同步 AI 页。
- **模型勾选（2027-01-02 用户要求）**：上游可用模型每一行模型名前有复选框（原生 `input.rm-check`，行本身是 `div.rm-chip[role=button]`，点复选框 `@click.stop` 只切显隐、点行仍选用模型）；**只有勾选的模型才出现在 AI 助手「模型与思考档位」面板的模型选择里**（`useSettings` 的 `assistantModelOptions`，AiAssistant 面板用 `assistantModelOptions` 而非 `modelOptions`；全不勾选时面板提示「未勾选模型，请到设置中勾选要在 AI 助手显示的模型」）。存储字段 `settings.ai.visibleModels`：`null` = 未配置（全部显示，兼容旧设置），数组 = 显式白名单（按上游列表顺序）；切换服务商重置为 `null`；重新拉取上游列表时白名单只保留仍存在的 id（新模型默认不勾选）；面板头部显示「AI 助手显示 N 个」与「全选 / 全不选」。设置页自身的模型输入 datalist 与点击选用不受勾选限制。
- **会话数据详情 `src/components/ai/SessionStats.vue`**（输入框正下方的统计胶囊，2027-01-01 按用户给的参考图新增）：
  - 两行居中排布（内容列 536px 放不下 5 项单行）：第一行「会话规模 · 上下文容量 · 平均 TPS」，第二行「缓存命中 · 模型累计」；纸面胶囊 + 发丝线 + 项间 1px 分隔线，数据列等宽数字（`tabular-nums`）。
  - 口径：轮 = 用户提问条数；步 = AI 回复条数 + 工具调用次数；上下文容量 = 最后一轮 `prompt_tokens + completion_tokens` / 模型窗口；平均 TPS = 输出 tokens ÷ 生成耗时（不含未完成的当前轮）；缓存命中 = 缓存 tokens ÷ 提示 tokens；模型累计 = 所有已完成生成耗时之和（生成中实时走表）。
  - 数据来源：请求体带 `stream_options: { include_usage: true }`（上游 400 报字段不认识时自动去掉并重试），解析 `usage`（兼容 `prompt_tokens_details.cached_tokens`、`prompt_cache_hit_tokens`、`cache_read_input_tokens`）；无 usage / 本地智能模式 / 旧历史会话用 `src/services/usage.js` 的字符估算兜底（标注「估算」），本地模式上下文显示「本地模式」、缓存显示「—」。
  - 窗口大小：上游 `/models` 的 `context_length` 等字段（写入 `modelCatalog[id].contextWindow`）> 常见模型公开规格表 > 默认 128k（详情里注明为估算）。**不要为了好看写死上下文数值**。
  - 每条 AI 消息的 `stats` 随会话持久化（`useAiChat.js` 的 `serializeMessage` 白名单字段），历史会话选中后同样能看到；无 `stats` 的旧历史只显示轮/步与估算上下文，TPS/缓存为「—」。
  - 点击胶囊向上弹出详情浮层（`.ss-pop`，320px）：逐项给出分子分母、上下文进度条（≥70% 橙、≥90% 红）、窗口来源与数据来源说明；与 `+` 菜单、思考档位面板互斥，`messages` 清空时自动收起。
  - 欢迎页（无消息）不显示统计条。
- **思考过程流式输出（2027-01-02 用户要求）**：
  - 推理模型的思考增量按到达顺序实时显示：`ai.js` 的 `consumeCompletionStream(res, onToken, onThinking)` 解析 `delta.reasoning_content`（DeepSeek / 通义 / 硅基流动等）、`delta.reasoning`（OpenRouter 等）、`delta.thinking`，以及混在 `content` 里的 `<think>…</think>` 标签（Ollama / 部分开源模型；标签可能被切在两个 chunk 之间，`pushContent` 用 `tagBuf` 暂存半个标签，流结束 `flushContent` 兜底）。非流式 JSON 响应同样解析 `message.reasoning_content` / `reasoning` / `thinking`。
  - `chatWithRemoteAI` / `sendAiMessage` 透传 `onThinking`，返回 `{ text, thinking, stats }`；`useAiChat.js` 的 `runCompletion` 把增量追加到 `reply.thinking` 并置 `reply.thinkingLive = true`，首个正文 token 到达、结束、停止、出错时置回 `false`；`serializeMessage` 持久化 `thinking`（截断 16000 字）。
  - 界面 `AiAssistant.vue`：AI 消息正文上方 `.think-box`（标题「正在思考…」→「已深度思考 · 用时 X 秒」，`stats.ttftMs ≥ 1s` 时带用时；停止时「思考过程 · 已停止」），流式时自动展开并带闪烁光标，结束后默认收起；点标题栏手动展开 / 收起（`thinkOverrides` 按消息 id 记录覆盖）。有思考内容时不再显示 `.ai-thinking` 流光字占位（`v-if="m.loading && !m.text && !m.thinking"`）。
- **在线搜索（2027-01-02 用户要求）**：
  - 开关：`settings.ai.webSearch`（默认 `false`，`useSettings` 持久化）；入口在「模型与思考档位」面板底部一行 `.eff-bottom` 的左侧空白处（思考档位滑杆 `.eff-section-slider` 左侧），`button.ws-toggle[role=checkbox]`（44px 命中区、`.ws-box` 勾选框 + 「在线搜索 / 联网查最新资料」文案），**不要挪到别处或改成开关样式**。
  - 检索桥：`server/bridges.mjs` 的 `makeWebSearchHandler()`，`GET /__websearch?q=关键词&count=5` → `{ ok, query, results: [{ title, url, snippet }] }`；抓取必应 RSS（`cn.bing.com` 失败回退 `www.bing.com`，9s 超时），结果缓存 5 分钟；已挂到 `vite.config.js`（`aitab-web-search`）与 `electron/main.mjs`；只读，无写入端点。前端封装 `src/services/webSearch.js`（`searchWeb` / `toSearchQuery` 清理口语化提问 / `formatSearchResultsText`）。
  - 远端大模型：仅当 `webSearch` 开启时，`chatWithRemoteAI` 在 `tools` 里追加 `WEB_SEARCH_TOOL`（`toolBus.js` 的 `web_search`，执行时调桥检索并返回 `card: { type: 'web-search', query, results }`，`ToolRunCard.vue` 渲染为可点击结果列表），并在系统提示追加【在线搜索】规则；未开启时请求体与原来完全一致。推理模型（id 含 `reasoner`，工具被禁用）开启在线搜索时改为请求前检索一次、把结果作为 system 消息注入。
  - 本地智能模式开启在线搜索：`localSmartReply` 在通用兜底分支改为直接检索（`toSearchQuery` 清理关键词）并把结果整理成回复 + 搜索卡片，不依赖大模型；工具指令（点名 / 计时 / 天气等）与问候仍走原分支。

---

## 五、工具箱与工具

注册位置（新增/调整工具都要同步）：
- `src/data/tools.js`：`toolCategories`、`tools`（id/name/icon/category/tag/gradient/desc）
- `src/views/Toolbox.vue`：`componentMap`、分类过滤、径向快捷菜单等
- `src/services/toolBus.js`：AI Function Calling 的 `open_tool` 枚举与描述
- 分类：全部 / 班级管理 / 教学辅助 / 天气气象

### 1. 随机点名 `RollCallTool.vue` + `composables/useRollCall.js`
- 默认 45 人名单，可编辑、批量粘贴、增删、恢复默认；删除学生自动重排学号并同步修正点名历史与统计映射。
- 设置：
  - **只抽学号**：隐藏姓名，滚动/结果卡片/全屏/已点记录/提示/AI 工具同步生效；全屏页也有快捷开关。**默认开启（2027-01-01 用户要求「默认就是学号模式」）**：旧数据无 `numberOnlyTouched` 标记的一律迁移为开；用户手动关闭后（持久化带标记）才保持关。学号统计卡片只显示 `N号 ×次数`，不显示姓名。
  - **学号范围**（min–max，1–999）：只抽学号时直接在该范围生成学号，否则从名单筛选对应学号；非法范围自动修正/交换。
  - **学号统计 → 抽中排行榜**（2027-01-01 用户要求）：`RollCallTool.vue` 的 `.lb-list`，按次数降序（同次数按学号升序），每行 `序号 | 学号 | 比例条(scaleX ÷ 最高次数) | ×次数 | 相对概率(次数 ÷ 累计抽中)`；累计 0 次时概率显示「—」、清空按钮隐藏。学号统计卡片不显示姓名。
  - 设置、统计、历史持久化 localStorage。
- **随机必须使用加密安全随机**：`src/services/random.js` 用 `crypto.getRandomValues` + 拒绝采样（避免取模偏差）+ Fisher-Yates。用户专门质疑过随机性，**不要改回 `Math.random()`**。
- **外部物理噪声混合（2027-01-02 用户要求「用其他方式拿到随机噪声」）**：`server/bridges.mjs` 的 `makeRandomNoiseHandler()` 提供同源 `GET /__random/noise?bytes=96`（已挂到 `vite.config.js` dev/preview 与 `electron/main.mjs` 生产服务器）：服务端并发拉取 random.org 大气噪声（`integers` 纯文本，实测可用）、csprng.xyz 远程熵（`Data` base64，实测可用）、ANU 量子随机（`qrng.anu.edu.au`，本机常超时，失败自动忽略），汇总返回 `{ok, bytes(base64), bits, sources:[{id,name,bytes}], ts}`，20 秒内存缓存；全失败返回 `{ok:false}`。前端 `random.js` 维护 4KB 噪声池（`refillNoise / warmRandomNoise`，`main.js` 启动预热、进入点名再预热一次），`randomUint32()` = `crypto.getRandomValues` ⊕ 外部噪声（池不足时自动退回系统 CSPRNG 并在后台补池），所有 API 保持同步不阻塞。`noiseStatus`（reactive）在 `RollCallTool.vue` 统计行显示徽标「真随机 · 大气噪声 + 远程熵池」/「系统熵池」（`Icon` 用 `shield-check` / `cpu`，title 有详细说明）。静态托管无桥接时自动标记 `supported:false` 并只用系统熵池。

### 2. 课堂计时器 `TimerTool.vue` + `useTimer.js`
- 正计时 / 倒计时、预设时长、全屏圆环大字、全局单例后台走时、到点铃声/弹窗/系统通知、`ESC` 退出全屏；顶部灵动岛 `TimerIsland.vue` 同步状态。

### 3. 天气实况 `WeatherTool.vue`
- 实况、逐小时、10 天预报、空气质量、生活指数、预警；图标 MultiWeather；详见 README 第五节。

### 4. 自动翻页 `AutoPagerTool.vue`（外部宏，不是文档阅读器）
- 用户明确纠正：**它是宏，要控制外部软件（Word / WPS 等），不要在网页里解析或渲染文档**。之前用 mammoth 做内置阅读器已被否定，不要改回内置文档查看。
- 架构：
  - `vite.config.js` 的 `autoPagerMacroPlugin` 提供本地接口 `/__autopager/status | start | stop | step`（旧的 `windows` 端点保留但前端已不用）。
  - `tools/win-macro.ps1` 用 Win32 API 枚举窗口、发送鼠标滚轮；`follow` 模式（默认）：不再预选窗口，每拍取「最近一次不是本工具箱页面 / 自动翻页悬浮窗的前台窗口」（`Test-SkipTarget` 排除浏览器里标题含「班级 AI 工具箱 / 自动翻页」的窗口与桌面外壳）向其 `WheelAtCenter` 发送向下滚轮；`loop`（指定 hwnd）保留兼容。Node 托管 PowerShell 子进程计时（浏览器切后台/最小化不节流）。
  - 仅本地 `npm start` / `vite preview` 可用；公开静态部署时前端必须提示「浏览器不能直接控制外部软件，请在本地启动」。
- 功能与行为（2027-01-01 用户要求简化「操作太麻烦」后）：
  - **不要恢复「目标窗口下拉 + 刷新」**：页面只有间隔/行数设置 + 开始/停止按钮；点「开始翻页」后通过 Document Picture-in-Picture（`documentPictureInPicture.requestWindow`，300×64）弹出一个**极简悬浮窗**（墨底：红点 + 状态/已翻次数 + 「停止」按钮），切到要翻页的窗口（Word / WPS / 浏览器等任意窗口）即在该「当前焦点窗口」按节拍向下滚动。
  - 用户点 PiP 上的「停止」→ `stopMacro()`；用户点 PiP 自带 × 关闭 → `pagehide` 里也停止宏；离开工具/关页面同样停止宏。
  - 浏览器不支持 Document PiP 时不阻塞：提示「留在本页控制即可」。
  - 手动「上一页 / 下一页」：用服务端记录的最近目标 `status.hwnd` 短暂聚焦 → 滚动 → 恢复原前台窗口；无目标时按钮禁用。
  - 目标窗口关闭/切换失败给出中文错误提示。
- 关键实现坑：
  - `tools/win-macro.ps1` 含中文字符串/注释时**必须保存为 UTF-8 with BOM**（否则 PowerShell 5.1 按 ANSI 解码，中文字节可能吞掉引号导致语法错误、子进程 exit 1）。
  - **「每次翻 N 行」必须精确换算滚轮增量**（2027-01-02 用户反馈「调节滚动行数没有对应的反应」后修正）：`Get-WheelDelta` 按系统 `WheelScrollLines` 换算 `120 * lines / per`，允许小于 120 的小数格增量（Word 2013+ / WPS / 浏览器都会累加小数格）。**不要改回「整格量化」**——系统每格默认 3 行时 1/2/3/4 行全发同一格（120），调行数完全看不出反应。系统每格行数由 `follow` / `loop` 模式 `ready` 事件上报（`wheelLines`），经 `bridges.mjs` 存入宏状态、前端 `applyState` 读取显示。前端 watch `safeInterval / safeLines`：**运行中调参防抖 400ms 后用新参数重启宏**，立即生效。
  - **`Test-SkipTarget` 按标题判断、不限进程**（2027-01-02 修正）：旧版只在 chrome/msedge 等浏览器进程里按标题排除工具箱窗口，导致 Electron 桌面版（proc `班级AI工具箱`）里工具箱自己的窗口被当成翻页目标、页面自己滚。现在标题匹配 `(班级 ?AI ?工具箱|自动翻页)` 一律跳过（也覆盖 PiP 悬浮窗）。
  - 滚轮投递用 `WheelAtCenter`：直接向目标窗口客户区中心处的子窗口 `SendMessage(WM_MOUSEWHEEL)`。**不要依赖 `SendInput` / 鼠标光标位置**——光标不在目标窗口时会滚错或无效。
  - 修改 `vite.config.js` 会触发 dev server 重启，可能需要重新 `npm start`。
  - 测试验证可用临时 WinForms 可滚动窗口 + 探针文件记录偏移；关闭测试窗口用 `Get-Process | Where-Object { $_.MainWindowTitle -eq '...' }`，**不要按命令行匹配**（会把当前 shell 一起杀掉）。

### 5. 倒数日（显示名，2027-01-02 用户要求由「日期倒计时」改来；工具 id 仍为 `date-countdown`）`DateCountdownTool.vue` + `useDateCountdown.js`
- 工具页与主页小组件共享状态（`aitab-date-countdown-v1`）：事件名称、目标日期、`showOnHome`。
- 按本地日历日计算「还有 N 天 / 就是今天 / 已过去 N 天」，每 30 秒检查跨天自动更新；支持快捷选项（明天、一周后、30 天后、100 天后、下一个元旦、期末、清除日期）。
- 主页小组件（`HomeView.vue` 的 `.w-countdown`）显示事件、日期与星期、剩余天数，点击卡片打开工具；工具页「在主页显示小组件」开关与主页编辑模式隐藏/恢复双向同步（`watch(showOnHome)` 会把隐藏状态里的 countdown 放回）。

### 6. 文件页「设备与驱动器」磁盘浏览 `FileManager.vue` + `diskFs.js` + `DiskPreview.vue`（2027-01-01）
- **不分页、不设来源切换**（原「我的文件 / 此电脑」分段开关与 `aitab-files-source` 持久化已按用户要求移除，不要再加回）：页面顶部常驻「设备与驱动器」区块（资源管理器信息结构 + Swiss 风格：2px 墨线标题、2 列卡片、驱动器图标 + 名称如 `本地磁盘 (C:)` + 6px 容量条 `scaleX` 墨色填充 + 「17.6 GB 可用，共 111 GB」文案；当前所在磁盘 `inset 2px` 墨线描边）；下方直接是「我的文件」资料库（面包屑 + 分类页签 + 文件夹/文件 + 空状态），点击磁盘卡片在下方原地切换为只读目录列表，面包屑变为「← 我的文件 | C: > …」+ 刷新钮，点「我的文件」返回资料库。
- 数据经 `vite.config.js` 的 `fsBridgePlugin`（本地只读桥）：`GET /__fsbridge/drives`（PowerShell `Win32_LogicalDisk` 枚举磁盘类型 2=U 盘 3=本地 4=网络 5=光驱，15s 缓存；PS 失败退回逐盘符探测；**PS 输出中文卷标必须先设 `[Console]::OutputEncoding=UTF8`**，否则 GBK 乱码）、`GET /__fsbridge/ls?path=`、`GET /__fsbridge/desktop`、`GET /__fsbridge/raw?path=`（流式 + HTTP Range，`&dl=1` 转下载）。**不要加任何写入 / 删除端点**。
- **桌面索引（2027-01-01 用户要求）**：`GET /__fsbridge/desktop` 索引当前用户桌面（候选路径：OneDrive 环境变量下 `Desktop` / `桌面` → `os.homedir()` 下 `Desktop` / `桌面` → PowerShell `[Environment]::GetFolderPath('Desktop')` 兜底；60s 缓存），过滤 `desktop.ini` / `thumbs.db` / `.DS_Store`，返回 `{ ok, path, entries:[{ name, path, isDir, size, mtimeMs, count? }], missing? }`，**文件夹在前**、`localeCompare(zh-CN)` 排序，文件夹带 `count`（子项数）。前端 `listDesktop()` 在「我的文件」根目录（`showDesktop = !inDisk && currentId === 'root'`）渲染「桌面」区块：文件夹卡片优先（点卡片 `goDisk(folder.path)` 进入只读磁盘浏览），文件在后（列表 / 网格跟随视图切换，点击 `DiskPreview`、可下载），顶部显示路径、数量与刷新钮；搜索模式同时展示桌面命中项（`.search-label`「桌面 (n)」）。桌面只读，不提供重命名 / 删除 / 收藏；分类页签对桌面文件同样生效（收藏分类下桌面不展示）；根目录时本机资料库（上传 / 新建）排在桌面之后并带「本机资料库」小标，`!showDesktop` 时才显示原有空状态。
- 前端 `services/diskFs.js`（listDrives / listDir / listDesktop / rawUrl / extTypeOf）+ `components/files/DiskPreview.vue`（独立轻量预览抽屉：图片/视频/音频/PDF 直读 raw，文本 ≤1MB 取前 3 万字，Teleport 到 body 的 fixed 层）。
- 踩坑：① 磁盘目录只读，`isSearching` 只对「我的文件」生效——磁盘模式关键字就地过滤 `diskFiltered`；② 磁盘目录里的文件夹 `diskMeta()` 必须先判 `ent.isDir` 返回 folder 图标；③ 磁盘名用紧凑标签（`U 盘` / `本地磁盘` / `网络磁盘` / `光盘驱动器` / `RAM 磁盘`，有卷标用卷标）。
- 测试：`%TEMP%\aitab-refactor\cdp-disk.mjs <out> [dark]`（自建 `.testdisk` 素材，跑完删除；`.testdisk/` 已进 `.gitignore`）。

### 7. 小黑桌宠联动（独立软件，位于 `E:\Xiao hei\xiaohei-pet`，1.0.51）
- **定位：小黑是工具箱的桌面桌宠 / 悬浮球**：常驻桌面最上层（WPS 演示等全屏应用期间也露在最上面），点一下就把「班级 AI 工具箱」窗口拉回前台（raise）；工具箱「息屏 · 小黑唤醒」时界面全黑只留它，点它唤醒界面。说明文档/注释统一叫「桌宠 / 悬浮球」，不要再写成「养宠物 / 息屏留宠」。
- 桌宠侧是非侵入补丁：只写 `app.asar.unpacked/node_modules/xh_touch/`（由 `@koromix/koffi-win32-x64/index.js` 先 `require` `install.js` 再导出 koffi），`app.asar` 不动。
  - 补丁源文件：`reference/xiaohei-touch-patch/`（`xh_touch/` + `koffi-loader/` + `apply-patch.mjs`；给已有便携版打补丁：`node reference/xiaohei-touch-patch/apply-patch.mjs "E:\Xiao hei\xiaohei-pet"`）。
  - 集成版便携包：项目根 `xiaohei-pet-集成版便携包-20270101.zip`（= 用户原始 `xiaohei-pet-修改版便携包-20270101.zip` + 本次补丁）。说明文档：`reference/小黑桌宠修改版-软件与AI集成说明.md`。
  - `petwake.js`（新增，渲染端）：每 0.7s 轮询 `/__petwake/state`，自动探测端口 `5173`（dev）与 `5199–5219`（Electron）；`armed` 时点桌宠 POST `/wake`，全屏（`wins` 快照 `fullscreen=true`）时点桌宠 POST `/raise`；点击判定位移 ≤8px 且 ≤650ms，拖动/菜单不触发；桥在时运行时强制 `World.showFull = true`（不写设置文件），桥断还原。
  - `fs_pause.js`（修改）：全屏隐藏/暂停改为尊重 `World.showFull` 与 `window.__xhPetwakeKeepVisible()`；`window.__xhFsPauseRecheck()` 供 petwake 在保活状态变化时重判；退出暂停时清掉残留 `xh-off`。
  - `install.js`（修改）：`injectRelay` 在 `quiet_mode.js` 之后依次注入 `petwake.js`、`pet_control.js`、`toolbox_menu.js`、`fs_pause.js`。
  - `pet_control.js`（新增，渲染端，2027-01-02 深度融合；14:00 修正为贴图框）：每 0.6s 通过 `window.__xhPetwakeGet('/__petwake/cmd?since=seq&bx=..&by=..&bw=..&bh=..&pdpr=..')` 取指令并**顺带上报小黑的贴图框**——桌宠窗口是整屏透明 canvas（实测 `1920×1032`），窗口矩形不能代表小黑位置；`petBox()` 用 `Pet.x / Pet.y`（脚底中心）、`Pet.headTop()`（头顶 y）、`FormProtocol.bodyR(Pet)`（半宽，回退 `Pet.bodyR()`，夹 30–220）加 `screenX/screenY` 换算成屏幕坐标 `{x,y,w,h}`；`Pet.hidden` 时不上报（保留上一次位置）。桥端存 `state.petRect` 供浮层定位；`say` → `Bubble.say(text, seconds, undefined, tone)`，`ping` → 回执；执行后 `__xhPetwakeSend('/__petwake/ack', {seq, ok, error})`。`petwake.js` 因此暴露 `__xhPetwakeGet`、`__xhPetwakeBridgeOk` 与 `__xhPetwakeBase()`（返回当前桥地址，供菜单样式注入拼字体 URL）。
  - `toolbox_menu.js`（新增，渲染端，2027-01-02 菜单五项改版后）：包裹 `window.Menu2`（用 `defineProperty` 拦截赋值，挂载瞬间包 `init` / `onMsg`），把主菜单 `find/act/hand/morph` 改写为「文件 / 快速识别屏幕 / 快捷计时 / 快捷抽号」（`LABELS = { find:'文件', act:'快速识别屏幕', hand:'快捷计时', morph:'快捷抽号' }`），并**删除 `next/hint/keys/dot/dis/off/sub`**——即使桌宠内关闭了找文件等功能也保持彩色可点（不再灰显/禁用/带子菜单）；字号按文案长度覆盖（`act` 29px、`hand/morph` 34px、`find` 42px，均 `calc(Npx*var(--s))`）；向 `#xh-menu2` 的 Shadow DOM 注入 `<style id="aitab-menu-style">`，用 `@font-face 'Aitab Sans' / 'Aitab Archivo'` 从桥的 `/__fonts/*` 加载主界面字体（HarmonyOS Sans SC + Archivo），`.mroot` 及菜单文字全部改为 `'Aitab Sans','HarmonyOS Sans SC','Aitab Archivo','Archivo',…`；桥地址变化时重写样式，`Menu2.init/onMsg` 后 `scheduleStyle()` 重试最多 8 次。**必须同时屏蔽原功能派发**（只改文案不够）：① 包 `Menu2.init` 的 `opts.send`；② 包 `ipcRenderer.send`（menu2.js 点击最终走 `ipcRenderer.send('menu2-pick', id)`，注入晚于 `Menu2.init` 时靠这层拦住，`init` 早于注入是真实踩坑点）；③ 若 `ipcRenderer.send` 不可改写，用 `window` 捕获阶段监听 `click` 按 `composedPath()` 的 `[data-id]` 拦截 Shadow DOM 里的菜单项并手动关菜单。命中四项时**不把 `menu2-pick` 发给主进程**（仅补发 `menu-close` 同步关闭状态），改调 `window.__xhPetwakeSend('/__petwake/action', { action })`（`ACTIONS = { find:'files', act:'screen', hand:'timer', morph:'rollcall' }`）；`RAISE_ACTIONS = { files:true }`——只有「文件」额外 `POST /__petwake/raise` 拉回主窗口，其余三项（快捷抽号 / 快捷计时 / 快速识别屏幕）都不打开主界面；`sendAction` 带 250ms 去重；`petwake.js` 暴露 `__xhPetwakeSend` 并带桥未发现时的发送队列（发现后 `flushOutbox`）。
  - **需求 5 已修复（2027-01-02 晚补丁）**：桌宠拖到屏幕边缘 / hover 其他项时 `menu2.js` 会给其余菜单项加 `.mk.dim`（`.mk.dim{opacity:.62;filter:grayscale(.35)…;transform:scale(.92)}`）造成偶发变灰；`toolbox_menu.js` 注入的 `<style id="aitab-menu-style">` 追加 `.mroot .mk.dim{opacity:1 !important;filter:drop-shadow(0 3px 4px rgba(40,60,40,.22)) !important;transform:none !important}` 覆盖降级（保留 `cur` 的 1.07 放大）。无头 Edge 加载真实 `menu2.css` 实测：带 `dim` 项 `opacity=1`、`filter=基础 drop-shadow`（无 grayscale）、`transform=none`；移除注入规则对照为 `grayscale(0.35)` + 暗影。
- 工具箱侧：
  - **桌宠已随安装包 / 便携版内置**（2027-01-01）：`package.json` 的 `build.extraResources` 把项目根 `pet/`（由 `xiaohei-pet-集成版便携包-20270101.zip` 解压得到，含 xh_touch 补丁，`.gitignore` 已忽略）复制到安装目录 `resources/pet/`，并把 `reference/xiaohei-touch-patch` 复制到 `resources/pet-patch/`；`electron/petHost.mjs` 每次拉起前把 `pet-patch/xh_touch`（+ `koffi-loader`）与 `pet/resources/app.asar.unpacked/node_modules/` 增量比对覆盖，升级工具箱后自动同步补丁，无需手动 `apply-patch.mjs`。重打包含桌宠时改 `pet/` 内容即可。
  - `electron/petHost.mjs`（2027-01-02 新增）：`createPetHost({ appPath, resourcesPath, exeDir, userDataDir, env, spawnImpl, execFileImpl, restartDelay, onChange })` → `{ start, stop, restart, setEnabled, status, ensurePatch, findPetDir, findPetExe, dispose }`。查找顺序 `AITAB_PET_EXE` / `AITAB_PET_DIR` → `<resources>/pet` → `<exe 同目录>/pet` → `<appPath>/pet` → `<exe 同目录>/xiaohei-pet`；`AITAB_PET=0` 仅运行时强制关闭（不写盘）；`userData/pet-state.json` 持久化 `{ enabled }`；`stop()` 在 Windows 用 `taskkill /pid <pid> /T /F` 结束进程树，失败回退 `child.kill()`；spawn 时注入环境变量 `AITAB_PET_HOST=aitab`。
  - `server/bridges.mjs` 的 `makePetWakeHandler({ macroScript, matchTitle, onRaise, petHost })`：`/__petwake/arm | disarm | wake | state | raise | action | pet | cmd | ack`；`raise` 先调 `onRaise`（Electron 把被 × 隐藏/最小化的窗口 `show()` 出来），再 `win-macro.ps1 -Mode raise` 按标题「班级 AI 工具箱」拉前台，失败回退 `onRaise`；`action`（POST/GET，`{action}` 或 `?action=`，白名单 `PET_ACTIONS = files / screen / timer / rollcall / ai / tools`，旧值 `ai/tools` 保留兼容）写入 `state.action` 并自增 `actionSeq`/更新 `actionTs`；`cmd` GET 额外解析 `bx/by/bw/bh`（小黑贴图框）写 `state.petRect = {x,y,w,h,dpr(0.5–4),ts}`（非法/非有限忽略；旧的窗口矩形 `px/py/pw/ph` 不再采用，避免整屏窗口把浮层带到屏幕顶部），响应带 `petRect`，`handler.getPetRect()` 返回副本供主进程浮层定位；`handler.getState()` 暴露 `snapshot`；`pet`（POST `{op}` 或 `?op=`：`status/start/stop/restart/enable/disable`，调 `petHost`，无 `petHost` 的 dev/浏览器返回 `{ok:false, reason:'desktop-only'}`）；`cmd`（POST `{cmd:'say'|'ping', arg}` 入队，`say` 文本 ≤120 字、秒数 1–15，队列最多 20 条、TTL 10 秒；GET `?since=seq` 返回新指令）；`ack`（POST `{seq, ok, error}` 写 `state.cmdAck`）；`state` 快照附带 `pet`（宿主状态）、`cmdSeq`、`cmdAck`、`petRect`；`/__petwake/*` 统一带 CORS 头并应答 `OPTIONS`（桌宠从 `file://` fetch）。
  - `makeFontHandler({ roots })`（2027-01-02 新增，同文件导出）：`GET /__fonts/<name>` 白名单伺服主界面字体（`Archivo-Variable.woff2` / `HarmonyOS_Sans.woff2` / `HarmonyOS_Sans_SC.woff2`，`font/woff2`、CORS `*`、`Cache-Control: public, max-age=86400`、`OPTIONS 204`、非白名单 404）；先按原文件名在 `roots` 里找，再找 `<base>-<hash>.woff2` 构建产物；挂在 `vite.config.js`（`aitab-fonts`，roots = `src/assets/fonts` + `dist/assets`）与 `electron/main.mjs`（`dist/assets` + `appPath/src/assets/fonts`），供桌宠菜单与浮层跨源加载同一套字体。
  - `electron/main.mjs`：`initPetHost()` 创建单例（`onChange` 推送 `aitab-pet-changed` 给渲染端），`startServer` 把 `petHost` 传给 `makePetWakeHandler`；`whenReady` 在 `createWindow(port)` 后 `initPetHost().start()`；`before-quit` 调 `petHost.dispose()`；IPC `aitab-pet-status` / `aitab-pet-control`（preload 暴露 `window.aitab.petStatus / petControl / onPetChanged`）。
  - 前端：`src/services/petSleep.js` + `PetSleep.vue` 息屏层（`requestFullscreen` 必须在用户手势内先调用），设置页「息屏 · 小黑唤醒」；`src/services/petBridge.js` 增加 `getPetStatus / petControl / petSay / onPetChanged`（桌面版优先走 preload，浏览器/开发版走 HTTP 桥）。
- 实测（2027-01-01）：5173 与运行中的 Electron 5199 都能自动发现；armed 点击 → `wakeTs` 更新；Edge 全屏前台时桌宠保持可见，点击 → `raise` 成功拉回标题含「班级 AI 工具箱」的窗口；拖动不触发；`state.json` 的 `showInFullscreen` 未被改写。
- 注意：桌宠自动更新/重装可能覆盖 `xh_touch` 补丁，升级后重跑 `apply-patch.mjs`；独占全屏游戏仍无法覆盖；全屏声音仍按桌宠自己的设置。

### 8. 班级值日 `ClassDutyTool.vue` + `DutyCard.vue` + `useClassDuty.js`（2027-01-01，移植自 `class-duty-app/`）
- 原软件是独立 Electron 小应用「班级卫生轮值」，现整体做进工具箱（id `class-duty`，分类「班级管理」）并提供主页小组件 `duty`。`class-duty-app/` 目录只读保留，不要再启动或修改它。
- 规则：按考号排列（非学号表），默认考号 1–42 排除 25（共 41 人），每组 4 人；剩余不超过「每组人数 + 1」时并入最后一组（41 = 9×4 + 5，共 10 组）。每天自动前进一组（`lastDate !== 今天` 时 `(currentGroup + 1) % groupCount`，首次为第 1 组）；每组前 2 人「擦黑板」，其余「公区」；最后一组提示「* 最后一组 N 人，避免乱号」，当前组首人是 26 号时提示「* 考号 25 已跳过，下一组直接从 26 开始」。
- 数据：轮换沿用原软件 localStorage 键 `class_duty_data_v2`（`{ currentGroup, lastDate }`，0 起组号，与原软件互通）；名单与分组设置单独存 `aitab-class-duty-settings-v1`（`minId / maxId / exclude / groupSize / names`，姓名每行「考号 姓名」）。模块级单例响应式状态 + `storage` 事件跨标签页同步，每 30 秒检查跨天。
- 工具页 `ClassDutyTool.vue`：顶部 6×2 预览卡片（与主页同一 `DutyCard`）、今日轮换（日期、组号、前进一组 / 后退一组 / 重置轮换带确认弹窗）、全部轮值小组列表（今日高亮）、名单与分组设置（起始/结束/排除考号、每组人数、姓名 textarea，失焦生效，恢复默认名单，前往主页查看小组件）。
- 主页小组件：`HomeView.vue` 注册 `WIDGET_REG.duty`（3×2，默认位 `x:0, y:2`），模板 `.w-duty` 包 `DutyCard`，编辑态隐藏 `.du-group` / `.du-go` 给编辑条与缩放手柄让位；点击卡片 `requestTool('class-duty')` + 跳工具页。尺寸 2/3/4/6 列 × 1/2/3 行全部实测无溢出；4/6 列与 1 行时擦黑板 / 公区横排并加竖发丝线。
- 图标：`Icon.vue` 新增语义名 `duty`（`bi-calendar-check-fill`）、`eraser`（`bi-eraser-fill`）。

### 9. 考试日程 `ExamTool.vue` + `ExamCard.vue` + `useExamSchedule.js`（2027-01-02）
- 工具（id `exam-schedule`，分类「班级管理」，tag「主页组件」）与主页小组件 `exam` 共享状态（localStorage `aitab-exam-schedule-v1`）：`[{ id, name, subjects:[{ id, name, date:'YYYY-MM-DD', start:'HH:MM', end? }] }]`。
- `useExamSchedule.js` 模块级单例响应式 + 30s tick：`subjectStart/subjectEnd`（end 空默认 120 分钟且须 > start）、`subjectStatus`（upcoming / ongoing / done）、`daysUntil/daysLabel`（今天 / 明天 / N 天后）、`fmtDate`（1月10日 周六）、`fmtTime`、`addExam / removeExam / renameExam / addSubject`（默认开始时间 = 下一个整点）/`removeSubject / updateSubject`，computed `allSubjects / upcomingSubjects / nextSubject / todaySubjects / totalSubjectCount`。
- 工具页 `ExamTool.vue`：概要卡（下一场：场次 · 科目 + 时间 + em 徽标「今天 / 进行中」）、场次卡列表（场次名 input 失焦重命名、删除）、科目行（科目 / 日期 / 开始 / 结束 / 删除，按开始时间排序，已结束科目降透明度，行下方有快捷预设 chips）、「添加科目」虚线按钮、「添加考试场次」ghost 按钮、空态卡。
- **快捷预设 chips（2027-01-02 用户要求）**：每条科目行下方两组——科目时长（语文 150′ / 数学 120′ / 英语 120′ / 物理·化学·地理 75′）与便利开考时间（上午八点 08:00 / 上午九点 09:00 / 下午两点半 14:30 / 下午三点 15:00）。定义在 `useExamSchedule.js` 的 `SUBJECT_DURATION_PRESETS` / `START_TIME_PRESETS`（已导出）；`presetDurationFor(name)` 按包含匹配科目名（如「高中语文」命中 150 分钟）；**选中科目或开始时间后 `updateSubject` 会自动按预设补写结束时间**（`addMinutes` 跨午夜回卷）；`subjectEnd` 未填结束时间时也按科目预设估算（无匹配默认 120 分钟）。
- 主页小组件 `ExamCard.vue`（仿 `DutyCard` 结构）：`ex-top`（icon calendar-check + 「考试日程」+ 状态 chip）、`ex-body`（空态两态 / `ex-next` 大数字剩余天数或「今天」+ 科目名 + 场次与时间；cols≥4 && rows≥2 时列后续 2 科）、`ex-foot`（今日短日期 + 共 N 科 + chevron）；完整 2/3/4/6 列 × 1/2/3 行适配（2 列隐藏场次名、1 行隐藏 foot），Swiss 扁平样式。
- `HomeView.vue` 注册 `WIDGET_REG.exam`（3×2 @ (3,2)）、`DEFAULT_ORDER` 加 `exam`（排在 duty 后），旧布局迁移自动补位；点击卡片 `requestTool('exam-schedule')` + 跳工具页。

### 10. 桌宠放射菜单接入工具箱 + 快捷点名悬浮框 + 抽号排行榜（2027-01-02）
- **桌宠菜单（2027-01-02 晚已改版，见 §五.12）**：`reference/xiaohei-touch-patch/xh_touch/toolbox_menu.js`（详见 §五.7）把放射菜单四项改为「文件 / 快速识别屏幕 / 快捷计时 / 快捷抽号」（id 仍沿用 `find/act/hand/morph`，图标不变），其余项（更多 / 嘿咻 / 躲起来）保持原样；改完 `reference/xiaohei-touch-patch/xh_touch/` 后必须重跑 `node reference/xiaohei-touch-patch/apply-patch.mjs pet` 同步到内置 `pet/`。
- **动作通道**：桌宠 → `POST /__petwake/action` → 工具箱 `src/services/petBridge.js` 的 `startPetActionPolling(onAction)`（600ms 轮询 `/__petwake/state`，首次只记基线 `actionSeq`，避免刷新重放）→ `App.vue` 的 `onPetAction`：`files` 取消关闭/最小化并 `navigate('files')`（打开主界面）；`rollcall` 调 `useRollCall().pickRandom(1)`（不打开主窗口）；`timer` 调 `openOverlay('timer')`（失败回退 `requestTool('timer'); navigate('tools')`）；`screen` 调 `openOverlay('screen')`（失败回退 `navigate('ai')`）；旧值 `ai/tools` 保留兼容。
- **快捷点名悬浮框**：`src/components/RollCallFlash.vue`（App.vue 顶层 `<RollCallFlash :flash="rollFlash" />`，Teleport 到 body，`position:fixed` 居中、`pointer-events:none`、`z-index:9999`）：大字显示 `N 号`（非「只抽学号」模式时显示姓名 + 小字 `N 号`），下方小字「第 N 次抽中 · 概率 X%」；「第 N 次」= 该学号累计被抽中次数（`pickCounts[num]`），「概率」= 该次数 / 累计抽中总次数（与点名工具「学号统计」同一口径，`totalDraws`）；5 秒后自动隐藏；卡片纸面底与墨线边框均 80% 不透明（`color-mix(... 80%, transparent)`），文字保持 100% 不透明，Swiss 扁平（无阴影 / 无渐变）。**桌面版（2027-01-02 起）不再在软件窗口内显示**：`App.vue` 的 `showRollFlash(payload)` 构造 `{ts,num,name,showName,count,pct}` 交给主进程 `window.aitab.showRollFlash(payload)`，由屏幕正中独立浮层 `RollCallOverlay.vue` 显示（无需打开软件）；浏览器/开发版回退原 `rollFlash`。
- **抽号排行榜**：`src/components/RollCallRankCard.vue` + `HomeView.vue` 注册 `WIDGET_REG.rank`（标题「抽号排行榜」，icon `trophy-fill`，默认 3×2 @ (0,4)）、`DEFAULT_ORDER` 追加 `rank`（旧布局自动补到下方空位）；数据源 `useRollCall().statsRows` 过滤 `count > 0` 按 `count` 降序、同次数按学号升序，显示名次、学号 / 姓名、次数、占比条（相对榜首），空态提示「还没有抽号记录」；点击 `requestTool('roll-call')` + 跳工具页；2/3/4/6 列 × 1/2/3 行适配。

### 11. 桌宠深度融合（新分支 `feature/pet-integration`，2027-01-02）
- **分支**：用户要求「把桌宠一起集合进软件里，深度融合，做一个新分支」→ 从 `refactor/swiss-ios` 切出 `feature/pet-integration`；按约定**不提交、不推送**，改动保留在工作区。
- **宿主托管**：新增 `electron/petHost.mjs`（详见 §五.7），`main.mjs` 的 `startPet/stopPet/findPetExe` 已移除并改用 `createPetHost`；启动前自动同步 `pet-patch` 注入脚本；退出时 `taskkill /T /F` 结束进程树；`userData/pet-state.json` 保存「随工具箱启动」。
- **控制总线**：`/__petwake/pet`（启停/重启/开关/状态）、`/__petwake/cmd`（`say` / `ping` 队列，TTL 10s）、`/__petwake/ack`（回执），桌宠端由 `xh_touch/pet_control.js` 轮询执行 `Bubble.say`；旧端点全部保留。
- **前端联动**：
  - 设置页「通用设置」新增「桌宠 · 小黑」卡片（`src/views/SettingsView.vue` `.pet-card`）：状态 pill（运行中 · PID / 需桌面版托管 / 未检测到桌宠 / 已关闭自启 / 已被环境变量关闭）、「随工具箱启动」开关（桌面版调 `petControl('enable'|'disable')`）、「点名结果播报」开关（`settings.general.petSayRollCall`，默认 true）、气泡输入 + 「让它说句话」（`petSay` → `/__petwake/cmd`）、「重新召唤小黑」（restart）、「让它休息」（stop）；每 3s 刷新 + `onPetChanged` 实时刷新。
  - 随机点名播报：`App.vue` 的 `quickRollCall()` 与 `toolBus.js` 的 `roll_call` 在抽中后 `petSay('抽到 …', {seconds:5})`（受 `petSayRollCall` 开关控制）。
  - AI 工具：`toolBus.js` 新增 `pet_say`（`text` / `seconds`），执行 `petSay` 并返回 `card:{type:'pet-say'}`；`ToolRunCard.vue` 增加 `.pet-say-card` 展示「小黑说：…」。
- **实测（2027-01-02）**：`node --check` 全部通过；`test-pet-host.mjs`（假 spawn/taskkill：补丁 copied=3、幂等、启停、taskkill /T /F、持久化、AITAB_PET=0、未找到）；`test-pet-bridges.mjs`（pet 各 op、desktop-only、cmd 校验/截断/轮询 since、ack、旧端点、CORS/OPTIONS）；`test-pet-control.mjs`（say/ping/未知指令/空文本、ack 回执、连续指令）；真实 `pet/` 目录 `ensurePatch` copied=0 skipped=16；无头 Edge 5173：设置页桌宠卡片渲染（需桌面版托管）、点「让它说句话」→ `cmdSeq=1` 文本正确、`POST /__petwake/action rollcall` → 悬浮框 + `cmdSeq=2` 气泡「抽到 余俊杰 40 号」、关闭播报开关后 `roll_call` 不再下发、`executeToolboxTool('pet_say')` → `cmdSeq=3`、`roll_call` → `cmdSeq=4`；`npm run build` 通过。
- 注意：未启动真实 Electron / 桌宠窗口验证（按约定）；真实桌宠气泡显示需重启桌宠后人工确认；`pet/` 已重新 `apply-patch`（含 `pet_control.js`）。
- **2027-01-02 12:33 实机问题修复（用户反馈菜单点了没反应）**：
  - 根因 1：桌宠桥发现 `PORTS=[5173, 5199..5219]` 用 `Promise.any` 抢答，本机还开着的 vite dev server（5173）抢先被连上，桌面版 5199 的 `actionSeq` 始终为 0（桌宠日志 `bridge found at http://127.0.0.1:5173`，动作全发到 5173 的 dev 桥；`/__petwake/state` 里 5173 的 `actionSeq=7` 而 5199 为 0）。修复：`petwake.js` 改为**桌面版 5199–5219 优先**（`probeDesktop()` 全失败才探测 5173），且当前连着 5173 时每 5 秒探测桌面桥、发现后自动 `bridge upgraded to` 切换并 `flushOutbox()`。
  - 根因 2：窗口被 × 隐藏 / 最小化后 Chromium 后台节流把前端 600ms 轮询拖到约 1 分钟一次（实测 12:31:26 的动作 12:32:21 才触发）。修复：`electron/main.mjs` 主窗口 `webPreferences.backgroundThrottling: false`。
  - 验证：`test-petwake-discovery.mjs`（桌面+dev 同时在→选 5199；仅 dev→5173；先连 dev 后桌面启动→自动升级；无桥不报错）；停掉遗留 dev server 后运行中的桌宠日志 `bridge lost` → `bridge found at http://127.0.0.1:5199`，`POST /__petwake/cmd {cmd:'ping'}` → `cmdAck {seq:2, ok:true}`；`POST /__petwake/action {action:'rollcall'}` → 5199 `actionSeq` 递增、无头页面 `.rcf-card` 显示「随机点名 | 22 | 号 | 第 1 次抽中 | 概率 100%」、指令队列出现 `say 抽到 22 号` 且桌宠日志 `[pet-control] say ok`、`cmdAck {seq:5, ok:true}`。
  - 已重新 `npm run dist` 打 1.0.6；已把新 `petwake.js` 同步到本机已安装 1.0.5 的 `resources/pet-patch` 与 `resources/pet/.../xh_touch`（下次启动自动生效）。

### 12. 桌宠菜单五项改版 + 屏幕浮层（快捷抽号 / 快捷计时 / 快速识别屏幕 / 文件）（2027-01-02 晚）
- **用户 5 条需求**：① 快捷抽号在屏幕正中显示号码，不打开软件；② 桌宠菜单「找文件」即使桌宠内关闭找文件也保持彩色可点、字体换主界面字体、点击打开主界面；③ 菜单「工具箱」改「快捷计时」，点击后把工具箱计时界面缩小放到小黑头顶；④ 菜单「AI」改「快速识别屏幕」，做截图样式悬浮窗调用软件内 AI，删掉主 agent 字样、闪电图标、语音图标，换软件内模型选择样式，会话保存到历史记录；⑤ 小黑拖到屏幕边缘菜单按钮偶发变灰（可点）尝试修复。
- **桌宠端**：`toolbox_menu.js` 四项新文案/动作、清除 `dis/off/sub/next/hint/keys/dot`、`@font-face` 字体注入（桥 `/__fonts/*`）、按文案长度覆盖字号、仅 `files` 额外 `raise`；`pet_control.js` 轮询带小黑贴图框 `bx/by/bw/bh/pdpr`（`Pet.x/y/headTop`）；`petwake.js` 暴露 `__xhPetwakeBase()`；`bridges.mjs` 存 `state.petRect` + `getPetRect()/getState()`、`PET_ACTIONS` 增加 `screen/timer`、新增 `makeFontHandler`；`vite.config.js` 挂 `aitab-fonts`。
- **主进程浮层**（`electron/main.mjs` + `electron/overlayLayout.mjs` 纯函数 `clampToArea / centerInArea / rightCenterInArea / abovePet / pickArea`）：
  - `OVERLAY_SPECS = { rollcall:{640,420,focusable:false,clickThrough:true}, timer:{280,136,focusable:true}, screen:{420,620,focusable:true} }`；`createOverlayWindow(name)` 无边框透明置顶 `skipTaskbar`、`backgroundThrottling:false`、`setAlwaysOnTop(true,'screen-saver')`、加载 `/?overlay=<name>`、标题 `aitab-overlay-<name>`（避免被 raise 宏误选）。
  - IPC（`preload.cjs` 暴露同名方法）：`aitab-overlay-rollflash`（光标所在屏工作区居中 → 推 `{type:'rollcall',flash}` → `showInactive` → 5.2s 后隐藏）、`aitab-overlay-open`（`timer`：若还没收到 `petRect` 先最多等 1.4s（桌宠 0.6s 上报一次），再按 `petRect` 用 `abovePet` 放到小黑头顶并每 350ms 跟随、推 `{type:'open'}`；`screen`：光标所在屏右侧居中，**先 `captureScreenJpeg()` 截屏再显示浮层**，推 `{type:'open', shot, captureError}`）、`aitab-overlay-close`、`aitab-capture-screen`、`aitab-open-main(view)`（主窗口 show/focus + `aitab-navigate`）、`showRollFlash(payload)`、`openOverlay(name)`、`closeOverlay(name)`、`captureScreen()`、`onOverlayData(cb)`、`openMain(view)`、`onNavigate(cb)`。
  - `captureScreenJpeg()`：截屏期间临时隐藏可见浮层 140ms，`desktopCapturer.getSources({types:['screen'],thumbnailSize:{tw,th}})` 按光标所在屏 `display_id` 取源，`toJPEG(90)` 返回 `{ok,dataUrl,width,height,display}`。
- **前端浮层**（`src/overlays/`）：`OverlayApp.vue` 按 `?overlay=` 分发 `RollCallOverlay / TimerOverlay / ScreenOverlay`，`overlay.css` 透明底 + 字体继承。
  - `RollCallOverlay.vue`：复用 `RollCallFlash` 卡片，`onOverlayData` 收 `{type:'rollcall',flash}` 显示 5s；无交互（点击穿透）。
  - `TimerOverlay.vue`（280×136）：顶部正计时 / 倒计时 tab + 关闭；大号等宽时间；开始/暂停/重开 + 重置；倒计时模式 1/3/5/10 分预设 chips，正计时模式提示；`configureTimer({silentFinish:true})` 静默结束（不响铃/通知），结束态由主窗口统一处理；可拖拽（`-webkit-app-region: drag`，按钮 `no-drag`）。**滑动数字调整时间（14:00 用户要求）**：`.to-time` 上按住上下拖动，每 20px = 1 分钟（上滑加、下滑减），拖动中高亮（`.dragging`）；滚轮每格 ±1 分钟；调用 `useTimer().setTimerSeconds(target)`——倒计时未开始改总时长、进行中保持已走时间不变只改剩余（滑到 0 视为到点），正计时改已走时间；`title="上下滑动数字调整时间（每次 1 分钟）"`。
  - `ScreenOverlay.vue`（420×620）：头部「快速识别屏幕」+ 状态行 + 模型按钮（`gi-effort-btn`，lightbulb + 当前档位名 + chevron，**无「主 agent」/闪电/语音图标**）+ 重新截图 + 关闭；模型面板 `.so-picker`（模型 chips、当前档位数、思考滑块/单档、在线搜索开关、「管理模型…」→ 关浮层并 `openMain('settings')`）；主体截图预览（`当前屏幕 · W×H`）+ 消息流（`formatMarkdown`）+ 本地模式提示；底部追问输入框（Enter 发送 / 发送或停止）。`captureAndSend(preShot)` 优先用主进程预截图，否则 `window.aitab.captureScreen()`；`newChat({save:false})` 后 `send(PROMPT, [{name:'屏幕截图.jpg', type:'image/jpeg', dataUrl}])`，会话在 `finally` 自动写入 `aitab-ai-conversations-v1`（历史记录）；追问续同一会话；Esc 关闭。
- **跨窗口同步**：`useTimer.js` 模块级单例 + `BroadcastChannel('aitab-timer-v1')`（`snapshotState/broadcast/applyRemote`，浮层静默结束、主窗口 `runFinishEffects` 响铃+toast+通知；初始化 `{type:'req'}` 索取状态）；`useSettings.js` 监听 `storage` 事件（浮层改模型/档位/在线搜索同步回主窗口，`syncingSettings` 防回写）；`useAiChat.js` 监听 `storage` 事件刷新会话列表。
- **实测（无头 Edge 4173 + Node，未启动真实 Electron/桌宠）**：`test-toolbox-menu3.cjs`（四项新文案/动作、dis/off/sub/next/hint 全清、style 注入两份 `@font-face` 与字号规则、仅 files raise、桥地址变化重写样式）；`test-overlay-bridges.mjs`（新动作白名单、旧动作兼容、petRect 上报/非法忽略/`getPetRect`、`/__fonts` CORS/白名单/哈希文件/OPTIONS、`overlayLayout` 纯函数）→ `OVERLAY_BRIDGES_OK`；旧 `test-toolbox-menu2.cjs / test-pet-bridges.mjs / test-pet-control.mjs / test-petwake-discovery.mjs` 全过；timer 浮层 280×136 截图正常、跨窗口同步（浮层点 5 分 → 主 `倒计时 05:00`；主广播 120s → 浮层 `01:59`；浮层暂停 → 主 `已暂停 01:59`）；screen 浮层本地模式提示、模型按钮「High」、面板「模型与思考档位（当前 4 档）/DeepSeek V3/在线搜索/思考档位 Off·Low·High·Max」、无主 agent/闪电/语音、模拟截图 → 截图预览 + 用户气泡 + AI 回复 + 会话写入 localStorage（标题/2 条消息/附件 `屏幕截图.jpg`）、追问同会话 4 条、预截图路径不重复截屏；rollcall 浮层 640×420 居中显示「随机点名 张同学 22 号 第 3 次抽中 概率 27.3%」；主界面 mock `window.aitab`：`rollcall` → `showRollFlash` 被调用且无应用内卡片、`timer/screen` → `openOverlay`、`files` → 切到文件页且主窗口未关、`onNavigate('settings')` 切设置页；`npm run build` 通过。
- **需求 5 处理（已修复）**：`menu2.js` 在任一菜单项成为当前项时给其余项加 `.mk.dim`（opacity .62 / grayscale .35 / scale .92）；补丁清除 `dis/off` 字段并在注入样式中覆盖 `.mroot .mk.dim` 恢复全彩、正常大小与基础阴影（保留 `cur` 高亮放大）；无头 Edge + 真实 `menu2.css` 计算样式实测通过（见 §五.7）。
- **版本 1.0.7**：重新 `npm run dist` 并同步已安装目录 `pet-patch/xh_touch` 与 `pet/.../xh_touch`（未提交未推送）。
- **2027-01-02 14:00 用户反馈修正**：① 计时浮层落在屏幕顶部而不是小黑头顶——实测运行中桌宠窗口是整屏透明 canvas，桥里 `petRect` 一直是 `{0,0,1920,1032}`，`abovePet` 把 y 夹到 0；改为 `pet_control.js` 上报 `Pet.x/y/headTop` 换算的贴图框 `bx/by/bw/bh`，`abovePet(area, petRect, w, h, overlapPx=12)` 底边压头顶 12px（原来是按窗口高度 18% 压入），`bridges.mjs` 忽略旧 `px..` 字段，`main.mjs` 打开计时浮层时若 `petRect` 为空最多等 1.4s、跟随 800→350ms。② 滑动数字调整时间：见上 `TimerOverlay.vue` / `useTimer.setTimerSeconds`。实测：`test-pet-control.mjs` 断言 `bx=1400&by=640&bw=200&bh=260` 与隐藏不上报、`test-overlay-bridges.mjs` 断言贴图框/旧窗口字段忽略/`abovePet` 新公式 → 全过；无头 Edge 9388：倒计时上滑 60px → `03:00`、下滑 40px → `01:00`、继续下滑夹到 `00:00`、滚轮上两格 `02:00`/下一格 `01:00`、运行中上滑 20px → `02:0x`、正计时上滑 40px → `02:00`、滚轮下 → `01:00`，截图 `timer-overlay-drag.png` 正常；已重打 1.0.7 并同步已安装目录（桌宠需重启才会用新 `pet_control.js` 上报贴图框）。

---

## 六、禁止回退清单（用户已明确删除/否定）

- 顶栏：logo、班级名、全屏按钮、品牌状态文字 `.fb-status`（`deepseek-flash 在线` 等）。
- 导航：顶部/底部横向导航；现在只用左侧竖向悬浮液态胶囊（`ios-pill-tabbar`）。
- 计时灵动岛：播放器元素（`.lc-disc` 唱片、`.lc-eq` 均衡器、`.lc-rail` 播放进度、`.lc-attribution` 等）。
- AI 顶栏：`.model-pill`、`.status-tag.local`、`.connect-btn` 及顶部模型菜单；欢迎页副标题 `.welcome-sub`。
- AI 面板：内置演示占位模型（DeepSeek V3 推荐 / DeepSeek R1 推理）与「推荐」徽标；自造档位；内置文档式自动翻页阅读器。
- 流光输入框：聚焦/输入时点亮流光；空闲/输入时显示停止方块；手绘图标。
- 文件页：存储概览 `.storage` 卡片、蓝色 `.upload-btn` 按钮及其上传图标。
- 工具：白板、随机分组、小组积分、课程表面板、分贝仪、大字广播等旧工具（课程数据仍保留供备份/AI 课表）。
- 随机点名：`Math.random()` 伪随机源。
- 开机自启计划任务 / 会弹出黑窗的启动方式。

---

## 七、开发与验证流程

1. 改前先读相关文件与现有约定，确认影响面；只做用户要求或明确必要的改动，不顺手重构、不加无关功能。
2. 改完运行 `npm run build` 确认构建通过。
3. 界面/交互改动用无头 Edge + CDP 实测（参考 `%TEMP%\cdp-*.mjs` 的临时脚本方式，脚本和截图不要放进项目；截图放 `%TEMP%\aitab-shots\`；收集 console error；需要真实点击时用 `Input.dispatchMouseEvent`）。
4. 项目自带 `scripts/` 测试脚本（`e2e-check.mjs`、`ui-audit.mjs`、`start-test-env.ps1`，默认 `APP_URL=http://127.0.0.1:5188`、`CDP_PORT=9333`，可用环境变量覆盖）；访问 `/?motion=1` 可查看 24 个动效组件。
5. 测试 AI 相关功能不要调用用户真实 API：用模拟 `/models` 响应、拦截请求或全新无 Key 配置。
6. 向用户汇报：中文、简洁、列出改动要点 + 实测关键数据（尺寸/文本/状态/零报错等）+ 相关文件链接。

---

## 八、Electron 桌面版打包（2027-01-01）

- 形态：Electron 33 + electron-builder 25，产品名「班级AI工具箱」，产物在 `release/`（已 gitignore）：NSIS 安装包、portable 单文件便携版、win-unpacked 免安装目录。
- 架构：`server/bridges.mjs` 是共享桥接层（aiRelay / autopager / petWake / fsBridge 四个 connect 风格 handler 工厂 + `parseEnvLocal`）；`vite.config.js` 把它们包成插件（dev/preview 双挂载），`electron/main.mjs` 挂到内置 http 服务器（127.0.0.1，端口从 5199 起自动找空闲）。**改桥接逻辑只改 bridges.mjs，两侧同步生效；不要在 vite.config.js 或 main.mjs 里单独改端点逻辑。**
- 凭据：打包产物**不含** `.env.local`（密钥不进产物）。Electron 版运行时按顺序读：环境变量 → exe 同目录 `.env.local` → `app.getAppPath()` 下 → `%APPDATA%\班级AI工具箱\.env.local`，经 `/__dev_credentials` 注入；没有则天气走设置页配置/降级 Open-Meteo。
- 窗口（**桌面悬浮窗形态**，2027-01-01 用户明确）：无边框 + 透明背景（`frame:false, transparent:true, hasShadow:false, resizable:false`），**640×853 面板本体即悬浮窗**，尺寸 = 面板 + 40px 透明边距（与渲染端 `calcFit` 的 FIT_MARGIN=40 对齐，1080p 下约 760×1000 / 面板 720×960），贴桌面右侧；**不要改成普通有框窗口或启动最大化**。窗口标题固定「班级 AI 工具箱」（`page-title-updated` 被 preventDefault），与 `win-macro.ps1` raise 的匹配标题一致，已实测 FindWindowW 命中 proc=`班级AI工具箱`。**悬浮窗拖动（2027-01-02）**：渲染端 pointer 事件 + IPC 实现（`.window-stage` 有 `transform scale`，不使用 `-webkit-app-region: drag`，CSS 全部 `no-drag`）；拖拽区 = 顶栏整条（空白区 + 品牌胶囊，`.shell-actions` 及内部按钮 / 开关除外）+ 最小化后的 `.dock-capsule`（「展开」按钮除外）；位移 ≥4px 才算拖动，拖动中 `html.is-dragging`（全局 `grabbing` 光标 + 禁止选中），拖动后吞掉紧随的 click（品牌胶囊 / 桌面胶囊在阈值内仍可点击导航 / 展开）。逻辑在 `src/composables/useWindowDrag.js`。窗口位置存 `userData/window-state.json`（`{x,y}`），启动时校验（水平至少 160px 可见、顶边不越过工作区顶、底部至少 60px 可见）否则回到默认贴右位置，`moved` 250ms 防抖写回、关闭前再写一次。新 IPC：`aitab-window-get-position` / `aitab-window-set-position`，preload 新方法 `getWindowPosition()` / `moveWindow(x, y)`；× 关闭 → IPC 隐藏窗口（进程保留），双击桌面快捷方式触发 second-instance 唤回并发 `aitab-reopened` 让面板恢复。渲染端经 `electron/preload.cjs`（**沙箱 preload 必须 CJS，.mjs 会静默失效**）暴露 `window.aitab = { desktop, closeWindow(), onReopened(), getWindowPosition(), moveWindow() }`，App.vue 据此挂 `html.has-os-float` + `.desktop.is-os-float`（背景透明、隐藏 desktop-hint）。window.open 全部拦截、站外 URL 交系统浏览器。
- package.json：`main: electron/main.mjs`；**所有依赖都在 devDependencies（dependencies 为空）**——前端被 vite 全量打进 dist，electron-builder 不再额外打包 node_modules；`files` 只含 dist/electron/server/tools/win-macro.ps1；`asar: false`（PowerShell 要能直接读到 asar 外的 win-macro.ps1）。构建产物用 `npm run dist`（=build+electron-builder）或 `npm run app`（本地跑 Electron 版）。
- 实测坑：
  - **WorkBuddy/自动化 shell 环境里 `ELECTRON_RUN_AS_NODE=1` 常驻**：直接 `npx electron .` / 运行 exe 会以纯 Node 模式启动（报 ESM `cjsPreparseModuleExports` 或 `bad option: --enable-logging` 后闪退）。必须 `env -u ELECTRON_RUN_AS_NODE` 再启动，否则误判为代码问题。
  - electron-builder 解压 winCodeSign 缓存时因 darwin 符号链接无特权失败并无限重试：把解压出的目录完整拷一份为 `Cache/winCodeSign/winCodeSign-2.6.0` 即跳过（两个 dylib 符号链接对 Windows 打包无用）。
  - 下载二进制走镜像：`ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`、`ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`；npm 用 `--registry=https://registry.npmmirror.com`。
  - 已验证：打包版（win-unpacked 真 exe）页面 200、四桥全通、raise 拉回前台成功；`release/` 不进 git。
