<template>
  <div class="view ai-view">
    <!-- 顶部 -->
    <header class="ai-head rise">
      <div>
        <h2 class="page-title">AI 问答助手</h2>
        <p class="page-sub">学习答疑 · 备课助手 · 班级事务</p>
      </div>
      <div class="head-actions">
        <span v-if="generating" class="gen-badge head-gen" title="切到其他页面也会继续在后台生成">
          <i class="gen-pulse" /> 生成中
        </span>
        <button class="round-btn history-btn" title="历史对话" @click="historyOpen = true">
          <Icon name="clock" :size="19" />
          <span v-if="conversations.length" class="h-count">{{ conversations.length > 99 ? '99+' : conversations.length }}</span>
        </button>
        <button class="round-btn" title="新对话" @click="handleNewChat">
          <Icon name="plus-square" :size="19" />
        </button>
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
          <div v-if="m.role === 'user'" class="msg user-msg">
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
          </div>

          <!-- AI 消息 -->
          <div v-else class="msg ai-msg">
            <AiAvatar class="msg-ai-avatar" :size="32" />
            <div class="ai-content">
              <!-- 工具执行卡片 -->
              <div v-if="m.toolRuns && m.toolRuns.length" class="tool-runs">
                <ToolRunCard v-for="(run, ri) in m.toolRuns" :key="run.id || ri" :run="run" />
              </div>

              <!-- 正文：流式 markdown 或思考流光字 -->
              <div v-if="m.loading && !m.text" class="ai-thinking">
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
                  <Icon name="warning" :size="16" color="#ff453a" />
                  <b>回复生成失败</b>
                </div>
                <p class="err-msg">{{ m.error }}</p>
                <div class="err-actions">
                  <button class="err-btn settings-btn" @click="goAiSettings">
                    <Icon name="gear" :size="13" /> 检查 AI 接口设置
                  </button>
                  <button class="err-btn local-btn" :disabled="generating" @click="handleRegenerate(i, true)">
                    <Icon name="refresh" :size="13" /> 用本地模式重试
                  </button>
                </div>
              </div>

              <!-- 操作栏 -->
              <div v-if="!m.loading" class="msg-actions">
                <button v-if="m.text" title="复制" aria-label="复制" @click="copyMsg(m.text)"><Icon name="copy" :size="14" /></button>
                <button
                  v-if="m.text"
                  :title="speakingKey === (m.id || i) ? '停止朗读' : '语音朗读'"
                  :aria-label="speakingKey === (m.id || i) ? '停止朗读' : '语音朗读'"
                  :class="{ on: speakingKey === (m.id || i) }"
                  @click="toggleSpeak(m, i)"
                >
                  <Icon :name="speakingKey === (m.id || i) ? 'volume-off' : 'volume'" :size="14" />
                </button>
                <button title="有帮助" aria-label="有帮助" :class="{ on: m.liked }" @click="rate(m, 'liked')"><Icon name="thumb-up" :size="14" /></button>
                <button title="不准确" aria-label="不准确" :class="{ on: m.disliked }" @click="rate(m, 'disliked')"><Icon name="thumb-down" :size="14" /></button>
                <button title="重新生成" aria-label="重新生成" :disabled="generating" :class="{ dim: generating }" @click="handleRegenerate(i, false)"><Icon name="refresh" :size="14" /></button>
              </div>
            </div>
          </div>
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
          :placeholder="listening ? '正在聆听，请说出你的问题…' : '问点什么…'"
          :generating="generating"
          :can-send="canSend"
          @send="handleSend"
          @stop="handleStop"
        >
          <template #leading>
            <div class="gi-plus">
              <button
                type="button"
                class="gi-inline-btn plus-btn"
                :class="{ open: plusOpen }"
                title="添加图片或文件"
                @click="togglePlusMenu"
              >
                <Icon name="plus" :size="18" />
              </button>
              <div v-if="plusOpen" class="menu-backdrop" @click="plusOpen = false" />
              <div v-if="plusOpen" class="popmenu plus-menu">
                <button class="popmenu-item" @click="triggerPicker('camera')"><Icon name="camera" :size="16" /> 拍照</button>
                <button class="popmenu-item" @click="triggerPicker('album')"><Icon name="image" :size="16" /> 相册 / 图片</button>
                <button class="popmenu-item" @click="triggerPicker('file')"><Icon name="paperclip" :size="16" /> 文件</button>
              </div>
            </div>
          </template>

          <template #trailing>
            <div class="gi-effort">
              <button
                type="button"
                class="gi-effort-btn"
                :class="{ open: effortOpen }"
                :title="`模型：${currentModelName} · 思考档位：${effortMeta.name}`"
                @click="toggleEffortMenu"
              >
                <Icon name="lightbulb" :size="12" />
                <em :style="{ color: effortMeta.color }">{{ effortMeta.name }}</em>
                <Icon name="chevron-down" :size="11" />
              </button>
              <div v-if="effortOpen" class="menu-backdrop" @click="effortOpen = false" />
              <div v-if="effortOpen" class="popmenu effort-pop">
                <div class="eff-cap">
                  <span class="menu-caption" style="padding: 0">模型与思考档位（当前 {{ effortLevels.length }} 档）</span>
                  <button class="eff-manage" @click="goAiSettings">管理模型…</button>
                </div>

                <div class="eff-section">
                  <div class="eff-label">选择模型</div>
                  <div class="eff-models">
                    <button
                      v-for="m in modelOptions"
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
                    <div v-if="!modelOptions.length" class="menu-empty" style="padding: 4px 2px">暂无预设模型，请到设置中配置</div>
                  </div>
                </div>

                <div class="eff-sep" />

                <div class="eff-section">
                  <div class="eff-label eff-label-row">
                    <span>思考档位</span>
                    <b class="eff-value" :style="{ color: effortMeta.color }">{{ effortMeta.name }}</b>
                  </div>
                  <ThinkingSlider v-if="effortLevels.length > 1" v-model="settings.ai.effort" :levels="effortLevels" />
                  <p v-else class="effort-single">该模型仅提供固定档位「{{ effortMeta.name }}」，无需调节。</p>
                </div>
              </div>
            </div>
          </template>
        </GlowInput>

        <button
          class="round-btn mic-btn"
          :class="{ listening }"
          :title="listening ? '停止语音输入' : '语音输入'"
          @click="toggleVoice"
        >
          <Icon name="mic" :size="19" />
        </button>
      </div>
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
import AiAvatar from '../components/AiAvatar.vue'
import GlowInput from '../components/GlowInput.vue'
import ThinkingSlider from '../components/ThinkingSlider.vue'
import AiHistoryDrawer from '../components/ai/AiHistoryDrawer.vue'
import ToolRunCard from '../components/ai/ToolRunCard.vue'
import { useToast } from '../composables/useToast.js'
import { useSettings } from '../composables/useSettings.js'
import { resolveEffortLevels, carryEffortId, effortColorAt } from '../services/efforts.js'
import { useAiChat } from '../composables/useAiChat.js'
import { onAiPrompt, consumeAiPrompt } from '../composables/useToolIntent.js'
import { navigateTo } from '../services/toolBus.js'
import { speak, cancelSpeech } from '../services/sound.js'
import { formatMarkdown } from '../utils/markdown.js'

const { toast } = useToast()
const { settings, modelOptions, currentModelMeta } = useSettings()
const {
  messages,
  generating,
  conversations,
  currentConvId,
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
const pendingAttachments = ref([])
const attProcessing = ref(0)
const listening = ref(false)
const stickToBottom = ref(true)
const speakingKey = ref(null)

const cameraInput = ref(null)
const albumInput = ref(null)
const fileInput = ref(null)

const suggestions = [
  { text: '出 5 道分数加减法练习题', icon: 'calculator' },
  { text: '帮我倒计时 5 分钟，准备听写', icon: 'timer' },
  { text: '随机抽 2 位同学回答问题', icon: 'dice' },
  { text: '用通俗的话解释光合作用', icon: 'sun' },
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

function toggleEffortMenu() {
  effortOpen.value = !effortOpen.value
  plusOpen.value = false
}
function togglePlusMenu() {
  plusOpen.value = !plusOpen.value
  effortOpen.value = false
}

function selectModelInline(m) {
  if (settings.ai.model === m.id) return
  settings.ai.model = m.id
  toast(`已切换为「${m.name}」`, 'success')
}

function goAiSettings() {
  effortOpen.value = false
  plusOpen.value = false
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
watch(() => messages.value.length, () => {
  if (stickToBottom.value) scrollToBottom()
})
watch(() => messages.value.at(-1)?.toolRuns?.length, () => {
  if (stickToBottom.value) scrollToBottom()
})

/* ==================== 发送与生成 ==================== */
function handleSend() {
  if (!canSend.value) return
  stopVoiceInput()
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
  stopVoiceInput()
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
    stopVoiceInput()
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
  // 只取消本页监听与语音输入，绝不中止后台 AI 流式生成
  unsubscribeAiPrompt?.()
  unsubscribeAiPrompt = null
  stopVoiceInput()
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

/* ==================== 语音输入 ==================== */
let recognition = null

function stopVoiceInput() {
  if (recognition) {
    const rec = recognition
    recognition = null
    try { rec.onend = null; rec.abort() } catch {}
  }
  listening.value = false
}

function toggleVoice() {
  if (listening.value) {
    try { recognition?.stop() } catch {}
    listening.value = false
    return
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!SR) {
    toast('当前浏览器环境不支持语音识别，可直接打字提问', 'info')
    return
  }
  stopVoiceInput()
  const sessionBase = input.value.trim()
  try {
    const rec = new SR()
    recognition = rec
    rec.lang = 'zh-CN'
    rec.interimResults = true
    rec.continuous = false
    rec.onresult = (ev) => {
      if (recognition !== rec) return
      let finalText = ''
      let interim = ''
      for (let i = 0; i < ev.results.length; i++) {
        const r = ev.results[i]
        const t = r[0]?.transcript || ''
        if (r.isFinal) finalText += t
        else interim += t
      }
      input.value = (sessionBase ? `${sessionBase} ` : '') + finalText + interim
    }
    rec.onend = () => {
      if (recognition !== rec) return
      listening.value = false
      recognition = null
    }
    rec.onerror = (ev) => {
      if (recognition !== rec) return
      listening.value = false
      if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
        toast('麦克风权限被拒绝，请在浏览器中允许访问麦克风', 'error')
      } else if (ev?.error && ev.error !== 'aborted' && ev.error !== 'no-speech') {
        toast('语音识别暂时不可用，可直接打字提问', 'info')
      }
    }
    rec.start()
    listening.value = true
  } catch {
    recognition = null
    listening.value = false
    toast('无法启动语音识别，可直接打字提问', 'info')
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
  const ok = speak(m.text)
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
  stopVoiceInput()
  newChat()
  historyOpen.value = false
  stickToBottom.value = true
  toast('已开启新对话')
}

function handleSelectHistory(item) {
  stopVoiceInput()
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
  stopVoiceInput()
  clearConversations()
  toast('已清空全部历史对话', 'info')
}
</script>

<style scoped>
.ai-view {
  padding-bottom: 12px;
  overflow-x: hidden;
}
.ai-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex: none;
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.gen-badge.head-gen {
  margin-left: 0;
  margin-right: 2px;
}
.round-btn {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: var(--inset);
  color: var(--text-1);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform var(--dur-3) var(--ease-apple), opacity var(--dur-3) var(--ease-apple);
  flex: none;
}
.round-btn:hover {
  filter: brightness(0.96);
  transform: translateY(-1px);
}
.round-btn:active { transform: scale(var(--press-scale)); }
.history-btn { position: relative; }
.h-count {
  position: absolute;
  top: -4px;
  right: -5px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--accent);
  color: #fff;
  font-size: var(--fs-2xs);
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(10, 132, 255, 0.35);
}

.gen-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--accent);
  margin-left: auto;
}
.gen-pulse {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  animation: blink 1.2s infinite ease-in-out;
}
/* 合并进流光输入框内部的 + 按钮与思考档位胶囊 */
.gi-plus {
  position: absolute;
  left: 9px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 7;
}
.gi-inline-btn {
  width: 30px;
  height: 30px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--inset);
  color: var(--text-2);
  transition: background 0.18s ease, color 0.18s ease, transform 0.2s ease;
}
.gi-inline-btn:hover {
  background: var(--accent-soft);
  color: var(--accent);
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
}
.gi-effort-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border-radius: 999px;
  background: linear-gradient(135deg, rgba(77, 147, 248, 0.12), rgba(168, 85, 247, 0.16));
  border: 1px solid rgba(139, 92, 246, 0.22);
  color: #7c5cf5;
  font: 600 var(--fs-sm)/1 var(--font-sans, system-ui);
  transition: background 0.18s ease, border-color 0.18s ease;
}
.gi-effort-btn:hover,
.gi-effort-btn.open {
  border-color: rgba(139, 92, 246, 0.48);
  background: linear-gradient(135deg, rgba(77, 147, 248, 0.2), rgba(168, 85, 247, 0.24));
}
.gi-effort-btn em {
  font-style: normal;
  font-weight: 700;
}
.gi-plus .menu-backdrop,
.gi-effort .menu-backdrop {
  z-index: 75;
}
.dock-row .gi-plus .plus-menu {
  top: auto;
  bottom: calc(100% + 12px);
  left: 0;
  min-width: 150px;
  z-index: 80;
}
.effort-pop {
  top: auto;
  bottom: calc(100% + 14px);
  left: auto;
  right: -6px;
  width: 334px;
  padding: 10px 12px 12px;
}
.effort-pop .eff-cap {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px 8px;
}
.eff-manage {
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--accent);
  padding: 2px 4px;
  border-radius: 6px;
}
.eff-manage:hover { background: var(--accent-soft); }
.eff-section { padding-top: 2px; }
.eff-label {
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--text-3);
  margin-bottom: 6px;
}
.eff-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.eff-value { font-size: var(--fs-sm); font-weight: 700; }
.eff-models {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 110px;
  overflow-y: auto;
  overflow-x: hidden;
}
.eff-model-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 5px 9px;
  border-radius: 10px;
  background: var(--inset);
  color: var(--text-2);
  font-size: var(--fs-sm);
  font-weight: 600;
  border: 1px solid transparent;
  transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease;
}
.eff-model-chip:hover { color: var(--text-1); }
.eff-model-chip.selected {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: rgba(10, 132, 255, 0.32);
}
.eff-model-tier {
  flex: none;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--inset);
  color: var(--text-3);
  font-size: var(--fs-2xs);
  font-weight: 700;
  line-height: 1.5;
  white-space: nowrap;
}
.effort-single {
  margin: 2px 0 1px;
  font: 500 var(--fs-sm)/1.5 var(--font-sans, system-ui);
  color: var(--text-3);
}
.eff-model-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 170px;
}
.eff-model-chip .model-badge {
  font-size: var(--fs-2xs);
  padding: 1px 4px;
}
.eff-sep {
  height: 1px;
  background: var(--glass-border);
  margin: 10px 0;
}
.popmenu.effort-pop { z-index: 80 !important; bottom: calc(100% + 14px); top: auto; right: -6px; left: auto; }
.menu-caption {
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--text-3);
  padding: 6px 11px 4px;
}
.model-badge {
  font-size: var(--fs-2xs);
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 999px;
  background: var(--inset);
  color: var(--text-2);
  flex: none;
}
.model-badge.free { background: rgba(48, 209, 88, 0.14); color: #1da447; }
.model-badge.vision { background: rgba(191, 90, 242, 0.15); color: var(--purple); }
.model-badge.reason { background: rgba(255, 159, 10, 0.16); color: var(--orange); }
.menu-empty { padding: 12px 11px; font-size: var(--fs-md); color: var(--text-3); }
.menu-backdrop { position: fixed; inset: 0; z-index: 75; }
.popmenu.plus-menu { z-index: 80 !important; }

/* 对话滚动区 */
.chat-scroll {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  margin: 12px -6px 0;
  padding: 0 6px;
  min-height: 0;
}
.welcome {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 10px 0 18px;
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
  font-size: 22px;
  min-height: 2.6em;
}
.ai-welcome-title :deep(.te-tabs) {
  display: none;
}
.ai-suggest {
  display: block;
  width: 100%;
  margin-top: 16px;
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
/* 消息 */
.msg-list { display: flex; flex-direction: column; gap: 15px; padding: 2px 0 10px; }
.msg { display: flex; animation: msgIn 0.32s cubic-bezier(0.22, 1, 0.36, 1) both; }
@keyframes msgIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
.user-msg { justify-content: flex-end; }
.bubble {
  border-radius: 18px;
  padding: 11px 14px;
  font-size: var(--fs-lg);
  line-height: 1.65;
  max-width: 100%;
  box-sizing: border-box;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.user-bubble {
  max-width: 82%;
  color: #fff;
  background: linear-gradient(135deg, var(--accent), var(--accent-deep));
  border-bottom-right-radius: 6px;
  box-shadow: 0 6px 16px rgba(10, 132, 255, 0.3);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.user-text { white-space: pre-wrap; }
.u-atts { display: flex; flex-wrap: wrap; gap: 6px; }
.u-att-img {
  width: 96px;
  height: 76px;
  object-fit: cover;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.12);
}
.u-file-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 5px 10px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.2);
  font-size: var(--fs-sm);
  color: #fff;
}
.u-file-chip .icon-bi { flex: none; }
.u-file-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 190px; }
.ai-msg { gap: 9px; align-items: flex-start; }
.msg-ai-avatar { margin-top: 2px; }
.ai-content {
  flex: 1;
  min-width: 0;
  max-width: calc(100% - 41px);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.tool-runs { width: 100%; min-width: 0; }
.ai-bubble {
  background: linear-gradient(155deg, var(--widget-top), var(--widget-bottom));
  backdrop-filter: blur(22px) saturate(1.6);
  -webkit-backdrop-filter: blur(22px) saturate(1.6);
  border: 1px solid var(--glass-border);
  border-bottom-left-radius: 6px;
  box-shadow: var(--glass-shadow);
  color: var(--text-1);
  width: fit-content;
}
.typing-bubble { padding: 10px 16px; }
.ai-bubble.streaming { border-color: rgba(10, 132, 255, 0.32); }
.ai-bubble.streaming :deep(p:last-child)::after {
  content: '▍';
  color: var(--accent);
  margin-left: 1px;
  animation: cursorBlink 1s steps(2) infinite;
}
@keyframes cursorBlink { 50% { opacity: 0; } }
.stream-status {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: var(--fs-sm);
  color: var(--text-3);
  margin: 4px 0 0 6px;
}
.mini-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent);
  animation: blink 1.2s infinite ease-in-out;
}
.error-card {
  margin-top: 7px;
  width: 100%;
  background: linear-gradient(145deg, rgba(255, 59, 48, 0.11), rgba(255, 159, 10, 0.07)), var(--widget-top);
  border: 1px solid rgba(255, 59, 48, 0.26);
  border-radius: 14px;
  padding: 10px 12px;
  box-sizing: border-box;
}
.err-head { display: flex; align-items: center; gap: 6px; }
.err-head b { font-size: var(--fs-lg); color: var(--red); }
.err-msg { margin: 6px 0 10px; font-size: var(--fs-md); line-height: 1.55; color: var(--text-1); word-break: break-word; }
.err-actions { display: flex; flex-wrap: wrap; gap: 7px; }
.err-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 10px;
  border-radius: 9px;
  font-size: var(--fs-sm);
  font-weight: 650;
  transition: transform var(--dur-2) var(--ease-apple);
}
.err-btn:active { transform: scale(var(--press-scale)); }
.settings-btn { background: rgba(255, 59, 48, 0.15); color: #e0342b; }
.settings-btn:hover { background: rgba(255, 59, 48, 0.22); }
.local-btn { background: var(--accent-soft); color: var(--accent); }
.local-btn:hover { background: rgba(10, 132, 255, 0.17); }
.local-btn:disabled { opacity: 0.5; }
.msg-actions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; padding-left: 3px; }
.msg-actions button {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: var(--r-md);
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform var(--dur-2) var(--ease-apple), opacity var(--dur-2) var(--ease-apple);
}
/* 触控热区：视觉 32px + 间距 4px → 可点区域 36px（≈屏幕 44px），相邻按钮不重叠 */
.msg-actions button::after {
  content: '';
  position: absolute;
  inset: -2px;
}
.msg-actions button:hover { background: var(--inset); color: var(--text-1); }
.msg-actions button.on { color: var(--accent); background: var(--accent-soft); }
.msg-actions button.dim { opacity: 0.45; }

/* 输入区 dock */
.dock {
  flex: none;
  margin-top: 10px;
  position: relative;
  z-index: 24;
}
.attach-strip {
  display: flex;
  align-items: center;
  gap: 7px;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 2px 2px 8px;
}
.attach-chip {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 190px;
  padding: 3px 5px 3px 4px;
  border-radius: 12px;
  background: var(--float-bg);
  backdrop-filter: blur(20px) saturate(1.6);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow);
}
.ac-thumb { width: 34px; height: 34px; border-radius: 9px; object-fit: cover; flex: none; }
.ac-file-ico {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--accent-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.ac-name {
  font-size: var(--fs-sm);
  font-weight: 600;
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
  background: var(--inset);
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.ac-remove:hover { background: rgba(255, 59, 48, 0.15); color: var(--red); }
.attach-loading { font-size: var(--fs-sm); color: var(--text-3); flex: none; padding-right: 4px; }
.dock-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dock-row .round-btn {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background: var(--float-bg);
  backdrop-filter: blur(24px) saturate(1.6);
  -webkit-backdrop-filter: blur(24px) saturate(1.6);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow);
}
.plus-wrap { position: relative; flex: none; z-index: 21; }
.plus-btn { transition: transform 0.2s ease, background 0.2s ease; }
.plus-btn.open { transform: rotate(45deg); background: var(--accent-soft); color: var(--accent); }
.plus-menu { bottom: 52px; left: 0; min-width: 150px; }
.mic-btn.listening {
  background: rgba(255, 59, 48, 0.16) !important;
  color: var(--red);
  animation: micPulse 1.5s ease-in-out infinite;
}
@keyframes micPulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(255, 59, 48, 0.35); }
  50% { box-shadow: 0 0 0 7px rgba(255, 59, 48, 0); }
}
.dock-tip {
  text-align: center;
  font-size: 9.8px;
  line-height: 1.4;
  color: var(--text-3);
  margin-top: 7px;
}
</style>
