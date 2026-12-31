<template>
  <TabsRoot v-model="model" class="ui-tabs" :class="{ fill }" :orientation="orientation">
    <TabsList class="ui-tabs-list" ref="listEl" :aria-label="label">
      <motion.span class="ui-tabs-ind" aria-hidden="true" :animate="ind" :transition="spring.bouncy" />
      <TabsTrigger v-for="(t, i) in tabs" :key="t.value" class="ui-tabs-trigger" :value="t.value" :ref="(el) => (triggerEls[i] = el)">
        <Icon v-if="t.icon" :name="t.icon" :size="14" />
        <span>{{ t.label }}</span>
      </TabsTrigger>
    </TabsList>
    <div v-for="t in tabs" :key="t.value" v-show="model === t.value" role="tabpanel" class="ui-tabs-panel">
      <slot :name="t.value" :value="t.value" />
    </div>
  </TabsRoot>
</template>

<script setup>
/**
 * 分段页签：reka-ui Tabs（方向键 / 角色语义）+ motion-v 弹簧指示条。
 * 指示条位置用触发器的 offsetLeft / offsetWidth（布局像素，不受外层 scale 影响），
 * 不用 layout / layoutId（它们按视口像素测量，在缩放容器里会偏移）。
 */
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import { TabsRoot, TabsList, TabsTrigger } from 'reka-ui'
import { motion } from 'motion-v'
import { spring } from '../../animation/presets.js'
import Icon from '../Icon.vue'

const props = defineProps({
  tabs: { type: Array, required: true }, // [{ value, label, icon? }]
  label: { type: String, default: '' },
  fill: { type: Boolean, default: true },
  orientation: { type: String, default: 'horizontal' },
})
const model = defineModel({ type: [String, Number], default: undefined })

const listEl = ref(null)
const triggerEls = ref([])
const ind = ref({ x: 0, width: 0, opacity: 0 })

async function measure() {
  await nextTick()
  const i = props.tabs.findIndex((t) => t.value === model.value)
  // 函数 ref 挂在组件上拿到的是组件实例，真实 DOM 在 $el
  const raw = triggerEls.value[i]
  const el = raw?.$el ?? raw
  const listRaw = listEl.value
  const list = listRaw?.$el ?? listRaw
  if (!el || !list) return
  ind.value = { x: el.offsetLeft, width: el.offsetWidth, opacity: 1 }
}

watch(() => [model.value, props.tabs.length], measure, { immediate: true })
onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && listEl.value) {
    const list = listEl.value.$el ?? listEl.value
    new ResizeObserver(measure).observe(list)
  }
})
</script>

<style scoped>
.ui-tabs {
  display: flex;
  flex-direction: column;
  width: 100%;
}
.ui-tabs-panel {
  outline: none;
}
</style>
