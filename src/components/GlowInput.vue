<template>
  <!-- 组件库 #12 流光输入框（ai-glow-input）外壳：把真实的 textarea 放进 .ag-slot 槽位，
       右侧 .ag-act 复用为发送 / 停止按钮；输入时不点亮流光，发送后流光收束并显示思考中 -->
  <div
    ref="wrapEl"
    class="glow-input"
    :class="{
      'is-active': active,
      'is-contracting': contracting,
      'is-stop': generating,
      'is-ready': canSend,
      'is-disabled': !generating && !canSend,
    }"
  >
    <MotionComp comp="ai-glow-input" :patches="patches" @ready="onReady" />
    <!-- 合并进输入框内部的控件：左侧 +、右侧思考档位 -->
    <slot name="leading" />
    <slot name="trailing" />
    <Teleport v-if="slotEl" :to="slotEl">
      <span class="gi-field">
        <textarea
          ref="taEl"
          class="gi-textarea"
          rows="1"
          :value="modelValue"
          :placeholder="generating && !modelValue ? '' : placeholder"
          spellcheck="false"
          @input="onInput"
          @keydown="onKeydown"
          @compositionstart="composing = true"
          @compositionend="composing = false"
        />
        <span v-if="generating && !modelValue" class="gi-thinking" aria-hidden="true">思考中…</span>
      </span>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import MotionComp from '../motion/MotionComp.vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  generating: { type: Boolean, default: false },
  canSend: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'send', 'stop'])

const wrapEl = ref(null)
const taEl = ref(null)
const slotEl = ref(null)
const composing = ref(false)
const contracting = ref(false)
/* 流光只在发送后的思考/生成阶段点亮，聚焦与输入过程中保持普通输入框 */
const active = computed(() => props.generating)

let rootEl = null
let actEl = null
let contractTimer = null

/* 发出消息后播放一次「流光收束」：光晕从外扩状态向内收缩贴合边框 */
function playContract() {
  contracting.value = false
  clearTimeout(contractTimer)
  nextTick(() => {
    contracting.value = true
    contractTimer = setTimeout(() => {
      contracting.value = false
    }, 760)
  })
}

/* 清空组件自带的演示文案槽位，由 Teleport 挂载真实 textarea */
const patches = [{ sel: '.ag-slot', html: '' }]

function resize() {
  const el = taEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = Math.min(Math.max(el.scrollHeight, 21), 84) + 'px'
}

function syncState() {
  if (!rootEl) return
  const box = rootEl.querySelector('input')
  if (box) box.checked = active.value
  if (actEl) {
    actEl.setAttribute('aria-label', props.generating ? '停止生成' : '发送')
    actEl.setAttribute('aria-disabled', props.generating || props.canSend ? 'false' : 'true')
  }
}

function focus() {
  taEl.value?.focus()
}

function triggerAction() {
  if (props.generating) {
    emit('stop')
    return
  }
  if (props.canSend) emit('send')
  else focus()
}

function onRootClick(e) {
  // 阻止 label 的默认激活（隐藏 checkbox 已 disabled，这里是双保险），流光只由生成状态驱动
  e.preventDefault()
  // 点 textarea 本身保留默认行为（定位光标、选中文本）
  if (e.target.closest?.('.gi-textarea')) return
  if (e.target.closest?.('.ag-act')) {
    triggerAction()
    return
  }
  focus()
  // 极端情况下 label 激活可能把焦点移走，下一拍拉回输入框，保证任何位置点击后都能直接打字
  setTimeout(() => {
    const ta = taEl.value
    if (ta && document.activeElement !== ta && rootEl?.contains(document.activeElement)) ta.focus()
  }, 0)
}

function onBoxClick(e) {
  e.preventDefault()
  e.stopPropagation()
}

function onActKey(e) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    e.stopPropagation()
    triggerAction()
  }
}

function onReady(root) {
  rootEl = root
  const box = root.querySelector('input')
  if (box) {
    box.tabIndex = -1
    box.setAttribute('aria-hidden', 'true')
    // 禁用隐藏 checkbox：label 点击时不会再把焦点抢走或切换状态（:checked 仍由脚本驱动）
    box.disabled = true
    // 阻止 label 默认点击切换 checkbox：流光只由生成状态驱动
    box.addEventListener('click', onBoxClick)
  }
  root.addEventListener('click', onRootClick)
  actEl = root.querySelector('.ag-act')
  if (actEl) {
    actEl.setAttribute('role', 'button')
    actEl.setAttribute('tabindex', '0')
    actEl.addEventListener('keydown', onActKey)
  }
  const slot = root.querySelector('.ag-slot')
  if (slot) {
    slot.innerHTML = ''
    slotEl.value = slot
  }
  nextTick(() => {
    resize()
    syncState()
  })
  syncState()
}

function onInput(e) {
  emit('update:modelValue', e.target.value)
  resize()
  syncState()
}

function onKeydown(e) {
  if (e.key !== 'Enter' || e.shiftKey) return
  if (e.isComposing || composing.value || e.keyCode === 229) return
  e.preventDefault()
  if (props.generating) return
  emit('send')
}

watch(
  () => props.modelValue,
  () => {
    nextTick(resize)
    syncState()
  },
)
watch(
  () => props.generating,
  (now, prev) => {
    if (now && !prev) playContract()
    else if (!now) contracting.value = false
    syncState()
  },
)
watch(() => props.canSend, syncState)
watch(
  () => props.placeholder,
  () => syncState(),
)

onBeforeUnmount(() => {
  clearTimeout(contractTimer)
  if (rootEl) {
    rootEl.removeEventListener('click', onRootClick)
    rootEl.querySelector('input')?.removeEventListener('click', onBoxClick)
  }
  if (actEl) actEl.removeEventListener('keydown', onActKey)
  rootEl = null
  actEl = null
  slotEl.value = null
})

defineExpose({ focus, resize })
</script>

<style scoped>
.glow-input {
  position: relative;
  flex: 1;
  min-width: 0;
}

/* 把组件库的 276×56 演示胶囊拉伸为自适应整行输入框 */
.glow-input :deep(.motion-comp) {
  display: block;
  width: 100%;
}
.glow-input :deep(.c-ai-glow-input) {
  display: block;
  width: 100%;
  cursor: text;
}
.glow-input :deep(.c-ai-glow-input > input) {
  pointer-events: none;
}
.glow-input :deep(.ag-wrap) {
  width: 100%;
  height: auto;
}
.glow-input :deep(.ag-halo) {
  border-radius: 22px;
}
/* 组件库默认按 276px 宽度设计的 320px 旋转光斑，这里放大到覆盖整行宽度 */
.glow-input :deep(.ag-halo::before),
.glow-input :deep(.ag-beam),
.glow-input :deep(.ag-wash::before) {
  width: 760px;
  height: 760px;
  margin: -380px 0 0 -380px;
  /* 流光匀速：放慢并统一为线性匀速旋转 */
  animation-duration: 5.2s;
  animation-timing-function: linear;
}
.glow-input :deep(.ag-halo) {
  opacity: 0;
}
.glow-input.is-active :deep(.ag-halo) {
  opacity: 0.42;
}
/* 发送后的流光收束：输入框轻微回缩，外扩光晕向内收拢贴合边框 */
.glow-input.is-contracting :deep(.ag-wrap) {
  animation: gi-recoil 0.62s cubic-bezier(0.22, 1, 0.36, 1);
}
.glow-input.is-contracting :deep(.ag-halo) {
  animation: gi-halo-contract 0.72s cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes gi-recoil {
  0% { transform: scale(1.018); }
  38% { transform: scale(0.964); }
  72% { transform: scale(0.994); }
  100% { transform: scale(1); }
}
@keyframes gi-halo-contract {
  0% { opacity: 0; transform: scale(1.09); filter: blur(26px); }
  32% { opacity: 0.72; transform: scale(1.045); filter: blur(20px); }
  100% { opacity: 0.42; transform: scale(1); filter: blur(14px); }
}
.glow-input :deep(.ag-shell) {
  height: auto;
  border-radius: 22px;
}
.glow-input :deep(.ag-inner) {
  height: auto;
  min-height: 50px;
  /* 左侧留给合并进来的 + 按钮，右侧留给思考档位胶囊与发送按钮 */
  padding: 7px 8px 7px 46px;
  gap: 8px;
  align-items: center;
  border-radius: 20px;
  overflow: hidden;
}
.glow-input :deep(.ag-spark) {
  display: none;
}
.glow-input :deep(.ag-slot) {
  flex: 1;
  min-width: 0;
  height: auto;
  overflow: visible;
  display: block;
  font: inherit;
  line-height: normal;
  margin-right: 78px;
}
.glow-input :deep(.ag-reel) {
  display: none;
}
.glow-input :deep(.ag-act) {
  cursor: pointer;
  outline: none;
}
.glow-input :deep(.ag-act:focus-visible) {
  box-shadow: 0 0 0 2px var(--accent, #0a84ff);
}

/* 发送 / 停止按钮：与「流光点亮状态」解耦——非生成时始终显示发送上箭头 */
.glow-input :deep(.c-ai-glow-input > input:checked ~ .ag-wrap .ag-act) {
  background: var(--ag-acc, var(--accent, #0a84ff)) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.32), 0 4px 12px -4px color-mix(in srgb, var(--ag-acc, #0a84ff) 70%, transparent) !important;
  transform: none !important;
}
.glow-input :deep(.c-ai-glow-input > input:checked ~ .ag-wrap .ag-act .ag-up) {
  opacity: 1 !important;
  transform: none !important;
}
.glow-input :deep(.c-ai-glow-input > input:checked ~ .ag-wrap .ag-act .ag-stop) {
  opacity: 0 !important;
  transform: scale(0.4) rotate(-45deg) !important;
}
.glow-input.is-disabled :deep(.ag-act),
.glow-input.is-disabled :deep(.c-ai-glow-input > input:checked ~ .ag-wrap .ag-act) {
  background: rgba(120, 120, 128, 0.24) !important;
  color: var(--text-2, #5b5f66) !important;
  box-shadow: none !important;
  transform: none !important;
  cursor: default;
}
.glow-input.is-stop :deep(.ag-act),
.glow-input.is-stop :deep(.c-ai-glow-input > input:checked ~ .ag-wrap .ag-act) {
  background: color-mix(in srgb, var(--color-text, #141413) 86%, var(--ag-acc, #0a84ff)) !important;
  color: #fff !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 4px 12px -4px rgba(0, 0, 0, 0.3) !important;
  transform: scale(0.94) !important;
  cursor: pointer;
}
.glow-input.is-stop :deep(.ag-act .ag-up),
.glow-input.is-stop :deep(.c-ai-glow-input > input:checked ~ .ag-wrap .ag-act .ag-up) {
  opacity: 0 !important;
  transform: translateY(-6px) scale(0.55) !important;
}
.glow-input.is-stop :deep(.ag-act .ag-stop),
.glow-input.is-stop :deep(.c-ai-glow-input > input:checked ~ .ag-wrap .ag-act .ag-stop) {
  opacity: 1 !important;
  transform: none !important;
  background: #fff;
}
.gi-field {
  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
}
.gi-thinking {
  position: absolute;
  left: 0;
  top: 0;
  height: 21px;
  line-height: 21px;
  font: 500 var(--fs-xl)/21px var(--font-sans, system-ui);
  background: linear-gradient(100deg, var(--text-1, #141413) 0 32%, var(--accent, #0a84ff) 50%, var(--text-1, #141413) 68% 100%) 0 0 / 240% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  pointer-events: none;
  white-space: nowrap;
  animation: gi-shimmer 1.8s linear infinite;
}
@keyframes gi-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -40% 0; }
}
.gi-textarea {
  display: block;
  width: 100%;
  min-height: 21px;
  max-height: 84px;
  padding: 0;
  margin: 0;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--text-1);
  font: 500 var(--fs-xl)/21px var(--font-sans, system-ui);
  overflow-y: auto;
  user-select: text;
  caret-color: var(--accent);
}
.gi-textarea::placeholder {
  color: var(--text-3);
  opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
  .glow-input.is-contracting :deep(.ag-wrap),
  .glow-input.is-contracting :deep(.ag-halo),
  .gi-thinking {
    animation: none;
  }
}
</style>
