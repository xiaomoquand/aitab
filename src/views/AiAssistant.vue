<template>
  <div class="view ai-view">
    <!-- 顶部 -->
    <header class="ai-head">
      <div class="page-head">
        <BlurText class="page-title" tag="h2" text="AI 问答助手" />
        <p class="page-sub">学习答疑 · 备课助手 · 班级事务</p>
      </div>
      <div class="head-actions">
        <span v-if="generating" class="gen-badge head-gen" title="切到其他页面也会继续在后台生成">
          <i class="gen-pulse" /> 生成中
        </span>
        <span class="history-wrap">
          <UiIconButton label="历史对话" @click="historyOpen = true">
            <Icon name="clock" :size="19" />
          </UiIconButton>
          <span v-if="conversations.length" class="h-count">{{ conversations.length > 99 ? '99+' : conversations.length }}</span>
        </span>
        <UiIconButton label="新对话" @click="handleNewChat">
          <Icon name="plus-square" :size="19" />
        </UiIconButton>
      </div>
    </header>

    <!-- 对话区 -->
    <div ref="scrollEl" class="chat-scroll" @scroll="onChatScroll">
      <!-- 欢迎页 -->
      <div v-if="!messages.length" class="welcome">
        <!-- 组件库 #17 逐词浮现：欢迎标题，点句子重播 -->
        <MotionComp
          class="ai-welcome-title"
          comp="text-effect"
          :patches="titlePatches"
          :script-replace="titleScriptReplace"
          @ready="onTitleReady"
        />
        <!-- 组件库 #11 建议气泡：点气泡飞入输入框后直接提问，点输入框聚焦真实输入区 -->
        <MotionComp
          class="ai-suggest"
          comp="suggest-chips"
          :patches="suggestPatches"
          @ready="onSuggestReady"
        />
      </div>

      <!-- 消息列表 -->
      <div v-else class="msg-list">
        <template v-for="(m, i) in messages" :key="m.id || i">
          <!-- 用户消息 -->
          <motion.div v-if="m.role === 'user'" class="msg user-msg" v-bind="variants.rise">
            <div class="bubble user-bubble">
              <div v-if="m.attachments && m.attachments.length" class="u-atts">
                <template v-for="(a, ai) in m.attachments" :key="ai">
                  <img v-if="a.dataUrl" class="u-att-img" :src="a.dataUrl" :alt="a.name" />
                  <div v-else class="u-file-chip" :title="a.name">
                    <Icon :name="a.type === 'image' ? 'image' : 'file'" :size="14" />
                    <span>{{ a.name }}</span>
                  </div>
                </template>
              </div>
              <div v-if="m.text" class="user-text">{{ m.text }}</div>
            </div>
          </motion.div>

          <!-- AI 消息 -->
          <motion.div v-else class="msg ai-msg" v-bind="variants.rise">
            <AiAvatar class="msg-ai-avatar" :size="32" />
            <div class="ai-content">
              <!-- 工具执行卡片 -->
              <div v-if="m.toolRuns && m.toolRuns.length" class="tool-runs">
                <ToolRunCard v-for="(run, ri) in m.toolRuns" :key="run.id || ri" :run="run" />
              </div>

              <!-- 思考过程：推理模型的推理内容流式输出，可折叠（生成中自动展开，结束后自动收起） -->
              <div v-if="m.thinking" class="think-box" :class="{ open: isThinkOpen(m), streaming: isThinking(m) }">
                <button
                  type="button"
                  class="think-head"
                  role="button"
                  :aria-expanded="isThinkOpen(m)"
                  :title="isThinkOpen(m) ? '收起思考过程' : '展开思考过程'"
                  @click="toggleThink(m)"
                >
                  <Icon name="lightbulb" :size="13" />
                  <span class="think-title">{{ thinkTitle(m) }}</span>
                  <Icon name="chevron-down" :size="12" class="think-caret" />
                </button>
                <div v-show="isThinkOpen(m)" class="think-body">{{ m.thinking }}</div>
              </div>

              <!-- 正文：流式 markdown 或思考流光字 -->
              <div v-if="m.loading && !m.text && !m.thinking" class="ai-thinking">
                <!-- 组件库 #10 思考流光字：阶段胶囊可点，计时自动走 -->
                <MotionComp
                  comp="text-shimmer"
                  :patches="shimmerPatches"
                  @ready="onShimmerReady"
                />
              </div>
              <div
                v-else-if="m.text"
                class="bubble ai-bubble md-body"
                :class="{ streaming: m.loading }"
                v-html="formatMarkdown(m.text)"
              />

              <!-- 流式中的补充状态 -->
              <div v-if="m.loading && m.text" class="stream-status">
                <span class="mini-dot" /> 正在继续生成…
              </div>

              <!-- 错误卡片 -->
              <div v-if="m.error && !m.loading" class="error-card">
                <div class="err-head">
                  <Icon name="warning" :size="16" color="var(--accent)" />
                  <b>回复生成失败</b>
                </div>
                <p class="err-msg">{{ m.error }}</p>
                <div class="err-actions">
                  <UiButton size="sm" variant="secondary" @click="goAiSettings">
                    <template #icon><Icon name="gear" :size="13" /></template>
                    检查 AI 接口设置
                  </UiButton>
                  <UiButton size="sm" variant="secondary" :disabled="generating" @click="handleRegenerate(i, true)">
                    <template #icon><Icon name="refresh" :size="13" /></template>
                    用本地模式重试
                  </UiButton>
                </div>
              </div>

              <!-- 操作栏 -->
              <div v-if="!m.loading" class="msg-actions">
                <UiIconButton v-if="m.text" label="复制" @click="copyMsg(m.text)"><Icon name="copy" :size="14" /></UiIconButton>
                <UiIconButton
                  v-if="m.text"
                  :label="speakingKey === (m.id || i) ? '停止朗读' : '语音朗读'"
                  :class="{ on: speakingKey === (m.id || i) }"
                  @click="toggleSpeak(m, i)"
                >
                  <Icon :name="speakingKey === (m.id || i) ? 'volume-off' : 'volume'" :size="14" />
                </UiIconButton>
                <UiIconButton label="有帮助" :class="{ on: m.liked }" @click="rate(m, 'liked')"><Icon name="thumb-up" :size="14" /></UiIconButton>
                <UiIconButton label="不准确" :class="{ on: m.disliked }" @click="rate(m, 'disliked')"><Icon name="thumb-down" :size="14" /></UiIconButton>
                <UiIconButton label="重新生成" :disabled="generating" :class="{ dim: generating }" @click="handleRegenerate(i, false)"><Icon name="refresh" :size="14" /></UiIconButton>
              </div>
            </div>
          </motion.div>
        </template>
      </div>
    </div>

    <!-- 输入区 -->
    <footer class="dock rise" style="animation-delay: 0.1s">
      <div v-if="pendingAttachments.length || attProcessing > 0" class="attach-strip">
        <div v-for="(a, idx) in pendingAttachments" :key="idx" class="attach-chip" :class="{ image: a.dataUrl }" :title="a.name">
          <img v-if="a.dataUrl" :src="a.dataUrl" :alt="a.name" class="ac-thumb" />
          <span v-else class="ac-file-ico"><Icon name="file" :size="15" color="var(--accent)" /></span>
          <span class="ac-name">{{ a.name }}</span>
          <button class="ac-remove" title="移除附件" @click="pendingAttachments.splice(idx, 1)">
            <Icon name="x" :size="11" :stroke="2.4" />
          </button>
        </div>
        <span v-if="attProcessing > 0" class="attach-loading">正在读取附件…</span>
      </div>

      <!-- 组件库 #12 流光输入框：+ 按钮与思考档位都合并进输入框内部 -->
      <div class="dock-row">
        <GlowInput
          ref="glowRef"
          v-model="input"
          placeholder="问点什么…"
          :generating="generating"
          :can-send="canSend"
          @send="handleSend"
          @stop="handleStop"
        >
          <template #leading>
            <div class="gi-plus">
              <UiPopover :open="plusOpen" side="top" align="start" overlay-id="ai-plus" @update:open="onPlusOpen">
                <template #trigger>
                  <button
                    type="button"
                    class="gi-inline-btn plus-btn"
                    :class="{ open: plusOpen }"
                    title="添加图片或文件"
                  >
                    <Icon name="plus" :size="18" />
                  </button>
                </template>
                <button class="ui-menu-item" @click="triggerPicker('camera')"><Icon name="camera" :size="16" /> 拍照</button>
                <button class="ui-menu-item" @click="triggerPicker('album')"><Icon name="image" :size="16" /> 相册 / 图片</button>
                <button class="ui-menu-item" @click="triggerPicker('file')"><Icon name="paperclip" :size="16" /> 文件</button>
              </UiPopover>
            </div>
          </template>

          <template #trailing>
            <!-- 档位面板的定位锚点：铺满输入框（= 主内容列），面板右缘与输入框右缘对齐 -->
            <span ref="effortAnchorEl" class="effort-anchor" aria-hidden="true" />
            <div class="gi-effort">
              <UiPopover :open="effortOpen" :anchor="effortAnchorEl" side="top" align="end" overlay-id="ai-effort" @update:open="onEffortOpen">
                <template #trigger>
                  <button
                    type="button"
                    class="gi-effort-btn"
                    :class="{ open: effortOpen }"
                    :title="`模型：${currentModelName} · 思考档位：${effortMeta.name}`"
                  >
                    <Icon name="lightbulb" :size="12" />
                    <em :style="{ color: effortMeta.color }">{{ effortMeta.name }}</em>
                    <Icon name="chevron-down" :size="11" />
                  </button>
                </template>
                <div class="effort-pop">
                  <div class="eff-cap">
                    <span class="eff-cap-title">模型与思考档位（当前 {{ effortLevels.length }} 档）</span>
                    <UiButton size="sm" variant="plain" class="eff-manage" @click="goAiSettings">管理模型…</UiButton>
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
                    <!-- 思考档位条左侧空白处：在线搜索选项框 -->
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
              </UiPopover>
            </div>
          </template>
        </GlowInput>
      </div>
      <SessionStats
        v-if="messages.length"
        :open="statsOpen"
        :stats="sessionStats"
        @update:open="onStatsOpen"
      />
      <p class="dock-tip">内容由 AI 生成，请注意甄别 · Enter 发送 / Shift+Enter 换行 · 支持图片与文档提问</p>
    </footer>

    <!-- 隐藏文件选择器 -->
    <input ref="cameraInput" type="file" accept="image/*" capture="environment" hidden @change="onFilesPicked($event, 'image')" />
    <input ref="albumInput" type="file" accept="image/*" multiple hidden @change="onFilesPicked($event, 'image')" />
    <input ref="fileInput" type="file" accept=".txt,.md,.csv,.json,.log,.docx" multiple hidden @change="onFilesPicked($event, 'file')" />

    <!-- 历史抽屉 -->
    <AiHistoryDrawer
      v-if="historyOpen"
      :items="conversations"
      :current-id="currentConvId"
      @close="historyOpen = false"
      @select="handleSelectHistory"
      @delete="handleDeleteHistory"
      @new-chat="handleNewChat"
      @clear="handleClearHistory"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
let mammothPromise = null
function loadMammoth() {
  if (!mammothPromise) mammothPromise = import('mammoth').then((m) => m.default || m)
  return mammothPromise
}
import Icon from '../components/Icon.vue'
import MotionComp from '../motion/MotionComp.vue'
import { motion } from 'motion-v'
import { variants } from '../animation/presets.js'
import BlurText from '../components/ui/BlurText.vue'
import UiButton from '../components/ui/UiButton.vue'
import UiIconButton from '../components/ui/UiIconButton.vue'
import UiPopover from '../components/ui/UiPopover.vue'
import AiAvatar from '../components/AiAvatar.vue'
import GlowInput from '../components/GlowInput.vue'
import ThinkingSlider from '../components/ThinkingSlider.vue'
import AiHistoryDrawer from '../components/ai/AiHistoryDrawer.vue'
import ToolRunCard from '../components/ai/ToolRunCard.vue'
import SessionStats from '../components/ai/SessionStats.vue'
import { useToast } from '../composables/useToast.js'
import { useSettings } from '../composables/useSettings.js'
import { resolveEffortLevels, carryEffortId, effortColorAt } from '../services/efforts.js'
import { useAiChat } from '../composables/useAiChat.js'
import { onAiPrompt, consumeAiPrompt } from '../composables/useToolIntent.js'
import { navigateTo } from '../services/toolBus.js'
import { speak, cancelSpeech } from '../services/sound.js'
import { formatMarkdown, toPlainText } from '../utils/markdown.js'

const { toast } = useToast()
const { settings, modelOptions, assistantModelOptions, currentModelMeta } = useSettings()
const {
  messages,
  generating,
  conversations,
  currentConvId,
  sessionStats,
  send,
  stopGenerate,
  regenerate,
  newChat,
  selectConversation,
  deleteConversation,
  clearConversations,
} = useAiChat()

const input = ref('')
const glowRef = ref(null)
const scrollEl = ref(null)
const historyOpen = ref(false)
const effortOpen = ref(false)
const plusOpen = ref(false)
const statsOpen = ref(false)
const effortAnchorEl = ref(null)
const pendingAttachments = ref([])
const attProcessing = ref(0)
const stickToBottom = ref(true)
const speakingKey = ref(null)

const cameraInput = ref(null)
const albumInput = ref(null)
const fileInput = ref(null)

const suggestions = [
  { text: '今天有什么课', icon: 'calendar' },
  { text: '帮我倒计时 5 分钟，准备听写', icon: 'timer' },
  { text: '随机抽 2 人回答问题', icon: 'dice' },
  { text: '今天天气怎么样', icon: 'cloud-sun' },
]

/* ==================== 组件库接入 ====================
   #17 逐词浮现（欢迎标题）/ #11 建议气泡（欢迎页提问）
   #10 思考流光字（AI 消息加载态）/ #12 流光输入框（生成中，可点停止） */

/* #17 逐词浮现：文案走脚本里的 const TEXT（空格分词、| 换行、* 染主色） */
const titleScriptReplace = [
  ["const TEXT = '好的 动效，|让界面 像呼吸 一样 *自然'", "const TEXT = '你好，|我是 *班级 AI 助手'"],
]
const titlePatches = [{ sel: '.te-eye', text: 'AI 助手' }]
function onTitleReady() {}

/* #11 建议气泡：文案与 data-q 必须同步（脚本飞入输入框读的是 data-q）；
   组件自带的三个动效切换页签与底部输入框已通过样式隐藏，只保留三枚问题气泡 */
const suggestPatches = suggestions.slice(0, 3).flatMap((s, index) => [
  { sel: '.sg-c', index, text: s.text },
  { sel: '.sg-c', index, attr: { 'data-q': s.text } },
])
function onSuggestReady(root) {
  const chips = [...root.querySelectorAll('.sg-c')]
  chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const q = chip.dataset.q
      if (!q) return
      // 组件动效 360ms 后再发送，观感连贯
      setTimeout(() => handleQuickSend(q), 380)
    })
  })
}

/* #10 思考流光字：去掉演示用的用户气泡（真实用户消息已在列表里） */
const shimmerPatches = [{ sel: '.ts-user', remove: true }]
function onShimmerReady(root) {
  if (typeof root.tsShow === 'function') root.tsShow(0, true)
}

/* 思考档位：按当前模型的上游能力（3档/4档等）动态解析，滑块样式随之自适应 */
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

const canSend = computed(() =>
  !generating.value &&
  attProcessing.value === 0 &&
  (input.value.trim().length > 0 || pendingAttachments.value.length > 0)
)

function badgeClass(m) {
  if (/免费/.test(m.badge || '')) return 'free'
  if (m.vision || /视觉/.test(m.badge || '')) return 'vision'
  if (/推理|R1/.test((m.badge || '') + (m.name || ''))) return 'reason'
  return ''
}

/* 三个弹层互斥：打开一个时收起另外两个（关闭动作由各自的气泡面板统一处理） */
function onEffortOpen(v) {
  effortOpen.value = v
  if (v) {
    plusOpen.value = false
    statsOpen.value = false
  }
}
function onPlusOpen(v) {
  plusOpen.value = v
  if (v) {
    effortOpen.value = false
    statsOpen.value = false
  }
}
function onStatsOpen(v) {
  statsOpen.value = v
  if (v) {
    effortOpen.value = false
    plusOpen.value = false
  }
}
/* 新对话 / 清空历史后统计条会隐藏，顺手收起详情浮层，避免下一条消息时自动弹出 */
watch(() => messages.value.length, (n) => {
  if (!n && statsOpen.value) statsOpen.value = false
})

function selectModelInline(m) {
  if (settings.ai.model === m.id) return
  settings.ai.model = m.id
  toast(`已切换为「${m.name}」`, 'success')
}

/* 在线搜索：档位面板左侧复选框，写入 settings.ai.webSearch（useSettings 自动持久化） */
function toggleWebSearch() {
  settings.ai.webSearch = !settings.ai.webSearch
}

/* ==================== 思考过程（流式显示 + 折叠） ==================== */
const thinkOverrides = ref({}) // 消息 id -> 用户手动展开/收起；未设置时生成中展开、结束后收起
function isThinking(m) {
  return !!m.thinkingLive && !!m.loading
}
function isThinkOpen(m) {
  const k = m.id
  if (!k) return isThinking(m)
  const o = thinkOverrides.value[k]
  return o === undefined ? isThinking(m) : !!o
}
function toggleThink(m) {
  const k = m.id
  if (!k) return
  thinkOverrides.value = { ...thinkOverrides.value, [k]: !isThinkOpen(m) }
}
function thinkTitle(m) {
  if (isThinking(m)) return '正在思考…'
  if (m.stopped) return '思考过程 · 已停止'
  const ms = Number(m.stats?.ttftMs) || 0
  if (ms >= 1000) {
    if (ms < 60000) return `已深度思考 · 用时 ${(ms / 1000).toFixed(1)} 秒`
    return `已深度思考 · 用时 ${Math.floor(ms / 60000)} 分 ${Math.round((ms % 60000) / 1000)} 秒`
  }
  return '已深度思考'
}

function goAiSettings() {
  effortOpen.value = false
  plusOpen.value = false
  statsOpen.value = false
  navigateTo('settings', 'ai')
}

/* ==================== 滚动与输入框自适应 ==================== */
function scrollToBottom() {
  nextTick(() => {
    if (scrollEl.value) scrollEl.value.scrollTop = scrollEl.value.scrollHeight
  })
}
function onChatScroll() {
  const el = scrollEl.value
  if (!el) return
  stickToBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 90
}
watch(() => messages.value.at(-1)?.text, () => {
  if (stickToBottom.value) scrollToBottom()
})
watch(() => messages.value.at(-1)?.thinking, () => {
  if (stickToBottom.value) scrollToBottom()
})
watch(() => messages.value.length, () => {
  if (stickToBottom.value) scrollToBottom()
})
watch(() => messages.value.at(-1)?.toolRuns?.length, () => {
  if (stickToBottom.value) scrollToBottom()
})

/* ==================== 发送与生成 ==================== */
function handleSend() {
  if (!canSend.value) return
  const text = input.value
  const atts = pendingAttachments.value.slice()
  if (send(text, atts)) {
    input.value = ''
    pendingAttachments.value = []
    stickToBottom.value = true
    scrollToBottom()
  }
}

function handleQuickSend(text) {
  if (send(text)) {
    stickToBottom.value = true
    scrollToBottom()
  }
}

function handleStop() {
  stopGenerate()
}

function handleRegenerate(index, forceLocal) {
  if (regenerate(index, forceLocal)) {
    stickToBottom.value = true
    scrollToBottom()
  }
}

/* ==================== 跨页 AI 请求意图 ==================== */
function applyPromptItem(item) {
  if (!item) return
  const text = String(item.text || '')
  const atts = item.attachments
    ? (Array.isArray(item.attachments) ? item.attachments : [item.attachments])
    : null
  if (item.attachments || item.autoSend) {
    const ok = send(text, atts)
    if (!ok && text) {
      input.value = text
      nextTick(() => glowRef.value?.focus())
    }
    stickToBottom.value = true
    scrollToBottom()
  } else {
    input.value = text
    nextTick(() => {
      glowRef.value?.focus()
    })
  }
}

let unsubscribeAiPrompt = null
onMounted(() => {
  unsubscribeAiPrompt = onAiPrompt(() => {
    const item = consumeAiPrompt()
    if (item) applyPromptItem(item)
  })
  const initial = consumeAiPrompt()
  if (initial) applyPromptItem(initial)
  if (messages.value.length) scrollToBottom()
})

onUnmounted(() => {
  // 只取消本页监听，绝不中止后台 AI 流式生成
  unsubscribeAiPrompt?.()
  unsubscribeAiPrompt = null
  clearInterval(speakTimer)
})

/* ==================== 附件上传 ==================== */
function triggerPicker(kind) {
  plusOpen.value = false
  nextTick(() => {
    const target = kind === 'camera' ? cameraInput.value : kind === 'album' ? albumInput.value : fileInput.value
    target?.click()
  })
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })
}

async function compressImage(file) {
  const src = await readFileAsDataUrl(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image()
      im.onload = () => resolve(im)
      im.onerror = () => reject(new Error('图片解析失败'))
      im.src = src
    })
    const maxSide = 1280
    const ratio = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1))
    const w = Math.max(1, Math.round((img.width || 1) * ratio))
    const h = Math.max(1, Math.round((img.height || 1) * ratio))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return src
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    return canvas.toDataURL('image/jpeg', 0.82)
  } catch {
    return src
  }
}

async function processOneFile(file, kind) {
  if (file.size > 20 * 1024 * 1024) throw new Error('文件超过 20MB 上限')
  const isImage = kind === 'image' || file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name)
  if (isImage) {
    const dataUrl = await compressImage(file)
    pendingAttachments.value.push({ name: file.name, type: 'image', dataUrl })
    return
  }
  if (/\.docx$/i.test(file.name) || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const mammoth = await loadMammoth()
    const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
    pendingAttachments.value.push({ name: file.name, type: 'file', content: String(res.value || '').slice(0, 15000) })
    return
  }
  const text = await file.text()
  pendingAttachments.value.push({ name: file.name, type: 'file', content: text.slice(0, 15000) })
}

async function onFilesPicked(e, kind) {
  const all = Array.from(e.target?.files || [])
  if (e.target) e.target.value = ''
  if (!all.length) return
  const room = Math.max(0, 12 - pendingAttachments.value.length)
  if (!room) {
    toast('最多同时添加 12 个附件', 'info')
    return
  }
  if (all.length > room) toast('一次最多附带 12 个文件，已取前部分文件', 'info')
  const files = all.slice(0, room)
  attProcessing.value += 1
  try {
    await Promise.all(files.map(async (f) => {
      try {
        await processOneFile(f, kind)
      } catch (err) {
        toast(`「${f.name}」读取失败：${err?.message || '不支持的文件'}`, 'error')
      }
    }))
  } finally {
    attProcessing.value = Math.max(0, attProcessing.value - 1)
  }
}

/* ==================== 消息交互 ==================== */
let speakTimer = null
let speakStartAt = 0

function stopSpeakPolling() {
  clearInterval(speakTimer)
  speakTimer = null
  speakingKey.value = null
}

function toggleSpeak(m, i) {
  const key = m.id || i
  if (speakingKey.value === key) {
    cancelSpeech()
    stopSpeakPolling()
    return
  }
  const ok = speak(toPlainText(m.text))
  if (!ok) {
    toast('当前环境不支持语音朗读', 'info')
    return
  }
  speakingKey.value = key
  speakStartAt = Date.now()
  clearInterval(speakTimer)
  speakTimer = setInterval(() => {
    const synth = window.speechSynthesis
    if (!synth || (!synth.speaking && !synth.pending && Date.now() - speakStartAt > 900)) {
      stopSpeakPolling()
    }
  }, 500)
}

function rate(m, key) {
  const other = key === 'liked' ? 'disliked' : 'liked'
  m[key] = !m[key]
  if (m[key]) m[other] = false
  toast(m[key] ? '感谢反馈' : '已取消评价')
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.left = '-9999px'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.focus()
  ta.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch {}
  document.body.removeChild(ta)
  return ok
}

async function copyMsg(text) {
  const val = String(text || '')
  if (!val) return
  let ok = false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(val)
      ok = true
    }
  } catch {}
  if (!ok) ok = fallbackCopy(val)
  toast(ok ? '已复制到剪贴板' : '复制失败，请手动选中文字复制', ok ? 'success' : 'error')
}

/* ==================== 会话与历史抽屉 ==================== */
function handleNewChat() {
  newChat()
  historyOpen.value = false
  stickToBottom.value = true
  toast('已开启新对话')
}

function handleSelectHistory(item) {
  if (selectConversation(item)) {
    historyOpen.value = false
    stickToBottom.value = true
    nextTick(scrollToBottom)
  }
}

function handleDeleteHistory(id) {
  deleteConversation(id)
  toast('对话已删除', 'info')
}

function handleClearHistory() {
  clearConversations()
  toast('已清空全部历史对话', 'info')
}
</script>

<style scoped>
/* ---------- 顶部：BlurText 页头 + 图标按钮 ---------- */
.ai-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--g3);
  flex: none;
  margin-bottom: var(--g4);
}
.ai-head .page-head {
  margin-bottom: 0;
  min-width: 0;
}
.head-actions {
  display: flex;
  align-items: center;
  gap: var(--g2);
  flex: none;
}
.head-actions .ui-iconbtn {
  --s: var(--ctl-lg);
  border-radius: var(--r-xl);
  background: var(--fill-1);
  color: var(--text-1);
}
.head-actions .ui-iconbtn:hover {
  background: var(--fill-2);
}
.gen-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--g1);
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  color: var(--accent-text);
  margin-left: auto;
}
.gen-badge.head-gen {
  margin-left: 0;
  margin-right: var(--g1);
}
.gen-pulse {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  animation: blink 1.2s infinite ease-in-out;
}
.history-wrap {
  position: relative;
  display: inline-flex;
}
.h-count {
  position: absolute;
  top: calc(var(--g1) * -1);
  right: calc(var(--g1) * -1);
  min-width: var(--g4);
  height: var(--g4);
  padding: 0 var(--g1);
  border-radius: var(--r-pill);
  background: var(--accent);
  color: var(--on-accent);
  font-size: var(--t-caption);
  line-height: 1;
  font-weight: var(--fw-bold);
  font-variant-numeric: tabular-nums;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

/* ---------- 流光输入框内部：+ 按钮与思考档位胶囊（.ui-popper 承载菜单） ---------- */
.gi-plus {
  position: absolute;
  left: var(--g2);
  top: 50%;
  transform: translateY(-50%);
  z-index: 7;
  display: flex;
}
.gi-inline-btn {
  width: 32px;
  height: 32px;
  border-radius: var(--r-lg);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--fill-1);
  color: var(--text-2);
  transition: background 0.18s ease, color 0.18s ease, transform 0.2s ease;
}
@media (hover: hover) {
  .gi-inline-btn:hover {
    background: var(--paper-3);
    color: var(--ink);
  }
}
.gi-inline-btn.open {
  transform: rotate(45deg);
  background: var(--accent-soft);
  color: var(--accent);
}
.gi-effort {
  position: absolute;
  right: 52px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 7;
  display: flex;
}
.gi-effort-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--g1);
  height: var(--ctl-sm);
  padding: 0 var(--g2);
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

/* 模型与思考档位面板（内容在 .ui-popper 内）：
   锚点 .effort-anchor 铺满输入框（= 主内容列），面板 align=end 让外框右缘与输入框右缘对齐；
   .ui-popper 自身左右内边距 4px + 描边 1px 共 10px，因此内容宽度减去 10px，外框正好落在内容列内 */
.effort-pop {
  width: calc(var(--stage-w, 640px) - var(--shell-left) - var(--shell-right) - 10px);
  max-width: calc(100vw - 32px);
  padding: var(--g1) var(--g2) var(--g2);
}
.effort-anchor {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
/* 档位面板底部一行：左侧在线搜索选项框，右侧思考档位滑杆（308px × 0.8 ≈ 246px，靠右排布） */
.eff-bottom {
  display: flex;
  align-items: center;
  gap: var(--g2);
}
.eff-section-slider {
  width: 246px;
  max-width: 100%;
  margin-left: auto;
  flex: none;
}
.ws-toggle {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  gap: var(--g2);
  padding: 0 var(--g1);
  margin-left: calc(var(--g1) * -1);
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
.effort-pop .eff-cap {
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
  --_pad: var(--g2);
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
  max-height: 112px;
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
  max-width: 168px;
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

/* ---------- 对话滚动区 ---------- */
.chat-scroll {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  margin: var(--g3) calc(var(--g1) * -1) 0;
  padding: 0 var(--g1);
  min-height: 0;
}
.welcome {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--g2) 0 var(--g4);
}

/* 组件库接入：逐词浮现标题 / 建议气泡
   欢迎页精简：去掉 Orb 图标、标题自带的三个动效切换控件、建议组件自带的输入框 */
.ai-welcome-title {
  display: block;
}
.ai-welcome-title :deep(.c-text-effect) {
  width: 100%;
}
.ai-welcome-title :deep(.te-line) {
  font-size: var(--t-title1);
  line-height: var(--lh-title1);
  min-height: 2.6em;
}
.ai-welcome-title :deep(.te-tabs) {
  display: none;
}
/* 瑞士规范：高亮词不用渐变填充，改为信号红纯色 */
.ai-welcome-title :deep(.te-acc) {
  background: none;
  -webkit-background-clip: border-box;
  background-clip: border-box;
  color: var(--accent);
}
.ai-suggest {
  display: block;
  width: 100%;
  margin-top: var(--g4);
}
.ai-suggest :deep(.c-suggest-chips) {
  width: 100%;
}
.ai-suggest :deep(.sg-b),
.ai-suggest :deep(.sg-fly) {
  display: none;
}
.ai-suggest :deep(.sg-cs) {
  min-height: 0;
}
/* 瑞士规范：建议气泡改纸面胶囊 + 发丝线，去掉投影、悬停放大与回弹，选中反白 */
.ai-suggest :deep(.c-suggest-chips) {
  --sg-a: var(--accent);
  --sg-s: var(--paper-2);
  --sg-t: var(--ink);
  --sg-r: var(--rule);
  --sg-g: transparent;
  --sg-sh: inset 0 0 0 1px var(--rule);
  --sg-sp: var(--ease-out);
}
.ai-suggest :deep(.sg-c) {
  border-radius: var(--r-pill);
  transition: transform var(--dur-3) var(--ease-out), opacity var(--dur-3) var(--ease-out), background var(--dur-1) var(--ease-out-quart), box-shadow var(--dur-1) var(--ease-out-quart), color var(--dur-1) var(--ease-out-quart);
}
.ai-suggest :deep(.c-suggest-chips.r .sg-c:hover) {
  transform: none;
  background: var(--paper-3);
  box-shadow: inset 0 0 0 1px var(--rule-strong);
}
.ai-suggest :deep(.c-suggest-chips.r .sg-c:active),
.ai-suggest :deep(.c-suggest-chips.r .sg-c.pr) {
  transform: scale(var(--press-scale));
  transition: transform var(--dur-1) var(--ease-out-quart);
}
.ai-suggest :deep(.c-suggest-chips .sg-c.ac) {
  background: var(--ink);
  color: var(--paper);
  box-shadow: none;
}
.ai-thinking {
  width: 100%;
}
.ai-thinking :deep(.c-text-shimmer) {
  width: 100%;
  height: auto;
  box-shadow: none;
  background: none;
  padding: 0;
}
.ai-thinking :deep(.ts-ai) {
  margin-top: 0;
}

/* ---------- 思考过程（推理模型流式输出，可折叠） ---------- */
.think-box {
  width: 100%;
  margin-bottom: var(--g2);
  border: 1px solid var(--rule);
  border-radius: var(--r-2xl);
  background: var(--paper);
  overflow: hidden;
}
.think-head {
  display: flex;
  align-items: center;
  gap: var(--g1);
  width: 100%;
  min-height: 36px;
  padding: var(--g1) var(--g3);
  border: 0;
  background: transparent;
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  color: var(--text-3);
  text-align: left;
  transition: color 0.18s ease, background 0.18s ease;
}
@media (hover: hover) {
  .think-head:hover {
    background: var(--fill-1);
    color: var(--text-2);
  }
}
.think-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.think-box.streaming .think-title {
  color: var(--accent-text);
}
.think-caret {
  flex: none;
  transition: transform 0.18s ease;
}
.think-box.open .think-caret {
  transform: rotate(180deg);
}
.think-body {
  padding: 0 var(--g3) var(--g2);
  font-size: var(--t-footnote);
  line-height: 1.7;
  color: var(--text-2);
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  max-height: 200px;
  overflow-y: auto;
}
.think-box.streaming .think-body::after {
  content: '▍';
  color: var(--accent);
  margin-left: 1px;
  animation: cursorBlink 1s steps(2) infinite;
}

/* ---------- 消息 ---------- */
.msg-list {
  display: flex;
  flex-direction: column;
  gap: var(--g4);
  padding: var(--gh) 0 var(--g3);
}
.msg {
  display: flex;
}
.user-msg {
  justify-content: flex-end;
}
.bubble {
  border-radius: var(--r-2xl);
  padding: var(--g3) var(--g4);
  font-size: var(--t-body);
  line-height: 1.65;
  max-width: 100%;
  box-sizing: border-box;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.user-bubble {
  max-width: 82%;
  color: var(--on-accent);
  background: var(--accent);
  border-bottom-right-radius: var(--r-sm);
  display: flex;
  flex-direction: column;
  gap: var(--g2);
}
.user-text {
  white-space: pre-wrap;
}
.u-atts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--g2);
}
.u-att-img {
  width: 96px;
  height: 80px;
  object-fit: cover;
  border-radius: var(--r-lg);
  border: 1px solid color-mix(in oklch, var(--on-accent) 35%, var(--accent));
  background: color-mix(in oklch, var(--on-accent) 12%, var(--accent));
}
.u-file-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--gap-icon);
  max-width: 100%;
  padding: var(--g1) var(--g2);
  border-radius: var(--r-md);
  background: color-mix(in oklch, var(--on-accent) 20%, var(--accent));
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--on-accent);
}
.u-file-chip .icon-bi {
  flex: none;
}
.u-file-chip span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 192px;
}
.ai-msg {
  gap: var(--g2);
  align-items: flex-start;
}
.msg-ai-avatar {
  margin-top: var(--gh);
}
.ai-content {
  flex: 1;
  min-width: 0;
  max-width: calc(100% - 40px);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.tool-runs {
  width: 100%;
  min-width: 0;
}
.ai-bubble {
  background: var(--paper-2);
  border: 1px solid var(--rule);
  border-bottom-left-radius: var(--r-sm);
  color: var(--ink);
  width: fit-content;
}
.ai-bubble.streaming {
  border-color: var(--accent);
}
.ai-bubble.streaming :deep(p:last-child)::after {
  content: '▍';
  color: var(--accent);
  margin-left: 1px;
  animation: cursorBlink 1s steps(2) infinite;
}
@keyframes cursorBlink {
  50% {
    opacity: 0;
  }
}
.stream-status {
  display: flex;
  align-items: center;
  gap: var(--g1);
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
  margin: var(--g1) 0 0 var(--g2);
}
.mini-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  animation: blink 1.2s infinite ease-in-out;
}
.error-card {
  margin-top: var(--g2);
  width: 100%;
  background: var(--accent-soft);
  border: 1px solid color-mix(in oklch, var(--accent) 32%, var(--paper));
  border-radius: var(--r-2xl);
  padding: var(--g3);
  box-sizing: border-box;
}
.err-head {
  display: flex;
  align-items: center;
  gap: var(--gap-icon);
}
.err-head b {
  font-size: var(--t-body);
  line-height: var(--lh-body);
  font-weight: var(--fw-semibold);
  color: var(--red);
}
.err-msg {
  margin: var(--g2) 0 var(--g3);
  font-size: var(--t-callout);
  line-height: 1.55;
  color: var(--text-1);
  word-break: break-word;
}
.err-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--g2);
}
.msg-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--g1);
  margin-top: var(--g1);
  padding-left: var(--g1);
}
.msg-actions .ui-iconbtn {
  position: relative;
  color: var(--ink-2);
}
/* 触控热区：视觉 32px + 间距 4px → 可点区域 36px（≈屏幕 44px），相邻按钮不重叠 */
.msg-actions .ui-iconbtn::after {
  content: '';
  position: absolute;
  inset: -2px;
}
.msg-actions .ui-iconbtn:hover {
  color: var(--text-1);
}
.msg-actions .ui-iconbtn.on {
  color: var(--accent);
  background: var(--accent-soft);
}
.msg-actions .ui-iconbtn.dim {
  opacity: 0.45;
}

/* ---------- 输入区 dock ---------- */
.dock {
  flex: none;
  margin-top: var(--g3);
  position: relative;
  z-index: 24;
}
.attach-strip {
  display: flex;
  align-items: center;
  gap: var(--g2);
  overflow-x: auto;
  overflow-y: hidden;
  padding: var(--gh) var(--gh) var(--g2);
}
.attach-chip {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: var(--g2);
  max-width: 192px;
  padding: var(--gh);
  border-radius: var(--r-xl);
  background: var(--paper);
  border: 1px solid var(--rule);
}
.ac-thumb {
  width: 32px;
  height: 32px;
  border-radius: var(--r-md);
  object-fit: cover;
  flex: none;
}
.ac-file-ico {
  width: 32px;
  height: 32px;
  border-radius: var(--r-md);
  background: var(--accent-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.ac-name {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  font-weight: var(--fw-semibold);
  color: var(--text-1);
  max-width: 112px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ac-remove {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--fill-1);
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.ac-remove:hover {
  background: var(--accent-soft);
  color: var(--red);
}
.attach-loading {
  font-size: var(--t-footnote);
  line-height: var(--lh-footnote);
  color: var(--text-3);
  flex: none;
  padding-right: var(--g1);
}
.dock-row {
  display: flex;
  align-items: center;
  gap: var(--g2);
}
@keyframes blink {
  0%,
  60%,
  100% {
    opacity: 0.35;
  }
  30% {
    opacity: 1;
  }
}
.dock-tip {
  text-align: center;
  font-size: var(--t-caption);
  line-height: var(--lh-caption);
  color: var(--ink-3);
  margin-top: var(--g2);
}

/* ---------- 组件库 #12 流光输入框：外层扁平化覆写（不改 GlowInput.vue 本体） ----------
   去掉旋转光斑 / 光晕 / 彩色渐变 / 发送回弹，只留 1px 发丝线外壳 + 纸面输入区，
   生成中状态以 1px 信号红描边表达，发送钮为信号红方块 */
.dock-row :deep(.c-ai-glow-input) {
  --ag-acc: var(--accent);
  --ag-sp: var(--ease-out);
}
.dock-row :deep(.ag-halo),
.dock-row :deep(.ag-beam),
.dock-row :deep(.ag-wash) {
  display: none !important;
}
.dock-row :deep(.ag-wrap),
.dock-row :deep(.c-ai-glow-input input:checked + .ag-wrap) {
  transform: none !important;
  transition: none !important;
}
.dock-row :deep(.ag-shell) {
  padding: 1px;
  border-radius: var(--r-3xl);
  background: var(--rule);
  box-shadow: none;
  transition: background var(--dur-1) var(--ease-out-quart);
}
.dock-row :deep(.c-ai-glow-input input:checked + .ag-wrap .ag-shell) {
  background: var(--accent);
  box-shadow: none;
}
.dock-row :deep(.ag-inner) {
  border-radius: calc(var(--r-3xl) - 1px);
  background: var(--paper);
  box-shadow: none;
}
.dock-row :deep(.glow-input.is-contracting .ag-wrap),
.dock-row :deep(.glow-input.is-contracting .ag-halo) {
  animation: none !important;
}
.dock-row :deep(.gi-thinking) {
  background: none;
  -webkit-background-clip: border-box;
  background-clip: border-box;
  color: var(--ink-2);
  -webkit-text-fill-color: var(--ink-2);
  animation: blink 1.2s ease-in-out infinite;
}
/* 发送 / 停止按钮：方块 + 纯色，无投影无回缩 */
.dock-row :deep(.glow-input .c-ai-glow-input .ag-act),
.dock-row :deep(.glow-input .c-ai-glow-input > input:checked ~ .ag-wrap .ag-act) {
  border-radius: var(--r-xl) !important;
  background: var(--accent) !important;
  color: var(--on-accent) !important;
  box-shadow: none !important;
  transform: none !important;
  transition: background var(--dur-1) var(--ease-out-quart), opacity var(--dur-1) var(--ease-out-quart) !important;
}
.dock-row :deep(.glow-input.is-stop .c-ai-glow-input .ag-act),
.dock-row :deep(.glow-input.is-stop .c-ai-glow-input > input:checked ~ .ag-wrap .ag-act) {
  background: var(--ink) !important;
  color: var(--paper) !important;
  transform: none !important;
}
.dock-row :deep(.glow-input.is-disabled .c-ai-glow-input .ag-act),
.dock-row :deep(.glow-input.is-disabled .c-ai-glow-input > input:checked ~ .ag-wrap .ag-act) {
  background: var(--paper-3) !important;
  color: var(--ink-3) !important;
  box-shadow: none !important;
}
.dock-row :deep(.glow-input .c-ai-glow-input .ag-act:active) {
  transform: scale(var(--press-scale)) !important;
}

/* 思考档位滑杆（ThinkingSlider.vue）：按用户要求保留其原有样式（彩色 Lv 标签 / 能量星点），外层不再覆写 */
</style>
