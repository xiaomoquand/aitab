<template>
  <Teleport to="body">
    <div class="disk-layer">
      <motion.div class="mask" v-bind="variants.overlay" @click="emit('close')" />
      <motion.aside class="sheet" v-bind="variants.drawer" @click.stop>
        <header class="head">
          <UiIconButton label="关闭" @click="emit('close')">
            <Icon name="x" :size="18" />
          </UiIconButton>
          <span class="head-title">文件预览</span>
          <span class="head-src t-footnote">磁盘文件 · 只读</span>
        </header>

        <div class="body">
          <div class="stage">
            <div v-if="kind === 'image'" class="image-wrap">
              <img :key="url" :src="url" :alt="file.name" class="img" />
            </div>

            <video v-else-if="kind === 'video'" :key="url" class="media" controls playsinline :src="url"></video>

            <div v-else-if="kind === 'audio'" class="audio-box card">
              <div class="tile" :style="{ background: meta.color }">
                <Icon name="file-audio" :size="34" color="var(--paper)" />
              </div>
              <p class="audio-name t-body">{{ file.name }}</p>
              <audio :key="url" controls :src="url" style="width: 100%"></audio>
            </div>

            <iframe v-else-if="kind === 'pdf'" :key="url" class="media pdf" :src="url" title="PDF 预览"></iframe>

            <div v-else-if="kind === 'text'" class="text-box card">
              <div v-if="loading" class="hint t-body">正在读取文件…</div>
              <pre v-else-if="text" class="text-pre">{{ text }}</pre>
              <div v-else class="hint t-body">
                {{ textNote || '无法读取文本内容（可能为二进制或受保护文件），可下载后打开' }}
              </div>
            </div>

            <div v-else class="fallback card">
              <div class="tile big" :style="{ background: meta.color }">
                <Icon :name="meta.icon" :size="44" color="var(--paper)" />
              </div>
              <p class="hint t-body">该格式暂不支持在线预览，可下载后用本机程序打开</p>
            </div>
          </div>

          <h3 class="name t-title3">{{ file.name }}</h3>
          <span class="type-label t-footnote">{{ meta.label }} 文件</span>

          <div class="info card">
            <div class="info-row" v-for="row in infoRows" :key="row.k">
              <span class="info-k t-body">{{ row.k }}</span>
              <span class="info-v t-body" :class="{ num: row.num, loc: row.cls === 'loc' }">{{ row.v }}</span>
            </div>
          </div>

          <div class="actions">
            <UiButton variant="primary" block @click="openTab">
              <template #icon><Icon name="expand" :size="15" /></template>
              在新窗口打开
            </UiButton>
            <a class="ui-btn" :href="downloadUrl" :download="file.name">
              <Icon name="download" :size="15" />下载文件
            </a>
          </div>
        </div>
      </motion.aside>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import Icon from '../Icon.vue'
import { motion } from 'motion-v'
import { variants } from '../../animation/presets.js'
import UiButton from '../ui/UiButton.vue'
import UiIconButton from '../ui/UiIconButton.vue'
import { getTypeMeta, formatBytes } from '../../services/fileStore.js'
import { rawUrl, extTypeOf, dateText } from '../../services/diskFs.js'
import { registerOverlay, unregisterOverlay } from '../../composables/useOverlay.js'

const props = defineProps({
  file: { type: Object, required: true },
})
const emit = defineEmits(['close'])

const DRAWER_ID = 'disk-preview-drawer'
const TEXT_MAX_BYTES = 1024 * 1024
const TEXT_CLIP = 30000

const loading = ref(false)
const text = ref('')
const textNote = ref('')
let seq = 0

onMounted(() => {
  registerOverlay({ id: DRAWER_ID, close: () => emit('close') })
})

onBeforeUnmount(() => {
  unregisterOverlay(DRAWER_ID)
})

const meta = computed(() => getTypeMeta(extTypeOf(props.file.name)))
const url = computed(() => rawUrl(props.file.path))
const downloadUrl = computed(() => rawUrl(props.file.path) + '&dl=1')
const kind = computed(() => {
  const t = extTypeOf(props.file.name)
  if (t === 'image' || t === 'video' || t === 'audio' || t === 'pdf' || t === 'text') return t
  return 'fallback'
})

const infoRows = computed(() => {
  const f = props.file
  if (!f) return []
  const parent = f.path.replace(/[\\/][^\\/]+$/, '') || f.path
  return [
    { k: '文件大小', v: formatBytes(f.size), num: true },
    { k: '修改日期', v: dateText(f.mtimeMs), num: true },
    { k: '所在位置', v: parent, cls: 'loc' },
    { k: '文件类型', v: meta.value.label },
    { k: '来源', v: '此电脑（磁盘文件）' },
  ]
})

watch(
  () => [props.file && props.file.path, kind.value],
  async () => {
    const cur = ++seq
    text.value = ''
    textNote.value = ''
    loading.value = false
    if (kind.value !== 'text') return
    if ((props.file.size || 0) > TEXT_MAX_BYTES) {
      textNote.value = '文本超过 1 MB，为流畅起见不在线预览，可下载后打开'
      return
    }
    loading.value = true
    try {
      const r = await fetch(url.value, { cache: 'no-store' })
      if (!r.ok) throw new Error('read-failed')
      const full = await r.text()
      if (cur !== seq) return
      text.value = full.length > TEXT_CLIP ? full.slice(0, TEXT_CLIP) + '\n\n……（内容过长，仅显示前部分）' : full
    } catch {
      if (cur === seq) textNote.value = '读取失败，可下载后打开'
    } finally {
      if (cur === seq) loading.value = false
    }
  },
  { immediate: true }
)

function openTab() {
  window.open(url.value, '_blank')
}
</script>

<style scoped>
.disk-layer {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  justify-content: flex-end;
}
.mask {
  position: absolute;
  inset: 0;
  background: color-mix(in oklch, var(--ink) 34%, transparent);
}
.sheet {
  position: relative;
  width: min(500px, 94vw);
  height: 100%;
  background: var(--paper);
  box-shadow: inset 1px 0 0 var(--rule);
  display: flex;
  flex-direction: column;
}
.head {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--g2);
  padding: var(--g3) var(--g4);
  border-bottom: 1px solid var(--rule);
}
.head-title {
  flex: 1;
  min-width: 0;
  font-size: var(--t-body);
  font-weight: var(--fw-semibold);
}
.head-src {
  color: var(--text-3);
}
.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--g4);
  display: flex;
  flex-direction: column;
  gap: var(--g3);
}
.stage {
  min-height: 220px;
}
.image-wrap {
  border-radius: var(--r-2xl);
  overflow: hidden;
  background: var(--surface-inset);
  display: flex;
  justify-content: center;
}
.img {
  max-width: 100%;
  max-height: 46vh;
  display: block;
}
.media {
  width: 100%;
  border-radius: var(--r-2xl);
  background: var(--ink);
  aspect-ratio: 16 / 9;
}
.media.pdf {
  aspect-ratio: auto;
  height: 52vh;
  background: var(--paper-2);
}
.audio-box {
  padding: var(--g4);
  display: flex;
  flex-direction: column;
  gap: var(--g3);
  align-items: center;
}
.tile {
  width: 72px;
  height: 72px;
  border-radius: var(--r-2xl);
  background: var(--ink);
  display: flex;
  align-items: center;
  justify-content: center;
}
.tile.big {
  width: 96px;
  height: 96px;
}
.audio-name {
  font-weight: var(--fw-semibold);
  word-break: break-all;
  text-align: center;
}
.text-box {
  padding: var(--g3);
}
.text-pre {
  margin: 0;
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 12.5px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 46vh;
  overflow-y: auto;
}
.fallback {
  padding: var(--g6) var(--g4);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--g3);
}
.hint {
  color: var(--text-2);
  text-align: center;
}
.name {
  margin: 0;
  font-weight: var(--fw-bold);
  word-break: break-all;
}
.type-label {
  color: var(--text-3);
  margin-top: calc(var(--g2) * -1);
}
.info {
  padding: var(--g2) var(--g3);
}
.info-row {
  display: flex;
  align-items: baseline;
  gap: var(--g3);
  padding: var(--g1) 0;
}
.info-row + .info-row {
  border-top: 1px solid var(--rule);
}
.info-k {
  flex: none;
  width: 64px;
  color: var(--text-3);
}
.info-v {
  flex: 1;
  min-width: 0;
  word-break: break-all;
}
.info-v.loc {
  font-size: var(--t-footnote);
  color: var(--text-2);
}
.actions {
  display: flex;
  flex-direction: column;
  gap: var(--g2);
  padding-bottom: var(--g2);
}
.actions .ui-btn {
  width: 100%;
  justify-content: center;
}
</style>
