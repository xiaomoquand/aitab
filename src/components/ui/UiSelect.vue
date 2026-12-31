<template>
  <SelectRoot v-model="model" :open="open" :disabled="disabled" @update:open="onUpdate">
    <SelectTrigger as-child>
      <button class="ui-select" type="button" :disabled="disabled" :aria-label="label">
        <SelectValue :placeholder="placeholder" />
        <Icon name="chevron-down" :size="12" class="ui-select-caret" />
      </button>
    </SelectTrigger>
    <!-- 关闭后延迟卸载，退场动画在同一批元素上跑完（Portal 不能用 AnimatePresence 包） -->
    <SelectPortal v-if="rendered" to=".popper-layer" force-mount>
      <SelectContent
        class="ui-popper-anchor"
        :class="{ 'is-closed': !open }"
        force-mount
        position-strategy="absolute"
        side="bottom"
        side-offset="4"
        :avoid-collisions="true"
        :collision-padding="8"
        :style="{ zIndex: 'var(--z-menu)' }"
        @close-auto-focus="onUpdate(false)"
        @interact-outside="onUpdate(false)"
      >
        <motion.div
          class="ui-popper ui-select-popper"
          :class="{ 'is-closed': !open }"
          :initial="{ opacity: 0, scale: 0.96 }"
          :animate="open ? { opacity: 1, scale: 1, transition: spring.snappy } : { opacity: 0, scale: 0.96, transition: tween.in }"
        >
          <SelectViewport>
            <SelectItem v-for="o in options" :key="String(o.value)" :value="o.value" class="ui-menu-item">
              <SelectItemIndicator class="ui-select-ind">
                <Icon name="check" :size="14" />
              </SelectItemIndicator>
              <SelectItemText>{{ o.label }}</SelectItemText>
            </SelectItem>
          </SelectViewport>
        </motion.div>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

<script setup>
/**
 * 下拉选择：reka-ui Select（类型ahead / 方向键 / 表单语义）。
 * 选项面板与 UiMenu / UiPopover 同一套材质与进出场动效。
 */
import { ref, watch, onBeforeUnmount } from 'vue'
import {
  SelectRoot, SelectTrigger, SelectValue, SelectPortal, SelectContent, SelectViewport,
  SelectItem, SelectItemText, SelectItemIndicator,
} from 'reka-ui'
import { motion } from 'motion-v'
import { spring, tween } from '../../animation/presets.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'
import Icon from '../Icon.vue'

const props = defineProps({
  options: { type: Array, required: true }, // [{ value, label }]
  placeholder: { type: String, default: '请选择' },
  disabled: Boolean,
  label: { type: String, default: '' },
})
const model = defineModel({ type: [String, Number], default: undefined })

/* Reka Select 的 open 状态：用受控 open 以便延迟卸载、播完退场 */
const open = ref(false)
const rendered = ref(false)
let closeTimer = null
function onUpdate(v) {
  open.value = v
}
let stackId = ''
watch(open, (v) => {
  clearTimeout(closeTimer)
  if (v) {
    rendered.value = true
    stackId = `select-${Math.random().toString(36).slice(2, 8)}`
    registerOverlay({ id: stackId, close: () => (open.value = false) })
  } else {
    if (stackId) {
      unregisterOverlay(stackId)
      stackId = ''
    }
    closeTimer = setTimeout(() => { rendered.value = false }, 180)
  }
})
onBeforeUnmount(() => {
  clearTimeout(closeTimer)
  if (stackId) unregisterOverlay(stackId)
})
</script>

<style>
.ui-select {
  display: inline-flex;
  align-items: center;
  gap: var(--g2);
  width: 100%;
  height: var(--ctl-lg);
  padding: 0 var(--g3);
  border-radius: var(--r-lg);
  background: var(--surface-inset);
  font-size: var(--t-body);
  line-height: 1;
  color: var(--text-1);
  text-align: left;
  transition: border-color var(--dur-2) ease, background var(--dur-2) ease, box-shadow var(--dur-2) ease;
  border: 1.5px solid transparent;
}
.ui-select:focus-visible,
.ui-select[data-state='open'] {
  outline: none;
  border-color: var(--accent);
  background: var(--surface);
  box-shadow: 0 0 0 3px var(--accent-soft);
}
.ui-select-caret {
  margin-left: auto;
  color: var(--text-3);
}
.ui-select-popper {
  min-width: var(--reka-popper-anchor-width, 168px);
}
.ui-menu-item[data-state='checked'] {
  color: var(--accent-text);
}
.ui-select-ind {
  display: inline-grid;
  place-items: center;
  width: 14px;
  color: var(--accent-text);
}
.ui-select-ind:empty {
  display: none;
}
</style>
