<template>
  <button class="ui-iconbtn" :class="[size, { pill }]" :type="type" :disabled="disabled" :aria-label="label" :title="label">
    <slot />
  </button>
</template>

<script setup>
/** 图标按钮：正方形，边长 = 控件高度档（28 / 32 / 36） */
defineProps({
  size: { type: String, default: '' }, // sm | lg | ''
  type: { type: String, default: 'button' },
  disabled: Boolean,
  label: { type: String, default: '' },
  pill: Boolean,
})
</script>
