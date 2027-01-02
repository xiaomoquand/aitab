# 班级 AI 工具箱（课堂大屏版）

面向教室大屏（1920×1080 投影 / 触控一体机）的 AI 驱动班级工具箱。Vue 3 + Vite 构建，界面以液态玻璃（Liquid Glass）风格设计，支持窗口内等比缩放与整屏全屏投屏。

> 📖 **完整功能、设计说明与 Git 拉取更新指南**：[docs/软件说明.md](docs/软件说明.md)

## 运行

```bash
npm install
npm run dev      # 启动开发服务器（内置 /__ai_relay 跨域转发与 /__dev_credentials 开发凭据注入）
npm run build    # 生产构建
npm run preview  # 预览构建产物（同样支持 /__ai_relay 转发）
```

## 一、AI 功能接入（设置 → AI 大模型服务）

支持所有 **OpenAI 兼容接口**（`/chat/completions`、`/models`），内置预设：
- **DeepSeek**：`deepseek-chat`（V3）、`deepseek-reasoner`（R1 推理）
- **智谱 GLM**（含官方免费模型）：`glm-4-flash`（文本免费）、`glm-4v-flash`（视觉识图免费）
- **Kimi（月之暗面）**、**通义千问（阿里云百炼）**、**硅基流动 SiliconFlow**、**OpenAI**、**Our Free Model（本机，`http://127.0.0.1:18900/v1`）**、**本地 Ollama（免 Key）**、**自定义接口**

特性：
- **真实 SSE 流式输出**：逐字渲染、支持随时「停止生成」、重新生成。
- **Function Calling 工具调用**：大模型可直接操作大屏——启动/暂停/重置计时、随机点名、打开工具、切换深浅色主题、切换页面、查询实时天气与课程表。工具执行后自动携带 `role: 'tool'` 结果进行二次对话生成自然回复，并在消息气泡内展示可交互的执行卡片。
- **多模态与文档**：AI 页支持拍照 / 相册图片（自动压缩到 1280px）以及 `.txt` / `.md` / `.docx`（mammoth 解析）等文档附件；文件管理页的「问 AI」可直接把文件内容或图片发给 AI 总结。
- **跨域自动回退**：优先浏览器直连模型服务；若服务商不允许浏览器 CORS，会自动回退到同源 Vite 中间件 `/__ai_relay` 实时透传流。
- **跨页不中断**：AI 会话状态保存在全局单例 `useAiChat` 中，切换主页、计时器页面时后台继续生成。历史会话自动持久化在 localStorage。
- **未配置 Key 时的本地智能引擎**：开箱即用，支持自然语言控制计时（如“帮我倒计时5分钟”“打开计时器”）、点名、深色模式、切换页面、查天气课表、总结上传的文本资料。填入 API Key 后自动切换为在线大模型。

> 密钥保存在本机浏览器 `localStorage`（`aitab-settings-v1`），不会上传到第三方。使用本地 Ollama 时若直连报跨域，系统也会自动尝试本地转发。

## 二、工具箱（7 个课堂工具）

1. **随机点名**：默认 45 人可编辑名单（支持批量粘贴导入、增删），不重复抽取、1/2/3/5 人连抽、滚动音效与全屏大屏展示。删除学生后会自动重排学号；随机源为系统加密熵池混合外部物理噪声（random.org 大气噪声等，经本机桥接获取，不可用时自动退回），统计行显示当前随机源与抽中排行榜。
2. **课堂计时器**：正计时 / 倒计时、预设快捷时长、全屏圆环大字；全局单例后台走时，工具内灵动进度岛同步显示，到点自动响铃、弹窗并可推送系统通知。
3. **自动翻页**：按设定节拍向当前焦点窗口（Word / WPS / 浏览器等）发送滚轮翻页，配极简悬浮控制窗，适合投影朗读（桌面本地启动时可用）。
4. **倒数日**：倒计时到指定日期，支持事件名称与快捷选项，可在主页显示小组件。
5. **班级值日**：按考号轮换值日小组（前 2 人擦黑板，其余公区），每天自动换组，可在主页显示小组件。
6. **考试日程**：填写考试场次与各科时间，自动标记今天 / 明天 / N 天后 / 进行中，可在主页显示小组件。
7. **天气实况**：查看全部气象数据：实况、逐小时与 10 天预报、空气质量、生活指数与天气预警。

其中点名、计时器支持全屏展示，按 `ESC` 退出全屏。

> 早期版本的白板、随机分组、小组积分、课程表面板、分贝仪、大字广播已从工具箱移除，AI 也不再承诺打开它们；课程数据仍保留（主页顶部显示当前/下一节课，设置页备份仍会导出课表与积分）。

## 三、文件管理（真实本地资料库）

- 基于 **IndexedDB** 存储真实文件 Blob，刷新不丢失；支持点击上传与拖拽上传、新建文件夹、重命名、移动、删除、收藏、全文搜索。
- **真实预览**：图片（含全屏查看大图）、视频、音频播放、PDF 内嵌预览、文本/Markdown/CSV 与 `.docx` 文字提取预览。
- 存储占用按真实文件字节统计，下载与分享均针对真实文件执行。

## 四、主页与设置

- **主页**：实时天气（默认接入和风天气 QWeather，凭据未配置或请求失败时自动降级到 Open-Meteo 免费源，并在城市名下提示降级原因；支持 GeoAPI 城市/区县搜索与浏览器定位）、天气来源归因链接、当前/下一节课提示、可点击直接提问的 AI 快捷指令、自定义拖拽网格布局（localStorage 持久化）。
- **设置**：AI 接口配置与「测试连接」/「获取模型」、深浅色主题持久化、界面缩放、课堂音效 / 自动语音朗读 / 系统通知权限 / 减弱动效开关、浏览器全屏与「悬浮置顶小窗」（Document Picture-in-Picture）、真实存储占用与缓存清理、班级数据 JSON 备份导出/导入。

## 五、和风天气 QWeather 接口配置（设置 → 天气接口）

严格按官方文档（https://dev.qweather.com/docs/start/ 及其子页）实现，代码位于 `src/services/weather.js`：

1. 前往 [和风天气控制台](https://console.qweather.com) 创建项目与凭据。
2. 在「控制台 → 设置」复制你的专属 **API Host**（如 `https://xxxx.qweatherapi.com`），填入设置页。旧公共地址（devapi/api.qweather.com）官方已公告逐步停用，本应用不使用。
3. 选择认证方式（两者严格不混用）：
   - **API Key**：将控制台创建的 API KEY 填入即可，请求通过请求头 `X-QW-Api-Key: <key>` 发送。
   - **JWT（文档推荐）**：填入凭据 ID（`kid`）、开发者 ID（`iss`，Q 开头 10 位）和项目 ID（`sub`）以及 Ed25519 私钥（PKCS#8 PEM）。设置页支持**一键在浏览器本地生成 Ed25519 密钥对**，复制自动生成的公钥到控制台「添加 JWT 凭据」即可。JWT 使用 EdDSA 签名：Header 仅 `alg`/`kid`（无 `typ`），Payload 仅 `iss`/`sub`/`iat`（提前 30 秒）/`exp`（30 分钟有效期，内存缓存复用），通过 `Authorization: Bearer <token>` 发送。
4. 使用的接口路径（新版规范）：
   - 城市搜索/经纬度反查：`GET /geo/v2/city/lookup`
   - 实时天气：`GET /weather/v1/current/{lat}/{lon}`（经纬度保留两位小数，湿度 0~1 自动换算为百分比，风速单位 m/s，风级一并提供给 AI）
   - 每日预报：`GET /weather/v1/daily/{lat}/{lon}?days=3`（用于最高/最低温度）
   - 工具箱「天气实况」额外拉取 10 天预报、168 小时预报、空气质量、生活指数与天气预警
5. 其他细节：
   - 请求优先浏览器直连，若和风接口限制跨域(CORS)会自动回退到同源 Vite 代理 `/__ai_relay` 转发；局域网 IP（非安全上下文）下 JWT 签名也会自动回退到本地 Node 签名。
   - 401 / 403（额度不足、API Host 错误、安全限制等）/ 400 / 429 错误均按官方错误码文档给出中文诊断提示，点击主页「测试天气接口」可一键自检。
   - 遵循许可规范：仅缓存天气数据 10 分钟，不持久化缓存 GeoAPI 地理数据，主页和城市弹窗展示可点击的官方归因链接（`metadata.attributions`）。
   - 带时区标识的时间串（预警发布/解除时间等）会换算到本机时区显示，不再按 UTC 原样输出。

### 凭据存放（密钥不进源码、不进构建产物）

- 源码里**不再硬编码**任何 API Host / Key，`src/composables/useSettings.js` 的默认值为空。
- **开发期**：把凭据写进 `.env.local`（已被 `.gitignore` 的 `*.local` 忽略）：

  ```ini
  QWEATHER_API_HOST=https://xxxx.qweatherapi.com
  QWEATHER_API_KEY=你的 API KEY
  ```

  `vite dev` 会通过 `vite.config.js` 里的 `devCredentialsPlugin`（`apply: 'serve'`）在同源端点 `/__dev_credentials` 提供给前端，首次启动时自动填入设置（每个浏览器只注入一次，之后以设置页手工填写为准）。
- **生产构建**：`import.meta.env.DEV` 为 false，注入逻辑整段被摇掉，`dist/` 里不含任何密钥；正式使用请在「设置 → 天气接口」填写自己的凭据，未填写时自动使用 Open-Meteo。

## 六、动效组件库接入

界面动效全部来自 `src/motion/` 下的组件库，**按库内源码原样接入**，只做文档允许的适配（换文案 / 图标、覆盖 `--color-*` 变量、调用挂在根节点上的实例 API）：

- `src/motion/library.js`：24 个组件的 HTML 本体与实例脚本，原样保存。
- `src/motion/motion.css`：24 段组件 CSS 原样拼接，保留各自的「改写自 …」版权注释。
- `src/motion/theme.css`：把库的 `--color-*` 变量接到工程设计令牌，深色跟随 `data-theme`。
- `src/motion/initMotionComp.js`：单实例作用域初始化器（把脚本里的 `document.querySelectorAll('.c-xxx')` 换成 `;[__root]`），并在初始化期间接管定时器 / rAF / 事件监听，卸载时统一清理。
- `src/motion/MotionComp.vue`：通用包装器，支持文案/属性/图标补丁、CSS 变量覆盖、缩放、事件转发与实例 API 调用。
- 开发核对页：访问 `/?motion=1` 可一次看到全部 24 个组件。

## 七、自动化端到端验证（可选）

项目附带了基于无头 Edge + Chrome DevTools Protocol（无需额外安装依赖）的端到端脚本：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start-test-env.ps1
node scripts/e2e-check.mjs   # 6 大场景：实时天气、本地AI控屏、工具箱3工具、文件上传与AI总结、设置、远端SSE+Function Calling与CORS回退
node scripts/ui-audit.mjs    # 页面横向溢出检查、深浅色切换、历史刷新恢复、跨页AI指令、工具逐一交互、最小化胶囊
```

两个脚本都支持 `APP_URL` / `CDP_PORT` 环境变量（默认 `http://127.0.0.1:5188` 与 `9333`），需要先有一个带 `--remote-debugging-port` 的无头 Edge 打开应用页面。
