<template>
  <div class="so-root" @keydown.esc="onEsc">
    <div class="so-card">
      <header class="so-head">
        <div class="so-head-l">
          <span class="so-badge" aria-hidden="true"><Icon name="image" :size="13" /></span>
          <div class="so-titles">
            <b>快速识别屏幕</b>
            <span>{{ statusLine }}</span>
          </div>
        </div>
        <div class="so-head-r no-drag">
          <button
            type="button"
            class="gi-effort-btn"
            :class="{ open: pickerOpen }"
            :title="`模型：${currentModelName} · 思考档位：${effortMeta.name}`"
            @click="pickerOpen = !pickerOpen"
          >
            <Icon name="lightbulb" :size="12" />
            <em :style="{ color: effortMeta.color }">{{ effortMeta.name }}</em>
            <Icon name="chevron-down" :size="11" />
          </button>
          <button type="button" class="so-iconbtn" title="重新截图识别" aria-label="重新截图识别" @click="recapture">
            <Icon name="refresh" :size="14" />
          </button>
          <button type="button" class="so-iconbtn" title="关闭" aria-label="关闭" @click="close">
            <Icon name="x" :size="15" />
          </button>
        </div>
      </header>

      <div v-if="pickerOpen" class="so-picker-wrap">
        <div class="so-picker-back" @click="pickerOpen = false" />
        <div class="so-picker">
          <div class="eff-cap">
            <span class="eff-cap-title">模型与思考档位（当前 {{ effortLevels.length }} 档）</span>
            <button type="button" class="eff-manage" @click="manageModels">管理模型…</button>
          </div>
          <div class="eff-section">
            <div class="eff-label">选择模型</div>
            <div class="eff-models">
              <button
                v-for="m in assistantModelOptions"
                :key="m.id"
                type="button"
                class="eff-model-chip"
                :class="{ selected: settings.ai.model === m.id }"
                @click="selectModelInline(m)"
              >
                <span class="eff-model-name">{{ m.name }}</span>
                <span v-if="m.badge" class="model-badge" :class="badgeClass(m)">{{ m.badge }}</span>
                <span class="eff-model-tier" :title="`上游可用思考档位：${effortTierCount(m)} 档`">{{ effortTierCount(m) }}档</span>
                <Icon v-if="settings.ai.model === m.id" name="check" :size="12" color="var(--accent)" />
              </button>
              <div v-if="!assistantModelOptions.length" class="menu-empty">
                {{ modelOptions.length ? '未勾选模型，请到设置中勾选要在 AI 助手显示的模型' : '暂无预设模型，请到设置中配置' }}
              </div>
            </div>
          </div>
          <div class="eff-sep" />
          <div class="eff-section eff-bottom">
            <button
              type="button"
              class="ws-toggle"
              :class="{ on: settings.ai.webSearch }"
              role="checkbox"
              :aria-checked="!!settings.ai.webSearch"
              :title="settings.ai.webSearch ? '在线搜索已开启：AI 可联网检索最新资料' : '开启在线搜索：AI 可联网检索最新资料'"
              @click="toggleWebSearch"
            >
              <span class="ws-box" aria-hidden="true">
                <Icon v-if="settings.ai.webSearch" name="check" :size="11" :stroke="2.6" />
              </span>
              <span class="ws-text">
                <span class="ws-title">在线搜索</span>
                <span class="ws-desc">联网查最新资料</span>
              </span>
            </button>
            <div class="eff-section-slider">
              <div class="eff-label eff-label-row">
                <span>思考档位</span>
                <b class="eff-value" :style="{ color: effortMeta.color }">{{ effortMeta.name }}</b>
              </div>
              <ThinkingSlider v-if="effortLevels.length > 1" v-model="settings.ai.effort" :levels="effortLevels" />
              <p v-else class="effort-single">该模型仅提供固定档位「{{ effortMeta.name }}」，无需调节。</p>
            </div>
          </div>
        </div>
      </div>

      <div ref="scrollEl" class="so-body">
        <div v-if="capturing" class="so-state">
          <span class="so-dot" aria-hidden="true"></span>正在截取屏幕…
        </div>
        <template v-else>
          <div v-if="shot" class="so-shot">
            <img :src="shot.dataUrl" alt="当前屏幕截图" draggable="false" />
            <span class="so-shot-tag">当前屏幕{{ shot.width && shot.height ? ` · ${shot.width}×${shot.height}` : '' }}</span>
          </div>

          <div v-if="localMode" class="so-tip">
            <Icon name="info" :size="13" />
            <span>当前为本地模式，暂不支持识图；接入支持视觉的大模型后即可识别屏幕内容。</span>
            <button type="button" class="so-link" @click="goSettings">去设置</button>
          </div>

          <div v-if="captureError" class="so-err">
            <Icon name="error" :size="13" />
            <span>{{ captureError }}</span>
            <button type="button" class="so-link" @click="captureAndSend()">重试</button>
          </div>

          <div v-for="m in shownMessages" :key="m.id" class="so-msg" :class="m.role">
            <template v-if="m.role === 'user'">
              <div class="so-user-bubble">{{ m.text }}</div>
            </template>
            <template v-else>
              <div v-if="m.error" class="so-err">
                <Icon name="error" :size="13" />
                <span>{{ m.error }}</span>
              </div>
              <div v-else-if="m.text" class="so-ai-text md-body" v-html="formatMarkdown(m.text)"></div>
              <div v-if="m.loading" class="so-typing" :class="{ small: !!m.text }">
                <i></i><i></i><i></i><span>{{ m.text ? '生成中…' : 'AI 正在识别屏幕…' }}</span>
              </div>
              <div v-else-if="m.stopped && m.text" class="so-stopped">已停止生成</div>
            </template>
          </div>

          <div v-if="!shownMessages.length && !captureError && !localMode" class="so-empty">
            点击右上角「重新截图识别」再识别一次当前屏幕。
          </div>
        </template>
      </div>

      <footer class="so-foot">
        <input
          v-model="input"
          class="so-input no-drag"
          type="text"
          placeholder="继续追问这张截图…"
          :disabled="generating || capturing"
          @keydown.enter.prevent="ask"
        />
        <button v-if="generating" type="button" class="so-send stop no-drag" title="停止生成" aria-label="停止生成" @click="stop">
          <Icon name="stop" :size="13" />
        </button>
        <button v-else type="button" class="so-send no-drag" :disabled="!canAsk" title="发送" aria-label="发送" @click="ask">
          <Icon name="send" :size="13" />
        </button>
      </footer>
    </div>
  </div>
</template>

<script setup>
/* 快速识别屏幕浮层（桌宠菜单「快速识别屏幕」）：
   - 打开即截取当前屏幕（主进程 desktopCapturer），带图发送给软件内 AI 助手（useAiChat.send）；
   - 顶部模型选择沿用 AI 页的模型与思考档位面板样式（.gi-effort-btn / .eff-models / .eff-model-chip），
     去掉原参考图里的「主 agent」字样、闪电图标与语音图标；
   - 会话由 useAiChat 自动写入 localStorage（aitab-ai-conversations-v1），主窗口通过 storage 事件同步历史记录。 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import Icon from '../components/Icon.vue'
import ThinkingSlider from '../components/ThinkingSlider.vue'
import { useSettings } from '../composables/useSettings.js'
import { useAiChat } from '../composables/useAiChat.js'
import { resolveEffortLevels, carryEffortId, effortColorAt } from '../services/efforts.js'
import { formatMarkdown } from '../utils/markdown.js'

const { settings, modelOptions, assistantModelOptions, currentModelMeta } = useSettings()
const { messages, generating, send, stopGenerate, newChat } = useAiChat()

const PROMPT = '请识别这张屏幕截图的内容，提炼可用于课堂讲解的知识点。'

const input = ref('')
const pickerOpen = ref(false)
const capturing = ref(false)
const captureError = ref('')
const shot = ref(null)
const scrollEl = ref(null)

const localMode = computed(() => !String(settings.ai.apiKey || '').trim() && settings.ai.preset !== 'ollama')
const canAsk = computed(() => !generating.value && !capturing.value && !!input.value.trim())
const shownMessages = computed(() => messages.value.filter((m) => m.role === 'user' || m.role === 'ai'))
const statusLine = computed(() => {
  if (capturing.value) return '正在截屏…'
  if (generating.value) return 'AI 正在识别屏幕…'
  if (captureError.value) return '截屏失败'
  if (localMode.value) return '本地模式 · 未接入大模型'
  return '截图已发送 · 可继续追问'
})

/* ---------- 模型与思考档位（与 AiAssistant.vue 同一套逻辑与样式） ---------- */
const effortLevels = computed(() =>
  resolveEffortLevels(
    currentModelMeta.value?.id || settings.ai.model,
    currentModelMeta.value,
    settings.ai.modelCatalog?.[settings.ai.model],
  ),
)
const effortIdx = computed(() => {
  const i = effortLevels.value.findIndex((e) => e.id === settings.ai.effort)
  return i < 0 ? 0 : i
})
const effortMeta = computed(() => {
  const list = effortLevels.value
  const base = list[effortIdx.value] || list[0] || { id: 'medium', name: '中', desc: '' }
  return { ...base, color: effortColorAt(base, effortIdx.value, list.length) }
})
function effortTierCount(model) {
  return resolveEffortLevels(model?.id, model, settings.ai.modelCatalog?.[model?.id]).length
}
watch(
  [() => settings.ai.model, effortLevels],
  () => {
    const ids = effortLevels.value.map((l) => l.id)
    if (ids.length && !ids.includes(settings.ai.effort)) {
      settings.ai.effort = carryEffortId(settings.ai.effort, effortLevels.value)
    }
  },
  { immediate: true },
)
const currentModelName = computed(() => currentModelMeta.value?.name || settings.ai.model)
function badgeClass(m) {
  if (/免费/.test(m.badge || '')) return 'free'
  if (m.vision || /视觉/.test(m.badge || '')) return 'vision'
  if (/推理|R1/.test((m.badge || '') + (m.name || ''))) return 'reason'
  return ''
}
function selectModelInline(m) {
  if (settings.ai.model === m.id) return
  settings.ai.model = m.id
}
function toggleWebSearch() {
  settings.ai.webSearch = !settings.ai.webSearch
}
function manageModels() {
  pickerOpen.value = false
  try { window.aitab?.closeOverlay?.('screen') } catch {}
  try { window.aitab?.openMain?.('settings') } catch {}
}
function goSettings() {
  manageModels()
}

/* ---------- 截屏 + 发送 ---------- */
async function captureAndSend(preShot = null) {
  if (capturing.value) return
  if (generating.value) {
    try { stopGenerate({ save: true }) } catch {}
  }
  pickerOpen.value = false
  captureError.value = ''
  shot.value = null
  input.value = ''
  newChat({ save: false })
  capturing.value = true
  try {
    // 主进程打开浮层时已提前截好屏（浮层还没露面，不会截到自己），随 open 事件带过来；
    // 「重新截图识别」没有预截图，再调 captureScreen（主进程会先临时藏起浮层再截）。
    let res = preShot && preShot.ok && preShot.dataUrl ? preShot : null
    if (!res) {
      if (!window.aitab?.captureScreen) throw new Error('仅桌面版支持截取屏幕')
      res = await window.aitab.captureScreen()
    }
    if (!res || !res.ok || !res.dataUrl) throw new Error(res?.error || '截取屏幕失败')
    shot.value = { dataUrl: res.dataUrl, width: res.width || 0, height: res.height || 0 }
    capturing.value = false
    const ok = send(PROMPT, [{ name: '屏幕截图.jpg', type: 'image/jpeg', dataUrl: res.dataUrl }])
    if (!ok) captureError.value = '发送失败，请稍后重试'
  } catch (err) {
    capturing.value = false
    captureError.value = String(err?.message || err || '截取屏幕失败')
  }
}

function recapture() {
  captureAndSend()
}
function ask() {
  const q = input.value.trim()
  if (!q || generating.value || capturing.value) return
  pickerOpen.value = false
  input.value = ''
  const ok = send(q)
  if (!ok) input.value = q
}
function stop() {
  try { stopGenerate({ save: true }) } catch {}
}
function close() {
  if (generating.value) stop()
  try { window.aitab?.closeOverlay?.('screen') } catch {}
}
function onEsc() {
  if (pickerOpen.value) {
    pickerOpen.value = false
    return
  }
  close()
}

function onOverlayData(d) {
  if (!d || d.type !== 'open') return
  captureAndSend(d.shot || null)
}

function onKeydown(e) {
  if (e.key === 'Escape') {
    if (pickerOpen.value) pickerOpen.value = false
    else close()
  }
}

/* 流式输出 / 新消息时自动滚到底部 */
watch(
  () => [messages.value.length, generating.value, messages.value[messages.value.length - 1]?.text],
  () => {
    nextTick(() => {
      const el = scrollEl.value
      if (el) el.scrollTop = el.scrollHeight
    })
  },
)

onMounted(() => {
  try { window.aitab?.onOverlayData?.(onOverlayData) } catch {}
  try { window.addEventListener('keydown', onKeydown) } catch {}
})
onBeforeUnmount(() => {
  try { window.removeEventListener('keydown', onKeydown) } catch {}
  if (generating.value) {
    try { stopGenerate({ save: true }) } catch {}
  }
})
</script>

<style scoped>
.so-root {
  width: 100%;
  height: 100%;
  font-family: var(--font-sans);
}
.so-card {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--paper);
  border: 1px solid var(--rule-strong);
  border-radius: 20px;
  overflow: hidden;
  color: var(--ink);
}
.so-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
  -webkit-app-region: drag;
}
.no-drag {
  -webkit-app-region: no-drag;
}
.so-head-l {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.so-badge {
  flex: none;
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-lg);
  background: var(--accent-soft);
  color: var(--accent-text);
}
.so-titles {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}
.so-titles b {
  font-size: 13px;
  line-height: 1.25;
  font-weight: 700;
  color: var(--ink);
  white-space: nowrap;
}
.so-titles span {
  font-size: 10.5px;
  line-height: 1.3;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.so-head-r {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
}
.so-iconbtn {
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-lg);
  color: var(--text-2);
  transition: background var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out);
}
@media (hover: hover) {
  .so-iconbtn:hover {
    background: var(--fill-1);
    color: var(--ink);
  }
}

/* 模型选择按钮与面板：沿用 AI 页 .gi-effort-btn / .eff-* 样式 */
.gi-effort-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--g1);
  height: 28px;
  padding: 0 10px;
  border-radius: var(--r-pill);
  background: var(--paper-2);
  border: 1px solid var(--rule);
  color: var(--ink-2);
  font-family: var(--font-sans, system-ui);
  font-size: var(--t-footnote);
  line-height: 1;
  font-weight: var(--fw-semibold);
  transition: background var(--dur-1) var(--ease-out-quart), border-color var(--dur-1) var(--ease-out-quart),
    color var(--dur-1) var(--ease-out-quart);
}
@media (hover: hover) {
  .gi-effort-btn:hover {
    border-color: var(--rule-strong);
    background: var(--paper-3);
    color: var(--ink);
  }
}
.gi-effort-btn.open {
  border-color: var(--rule-strong);
  background: var(--paper-3);
  color: var(--ink);
}
.gi-effort-btn em {
  font-style: normal;
  font-weight: var(--fw-bold);
}
.so-picker-wrap {
  position: absolute;
  top: 50px;
  right: 10px;
  z-index: 40;
  width: 348px;
  max-width: calc(100% - 20px);
}
.so-picker-back {
  position: fixed;
  inset: 0;
  z-index: 0;
}
.so-picker {
  position: relative;
  z-index: 1;
  max-height: 430px;
  overflow-y: auto;
  padding: var(--g1) var(--g2) var(--g2);
  border-radius: var(--r-xl);
  background: var(--paper);
  border: 1px solid var(--rule-strong);
}
.effort-pop .eff-cap,
.so-picker .eff-cap {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--g2);
  padding-bottom: var(--g1);
}
.eff-cap-title {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  color: var(--text-3);
}
.eff-manage {
  flex: none;
  padding: 4px 8px;
  border-radius: var(--r-lg);
  background: var(--fill-1);
  color: var(--text-2);
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  transition: background var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out);
}
@media (hover: hover) {
  .eff-manage:hover {
    background: var(--paper-3);
    color: var(--ink);
  }
}
.eff-section {
  padding-top: var(--gh);
}
.eff-label {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  color: var(--text-3);
  margin-bottom: var(--g2);
}
.eff-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.eff-value {
  font-size: var(--t-footnote);
  font-weight: var(--fw-bold);
}
.eff-models {
  display: flex;
  flex-wrap: wrap;
  gap: var(--g2);
  max-height: 116px;
  overflow-y: auto;
  overflow-x: hidden;
}
.eff-model-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--g1);
  max-width: 100%;
  padding: var(--g1) var(--g2);
  border-radius: var(--r-lg);
  background: var(--fill-1);
  color: var(--text-2);
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  border: 1px solid transparent;
  transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease;
}
@media (hover: hover) {
  .eff-model-chip:hover {
    background: var(--paper-3);
    color: var(--ink);
  }
}
.eff-model-chip.selected {
  background: var(--accent-soft);
  color: var(--accent-text);
  border-color: color-mix(in oklch, var(--accent) 40%, var(--paper));
}
.eff-model-tier {
  flex: none;
  padding: 0 var(--g1);
  border-radius: var(--r-pill);
  background: var(--fill-1);
  color: var(--text-3);
  font-size: var(--t-caption);
  font-weight: var(--fw-bold);
  line-height: 1.4;
  white-space: nowrap;
}
.effort-single {
  margin: var(--gh) 0 0;
  font-size: var(--t-footnote);
  line-height: 1.5;
  color: var(--text-3);
}
.eff-model-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 150px;
}
.eff-model-chip .model-badge {
  font-size: var(--t-caption);
  padding: 0 var(--g1);
}
.eff-sep {
  height: 1px;
  background: var(--line);
  margin: var(--g2) 0;
}
.model-badge {
  font-size: var(--t-caption);
  line-height: 1.4;
  font-weight: var(--fw-bold);
  padding: 0 var(--g1);
  border-radius: var(--r-pill);
  background: var(--fill-1);
  color: var(--text-2);
  flex: none;
}
.model-badge.free { background: var(--green-soft); color: var(--green-text); }
.model-badge.vision { background: var(--paper-3); color: var(--ink-2); }
.model-badge.reason { background: color-mix(in oklch, var(--orange) 18%, var(--paper)); color: var(--orange-text); }
.menu-empty {
  padding: var(--g2);
  font-size: var(--t-callout);
  line-height: var(--lh-callout);
  color: var(--text-3);
}
.eff-bottom {
  display: flex;
  align-items: center;
  gap: var(--g2);
}
.eff-section-slider {
  width: 176px;
  max-width: 100%;
  margin-left: auto;
  flex: none;
}
.ws-toggle {
  flex: 1;
  min-width: 0;
  min-height: 40px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px;
  margin-left: -4px;
  border: 0;
  border-radius: var(--r-lg);
  background: transparent;
  text-align: left;
  transition: background 0.18s ease;
}
@media (hover: hover) {
  .ws-toggle:hover {
    background: var(--fill-1);
  }
}
.ws-box {
  flex: none;
  width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-xs);
  border: 1.5px solid var(--rule-strong);
  background: var(--paper);
  color: var(--on-accent);
  transition: background 0.18s ease, border-color 0.18s ease;
}
.ws-toggle.on .ws-box {
  background: var(--accent);
  border-color: var(--accent);
}
.ws-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.ws-title {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  color: var(--text-2);
}
.ws-toggle.on .ws-title {
  color: var(--accent-text);
}
.ws-desc {
  font-size: var(--t-caption);
  line-height: 1.35;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 主体 */
.so-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.so-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px 0;
  font-size: var(--t-footnote);
  color: var(--text-3);
}
.so-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
  animation: soBlink 0.9s ease-in-out infinite;
}
@keyframes soBlink {
  0%, 100% { opacity: 0.25; }
  50% { opacity: 1; }
}
.so-shot {
  position: relative;
  border: 1px solid var(--rule);
  border-radius: var(--r-lg);
  overflow: hidden;
  background: var(--fill-1);
}
.so-shot img {
  display: block;
  width: 100%;
  max-height: 200px;
  object-fit: contain;
  background: var(--fill-1);
}
.so-shot-tag {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 2px 8px;
  border-radius: var(--r-pill);
  background: color-mix(in srgb, var(--paper) 86%, transparent);
  border: 1px solid var(--rule);
  font-size: 10.5px;
  line-height: 1.5;
  font-weight: 600;
  color: var(--text-2);
}
.so-tip {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 10px;
  border-radius: var(--r-lg);
  background: var(--paper-2);
  border: 1px solid var(--rule);
  font-size: 11.5px;
  line-height: 1.45;
  color: var(--text-2);
}
.so-tip :deep(.icon-bi),
.so-tip > .icon-bi {
  flex: none;
  margin-top: 2px;
  color: var(--accent-text);
}
.so-link {
  flex: none;
  padding: 0 2px;
  color: var(--accent-text);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.so-err {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 10px;
  border-radius: var(--r-lg);
  background: color-mix(in oklch, var(--red, #d9534f) 8%, var(--paper));
  border: 1px solid color-mix(in oklch, var(--red, #d9534f) 28%, var(--paper));
  font-size: 12px;
  line-height: 1.45;
  color: var(--ink);
}
.so-err > span {
  flex: 1;
  min-width: 0;
  word-break: break-word;
}
.so-msg {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.so-user-bubble {
  align-self: flex-end;
  max-width: 88%;
  padding: 7px 11px;
  border-radius: 14px 14px 4px 14px;
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: 12.5px;
  line-height: 1.5;
  font-weight: 600;
  user-select: text;
  -webkit-user-select: text;
}
.so-ai-text {
  font-size: 13px;
  line-height: 1.62;
  color: var(--ink);
  word-break: break-word;
  user-select: text;
  -webkit-user-select: text;
}
.so-ai-text :deep(p) { margin: 0 0 8px; }
.so-ai-text :deep(p:last-child) { margin-bottom: 0; }
.so-ai-text :deep(h1),
.so-ai-text :deep(h2),
.so-ai-text :deep(h3),
.so-ai-text :deep(h4) {
  margin: 10px 0 6px;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.4;
}
.so-ai-text :deep(ul),
.so-ai-text :deep(ol) {
  margin: 0 0 8px;
  padding-left: 18px;
}
.so-ai-text :deep(li) { margin: 2px 0; }
.so-ai-text :deep(strong) { font-weight: 700; color: var(--ink); }
.so-ai-text :deep(code) {
  font-family: var(--font-mono, ui-monospace, monospace);
  background: var(--fill-1);
  padding: 1px 4px;
  border-radius: 4px;
  font-size: 0.92em;
}
.so-ai-text :deep(pre) {
  background: var(--fill-1);
  padding: 8px 10px;
  border-radius: 10px;
  overflow-x: auto;
  font-size: 12px;
  margin: 0 0 8px;
}
.so-ai-text :deep(table) {
  border-collapse: collapse;
  width: 100%;
  font-size: 12px;
  margin: 6px 0 8px;
}
.so-ai-text :deep(th),
.so-ai-text :deep(td) {
  border: 1px solid var(--rule);
  padding: 4px 6px;
  text-align: left;
  vertical-align: top;
}
.so-ai-text :deep(blockquote) {
  margin: 6px 0 8px;
  padding-left: 10px;
  border-left: 2px solid var(--rule-strong);
  color: var(--text-2);
}
.so-typing {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--text-3);
}
.so-typing.small {
  margin-top: 2px;
}
.so-typing i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent);
  animation: soTyping 1s ease-in-out infinite;
}
.so-typing i:nth-child(2) { animation-delay: 0.15s; }
.so-typing i:nth-child(3) { animation-delay: 0.3s; }
.so-typing span { margin-left: 4px; }
@keyframes soTyping {
  0%, 100% { opacity: 0.25; transform: translateY(0); }
  50% { opacity: 1; transform: translateY(-2px); }
}
.so-stopped {
  font-size: 11px;
  color: var(--text-3);
}
.so-empty {
  padding: 20px 0;
  text-align: center;
  font-size: 12px;
  color: var(--text-3);
}

/* 底部输入 */
.so-foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 10px;
  border-top: 1px solid var(--line);
  background: var(--paper);
}
.so-input {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 12px;
  border-radius: var(--r-pill);
  border: 1px solid var(--rule);
  background: var(--paper-2);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: 12.5px;
  outline: none;
  transition: border-color var(--dur-1) var(--ease-out), background var(--dur-1) var(--ease-out);
}
.so-input::placeholder { color: var(--text-3); }
.so-input:focus {
  border-color: var(--rule-strong);
  background: var(--paper);
}
.so-input:disabled { opacity: 0.6; }
.so-send {
  flex: none;
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  transition: opacity var(--dur-1) var(--ease-out), transform var(--dur-1) var(--ease-out);
}
.so-send.stop {
  background: var(--ink);
  color: var(--paper);
}
.so-send:disabled {
  opacity: 0.35;
}
.so-send:active:not(:disabled) {
  transform: scale(0.94);
}
@media (prefers-reduced-motion: reduce) {
  .so-dot,
  .so-typing i {
    animation: none;
  }
}
</style>
