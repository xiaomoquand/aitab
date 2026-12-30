<template>
  <div ref="wrap" class="motion-panes">
    <div ref="host" class="motion-panes__host" v-html="entry.html"></div>
    <div ref="slotHost" class="motion-panes__slot"><slot /></div>
  </div>
</template>

<script setup>
/* 方向页签外壳：使用组件库 #3 direction-tabs
   - 组件 HTML / CSS / 脚本原样使用；页签文案与图标按文档的选择器替换
   - 组件自带的演示面板内容被清空，改为承载本组件插槽里的 N 个子节点（N = 页签数）
   - 页签切换由组件脚本完成，这里只负责把下标同步给应用 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { MOTION_LIBRARY } from '../../motion/library.js'
import { initSingleMotionComp } from '../../motion/initMotionComp.js'

const props = defineProps({
  // [{ label, icon? }]，数量需与组件面板数一致（3）
  tabs: { type: Array, required: true },
  modelValue: { type: Number, default: 0 },
})

const emit = defineEmits(['update:modelValue', 'change'])

const entry = MOTION_LIBRARY['direction-tabs']
const wrap = ref(null)
const host = ref(null)
const slotHost = ref(null)
const rootEl = ref(null)

let dispose = null
let tabEls = []
let onTabClick = null

function applyTabs() {
  const root = rootEl.value
  if (!root) return
  tabEls = [...root.querySelectorAll('.dt-tab')]
  tabEls.forEach((btn, i) => {
    const meta = props.tabs[i]
    if (!meta) return
    const svg = btn.querySelector('svg')
    if (meta.icon && svg) svg.outerHTML = meta.icon
    else if (!meta.icon && svg) svg.remove()
    // 页签文字是 svg 之后的文本节点
    const textNode = [...btn.childNodes].find((n) => n.nodeType === 3)
    if (textNode) textNode.textContent = meta.label
    else btn.appendChild(document.createTextNode(meta.label))
  })
  const panes = [...root.querySelectorAll('.dt-pane')]
  panes.forEach((pane, i) => {
    if (props.tabs[i]) pane.setAttribute('aria-label', props.tabs[i].label)
  })
}

function fillPanes() {
  const root = rootEl.value
  if (!root || !slotHost.value) return
  const panes = [...root.querySelectorAll('.dt-pane')]
  const nodes = [...slotHost.value.children]
  panes.forEach((pane, i) => {
    pane.replaceChildren()
    if (nodes[i]) pane.appendChild(nodes[i])
  })
  slotHost.value.remove()
}

function goTo(index, instant = false) {
  const root = rootEl.value
  if (!root || typeof root.dtGo !== 'function') return
  root.dtGo(index, instant)
}

onMounted(() => {
  const root = host.value?.firstElementChild
  if (!root) return
  rootEl.value = root
  applyTabs()
  fillPanes()
  dispose = initSingleMotionComp(entry.js, root, entry.rootClass)

  tabEls = [...root.querySelectorAll('.dt-tab')]
  onTabClick = (e) => {
    const i = tabEls.indexOf(e.currentTarget)
    if (i >= 0) {
      emit('update:modelValue', i)
      emit('change', i)
    }
  }
  tabEls.forEach((btn) => btn.addEventListener('click', onTabClick))

  if (props.modelValue !== 0) goTo(props.modelValue, true)
})

onBeforeUnmount(() => {
  tabEls.forEach((btn) => btn.removeEventListener('click', onTabClick))
  if (dispose) dispose()
  dispose = null
})

watch(
  () => props.modelValue,
  (v) => goTo(v, false),
)
watch(
  () => props.tabs,
  () => applyTabs(),
  { deep: true },
)

defineExpose({ root: rootEl, goTo })
</script>

<style>
/* 只做几何适配：页签条铺满内容区；面板内的演示样式（b / small / em）复位，避免影响应用自己的内容 */
.motion-panes {
  display: block;
  min-width: 0;
}
.motion-panes__host {
  min-width: 0;
}
.motion-panes .c-direction-tabs {
  width: 100%;
}
.motion-panes .c-direction-tabs .dt-pane {
  padding: 12px 2px 6px;
}
.motion-panes .c-direction-tabs .dt-pane b {
  display: inline;
  font-size: inherit;
  font-weight: inherit;
}
.motion-panes .c-direction-tabs .dt-pane small {
  display: inline;
  margin-top: 0;
  font-size: inherit;
  color: inherit;
}
.motion-panes .c-direction-tabs .dt-pane em {
  font-style: normal;
  font-size: inherit;
  font-weight: inherit;
  letter-spacing: normal;
  padding: 0;
  margin-left: 0;
  color: inherit;
  background: none;
}
</style>
