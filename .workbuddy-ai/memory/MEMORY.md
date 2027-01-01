# 项目长期记忆 · 班级 AI 工具箱（aitab）

## 设计语言约定（2027-01-01）
- 后续修改 / 新增若无用户特别要求，默认按 **Swiss × iOS 18 v2**（规范目录 `C:/ai project/swiss-ios-ui`，令牌 `assets/swiss-ios.css`，检查器 `python scripts/check_ui.py <路径>`，ERROR 需清零）。
- 核心：五个零（阴影 / 渐变 / 模糊 / 3D / 装饰）；OKLCH 有色中性；单一强调色；Archivo 优先（栈内含 HarmonyOS Sans SC）；44px 命中区；八态交互；动效只动 transform/opacity，禁回弹。
- **明确保留不改（用户要求）**：左侧竖向悬浮液态导航（`ios-pill-tabbar`）与 Motion Studio 组件库（`src/motion/`，流光输入框、思考滑块等）。
- 设计上下文见项目根 `.impeccable.md`；用户是**师生双用户**（非只给老师，学生也会自用、上课不常打开），参考组件库：aceternity / reactbits / uiverse / animejs / motionsites / showreel / kolejain。
- 字体：Archivo 已本地自托管（`src/assets/fonts/Archivo-Variable.woff2`，`base.css` 的 `@font-face`，`--font-sans` 西文优先 + 中文 HarmonyOS Sans SC），不走 Google。
- 既有页面不主动整站推翻，用户点名的页面 / 组件才迁移。

## 其它
- 运行环境：`C:/ai project/aitab`，Windows + Git Bash；`npm run dev`（5173）需后台隐藏启动。
- 图标只用 Bootstrap Icons（`Icon.vue`），禁止手绘 SVG；天气图标 MultiWeather。
- 小黑桌宠（悬浮球）集成说明见 `reference/小黑桌宠修改版-软件与AI集成说明.md`。
- 班级值日：`class-duty-app/` 是原独立小应用（只读保留）；工具箱内为 `class-duty` 工具 + 主页 `duty` 小组件，逻辑在 `useClassDuty.js`，轮换键沿用 `class_duty_data_v2`。
