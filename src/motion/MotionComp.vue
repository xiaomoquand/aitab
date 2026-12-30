<template>
  <div
    ref="wrap"
    class="motion-comp"
    :class="[{ 'is-block': block }, `mc-${comp}`]"
    :style="wrapStyle"
  >
    <div ref="host" class="motion-comp__host" :style="hostStyle" v-html="entry.html"></div>
  </div>
</template>

<script setup>
/* 动效组件库通用包装器
   - 原样渲染组件 HTML 本体（library.js），不改动根类名与 data-comp
   - 挂载后用「单实例作用域初始化器」只初始化这一个根节点，避免重复绑定
   - 文案 / 属性 / CSS 变量通过 patches、vars 覆盖（对应文档里的「可替换文案选择器表」）
   - 缩放用 transform 实现，组件内部按 offsetWidth 量尺寸，缩放不会算错 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { MOTION_LIBRARY } from './library.js'
import { initSingleMotionComp } from './initMotionComp.js'

const props = defineProps({
  comp: { type: String, required: true },
  scale: { type: Number, default: 1 },
  block: { type: Boolean, default: false },
  noScript: { type: Boolean, default: false },
  // [{ sel, text | html, attr: { name: value }, style: { '--x': 'v' } }]
  patches: { type: Array, default: () => [] },
  // { '--color-primary': '#6d5dfc' }
  vars: { type: Object, default: () => ({}) },
  // 需要从根节点转发出来的自定义事件名，例如 ['segment']
  events: { type: Array, default: () => [] },
  // 脚本内文案替换：[['const TEXT = ...', 'const TEXT = ...']]，仅整串字面量替换
  scriptReplace: { type: Array, default: () => [] },
})

const emit = defineEmits(['ready', 'segment'])

const wrap = ref(null)
const host = ref(null)
const rootEl = ref(null)
const size = ref({ w: 0, h: 0 })

const entry = computed(() => MOTION_LIBRARY[props.comp] || { html: '', js: '', rootClass: '', needsScript: false })

const wrapStyle = computed(() => {
  if (props.scale === 1 || !size.value.w) return undefined
  return {
    width: Math.round(size.value.w * props.scale) + 'px',
    height: Math.round(size.value.h * props.scale) + 'px',
  }
})
const hostStyle = computed(() =>
  props.scale === 1 ? undefined : { transform: `scale(${props.scale})`, transformOrigin: '0 0' },
)

let dispose = null
let ro = null
let boundEvents = []

function applyVars() {
  if (!rootEl.value) return
  for (const [k, v] of Object.entries(props.vars || {})) {
    if (v === null || v === undefined || v === '') rootEl.value.style.removeProperty(k)
    else rootEl.value.style.setProperty(k, String(v))
  }
}

function applyPatches(second = false) {
  if (!rootEl.value) return
  for (const p of props.patches || []) {
    if (!p || !p.sel) continue
    // once：只在初始化前套用，避免重建脚本已持有引用的节点
    if (second && p.once) continue
    const matched = [...rootEl.value.querySelectorAll(p.sel)]
    const targets = p.index === undefined ? matched : matched[p.index] ? [matched[p.index]] : []
    targets.forEach((node) => {
      if (p.attr) {
        for (const [k, v] of Object.entries(p.attr)) {
          if (v === null || v === false) node.removeAttribute(k)
          else node.setAttribute(k, String(v))
        }
      }
      if (p.addClass) node.classList.add(...[].concat(p.addClass))
      if (p.removeClass) node.classList.remove(...[].concat(p.removeClass))
      if (p.html !== undefined) node.innerHTML = p.html
      else if (p.text !== undefined) node.textContent = p.text
      if (p.style) {
        for (const [k, v] of Object.entries(p.style)) node.style.setProperty(k, String(v))
      }
      if (p.remove) node.remove()
    })
  }
}

function syncSize() {
  if (!rootEl.value) return
  size.value = { w: rootEl.value.offsetWidth, h: rootEl.value.offsetHeight }
}

function teardown() {
  boundEvents.forEach(([name, fn]) => rootEl.value?.removeEventListener(name, fn))
  boundEvents = []
  if (ro) {
    ro.disconnect()
    ro = null
  }
  if (dispose) {
    dispose()
    dispose = null
  }
}

function setup() {
  const root = host.value?.firstElementChild
  if (!root) return
  rootEl.value = root
  applyVars()
  applyPatches()
  if (entry.value.needsScript && !props.noScript) {
    dispose = initSingleMotionComp(entry.value.js, root, entry.value.rootClass, props.scriptReplace)
    // 有的组件（如液态底栏）由脚本生成内部节点，初始化后再套一次文案补丁
    applyPatches(true)
  }
  for (const name of props.events || []) {
    const fn = (e) => emit(name, e.detail, e)
    root.addEventListener(name, fn)
    boundEvents.push([name, fn])
  }
  syncSize()
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => syncSize())
    ro.observe(root)
  }
  emit('ready', root)
}

onMounted(setup)
onBeforeUnmount(teardown)

watch(
  () => props.comp,
  async () => {
    teardown()
    rootEl.value = null
    await nextTick()
    setup()
  },
)
watch(() => props.vars, applyVars, { deep: true })
watch(() => props.patches, applyPatches, { deep: true })
watch(() => props.scale, syncSize)

/* 供父组件调用组件挂在根 DOM 上的实例方法，例如 call('lsGo', 2) */
function call(name, ...args) {
  const root = rootEl.value
  if (!root || typeof root[name] !== 'function') return undefined
  return root[name](...args)
}

defineExpose({ root: rootEl, call, syncSize })
</script>
