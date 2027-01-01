<template>
  <!-- 思考档位滑块：完整移植 dsh-codex-effort-slider 2.0.7 的视觉与手感
       （蓝紫渐变填充 + 能量层与扫光 + 移动星尘 + 惯性物理拖动 + 刻度） -->
  <div
    ref="rootEl"
    class="ts-root"
    data-energy="0"
    data-twinkle="0"
    data-shape="dot"
    data-reached-ticks="hidden"
  >
    <div
      ref="trackEl"
      class="ts-track"
      role="slider"
      tabindex="0"
      aria-label="思考档位"
      :aria-valuemin="0"
      :aria-valuemax="Math.max(0, levels.length - 1)"
      :aria-valuenow="idx"
      :aria-valuetext="current.name"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @lostpointercapture="onPointerCancel"
      @keydown="onKeydown"
    >
      <div ref="visualsEl" class="ts-visuals" aria-hidden="true">
        <div ref="fillEl" class="ts-fill" />
        <div ref="energyEl" class="ts-energy">
          <div class="ts-energy-sweep" />
        </div>
        <span ref="starsEl" class="ts-stars">
          <span class="ts-effects" />
          <span
            v-for="(p, si) in PARTICLES"
            :key="si"
            :ref="(el) => setStarRef(el, si)"
            class="ts-star"
            :class="{ glint: si % 3 === 0 }"
          >
            <span class="ts-star-dot" />
          </span>
        </span>
      </div>
      <span
        v-for="(l, i) in levels"
        :key="l.id"
        class="ts-tick"
        :data-on="i <= idx ? '1' : '0'"
        :style="{ left: posOf(i) }"
        aria-hidden="true"
      />
      <div ref="knobMotionEl" class="ts-knob-motion" aria-hidden="true">
        <div class="ts-knob" />
      </div>
    </div>

    <div class="ts-scale">
      <button
        v-for="(l, i) in levels"
        :key="l.id"
        type="button"
        class="ts-scale-item"
        :class="{ active: i === idx }"
        :style="{ color: activeColor(i) }"
        @click="setIdx(i)"
      >
        {{ l.name }}
      </button>
    </div>
    <p class="ts-desc">{{ current.desc }}</p>
  </div>
</template>

<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: 'medium' },
  levels: {
    type: Array,
    default: () => [
      { id: 'off', name: '关闭', desc: '' },
      { id: 'low', name: '低', desc: '' },
      { id: 'medium', name: '中', desc: '' },
      { id: 'high', name: '高', desc: '' },
      { id: 'max', name: '极高', desc: '' },
    ],
  },
})
const emit = defineEmits(['update:modelValue'])

/* ── 与参考实现一致的常量（几何尺寸走 CSS 变量 --ts-s 等比缩放，基准旋钮半径 21px / 直径 42px） ── */
const ENERGY_START = 1 / 3
const ENERGY_END = 2 / 3
const COLOR_BLUE = [77, 147, 248]
const COLOR_VIOLET = [147, 51, 234]
const COLOR_DEEP = [76, 29, 149]
const COLOR_TEXT_VIOLET = [139, 92, 246]
const STARFIELD_DURATION_FIXED = 2
const STARFIELD_DURATION_SPREAD = 0.08
const STARFIELD_MIN = 0.5
const MOTION = { K: 20, A: 120, k: 40, amax: 240, vmax: 6, epsX: 0.0015, epsV: 0.02 }
const POINTER_SPEED_EMA = 0.4
const POINTER_STALE_S = 1 / 30
const POINTER_SPEED_TAU = 0.03
const MAX_FRAME_DT = 0.05
const PARTICLE_UPDATE_MS = 1000 / 30
/* 22 颗星尘的纵向位置与动画相位（取自参考实现，黄金比例错峰） */
const PARTICLES = [
  { y: 52, phase: 0.6180339887498949 }, { y: 84, phase: 0.2360679774997898 },
  { y: 64, phase: 0.8541019662496847 }, { y: 16, phase: 0.4721359549995796 },
  { y: 92, phase: 0.09016994374947451 }, { y: 44, phase: 0.7082039324993694 },
  { y: 76, phase: 0.3262379212492643 }, { y: 56, phase: 0.9442719099991592 },
  { y: 88, phase: 0.5623058987490541 }, { y: 40, phase: 0.18033988749894903 },
  { y: 36, phase: 0.7983738762488439 }, { y: 68, phase: 0.41640786499873883 },
  { y: 48, phase: 0.03444185374863373 }, { y: 80, phase: 0.6524758424985286 },
  { y: 32, phase: 0.27050983124842354 }, { y: 28, phase: 0.8885438199983184 },
  { y: 60, phase: 0.5065778087482133 }, { y: 12, phase: 0.12461179749810825 },
  { y: 72, phase: 0.7426457862480031 }, { y: 24, phase: 0.36067977499789805 },
  { y: 20, phase: 0.978713763747793 }, { y: 8, phase: 0.5967477524976879 },
]
/* ── 数学与配色 ── */
const clamp01 = (v) => (!(v > 0) ? 0 : v > 1 ? 1 : v)
const clampAbs = (v, limit) => (v > limit ? limit : v < -limit ? -limit : v)
function pctFromIndex(index, count) {
  if (count <= 0) return 0
  if (count === 1) return 1
  const safe = Math.max(0, Math.min(count - 1, index))
  return safe / (count - 1)
}
function indexFromPct(pct, count) {
  if (count <= 1) return 0
  return Math.max(0, Math.min(count - 1, Math.round(clamp01(pct) * (count - 1))))
}
function mixColor(from, to, t) {
  const k = clamp01(t)
  return [
    Math.round(from[0] + (to[0] - from[0]) * k),
    Math.round(from[1] + (to[1] - from[1]) * k),
    Math.round(from[2] + (to[2] - from[2]) * k),
  ]
}
const rgbOf = (c) => `rgb(${c[0]},${c[1]},${c[2]})`
function fillChannelsFor(pct) {
  const t = clamp01(pct)
  if (t <= ENERGY_START) return COLOR_BLUE
  if (t <= ENERGY_END) return mixColor(COLOR_BLUE, COLOR_VIOLET, (t - ENERGY_START) / (ENERGY_END - ENERGY_START))
  return mixColor(COLOR_VIOLET, COLOR_DEEP, (t - ENERGY_END) / (1 - ENERGY_END))
}
function energyFor(pct) {
  return clamp01((clamp01(pct) - ENERGY_START) / (1 - ENERGY_START))
}
function speedFor(pct) {
  return Math.min(2, Math.max(0.55, 3 * clamp01(pct) - 1))
}
function isOffLevel(level) {
  if (!level) return false
  for (const c of [level.id, level.name]) {
    if (typeof c !== 'string') continue
    const flat = c.replace(/\s+/g, '').toLowerCase()
    if (flat === 'off' || flat === 'none' || flat === '关闭' || flat === '无') return true
  }
  return false
}
function levelTextColor(pct, level) {
  if (isOffLevel(level)) return ''
  return rgbOf(mixColor(COLOR_BLUE, COLOR_TEXT_VIOLET, energyFor(pct)))
}
function knobOffsetOf(pct) {
  const t = Math.round(clamp01(pct) * 10000) / 10000
  return `calc(var(--ts-knob-r) + ${t} * (100% - var(--ts-knob)))`
}
function fillBackgroundFor(pct) {
  return `linear-gradient(90deg, ${rgbOf(COLOR_BLUE)}, ${rgbOf(fillChannelsFor(pct))})`
}

/* ── 星尘参数 ── */
const starHash01 = (index, salt) => (((((index + 1) * salt * 2654435761) % 4294967296) >>> 8) % 1000) / 1000
const starBrightnessFor = (index) => STARFIELD_MIN + (1 - STARFIELD_MIN) * starHash01(index, 61)
function starDurationFor(index) {
  const spread = 1 - STARFIELD_DURATION_SPREAD + 2 * STARFIELD_DURATION_SPREAD * starHash01(index, 29)
  return STARFIELD_DURATION_FIXED * spread
}
function starDelayFor(index, duration) {
  const particle = PARTICLES[index]
  const phase = particle && typeof particle.phase === 'number' ? particle.phase : 0
  const jitter = starHash01(index, 53) * 0.03
  return -((phase + jitter) % 1) * duration
}
function starLayerOpacityFor(pct) {
  return 0.6 + 0.4 * energyFor(pct)
}

/* ── 运动引擎（参考实现同一套连续力律 + 松手吸附） ── */
function snapOnRelease(m, target, mode) {
  m.target = target
  if (mode !== 'quick' && mode !== 'full') return
  m.v = m.a = 0
  m.snap = m.x === target ? null : {
    from: m.x, elapsed: 0, duration: mode === 'quick' ? 0.14 : 0.21,
  }
}
function motionSettled(m, p) {
  return !m.snap && Math.abs(m.target - m.x) < p.epsX && Math.abs(m.v) < p.epsV
}
function motionStep(m, dt, p) {
  if (m.snap) {
    const snap = m.snap
    snap.elapsed += dt
    const remaining = Math.max(0, 1 - snap.elapsed / snap.duration)
    m.x = m.target + (snap.from - m.target) * remaining * remaining
    if (remaining === 0) m.snap = null
    return m
  }
  const e = m.target - m.x
  let vAbs = p.K * Math.abs(e)
  const brake = Math.sqrt(2 * p.A * Math.abs(e))
  if (brake < vAbs) vAbs = brake
  if (vAbs > p.vmax) vAbs = p.vmax
  const vDesired = e > 0 ? vAbs : (e < 0 ? -vAbs : 0)
  m.a = clampAbs(p.k * (vDesired - m.v), p.amax)
  m.v = clampAbs(m.v + m.a * dt, p.vmax)
  if (e !== 0 && Math.abs(m.v * dt) >= Math.abs(e)) {
    m.x = m.target
    m.v = 0
    m.a = 0
    return m
  }
  const xRaw = m.x + m.v * dt
  const xClamped = xRaw < 0 ? 0 : xRaw > 1 ? 1 : xRaw
  if (xClamped !== xRaw && ((xClamped === 0 && m.v < 0) || (xClamped === 1 && m.v > 0))) {
    m.v = 0
    m.a = 0
  }
  m.x = xClamped
  if (motionSettled(m, p)) {
    m.x = m.target
    m.v = 0
    m.a = 0
  }
  return m
}
function decayPointerSpeed(vPtr, sinceS, staleS, tau) {
  if (!(sinceS > staleS)) return vPtr
  return vPtr * Math.exp(-(sinceS - staleS) / tau)
}
const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now())
const scheduleFrame = (cb) => ({ raf: true, id: requestAnimationFrame(cb) })
const cancelFrame = (h) => { if (h && h.raf) cancelAnimationFrame(h.id) }

/* ── 状态与 DOM 引用 ── */
const rootEl = ref(null)
const trackEl = ref(null)
const visualsEl = ref(null)
const fillEl = ref(null)
const energyEl = ref(null)
const starsEl = ref(null)
const knobMotionEl = ref(null)

const starEls = []
const starSlots = []

function setStarRef(el, i) {
  if (el) starEls[i] = el
  else starEls[i] = null
}

const initialIdx = () => {
  const i = props.levels.findIndex((l) => l.id === props.modelValue)
  return i < 0 ? Math.min(2, Math.max(0, props.levels.length - 1)) : i
}
const idx = ref(initialIdx())
const current = computed(() => props.levels[idx.value] || props.levels[0] || { id: '', name: '', desc: '' })

const posOf = (i) => knobOffsetOf(pctFromIndex(i, props.levels.length))
const activeColor = (i) => levelsTextColor(i)
function levelsTextColor(i) {
  const lv = props.levels[i]
  if (!lv) return ''
  return levelTextColor(pctFromIndex(i, props.levels.length), lv) || undefined
}

const motion = { x: pctFromIndex(initialIdx(), props.levels.length), v: 0, a: 0, target: 0, vPtr: 0, snap: null }
let frameHandle = null
let lastTs = 0
let activePointerId = null
let lastPtrPct = null
let lastPointerAt = 0
let snapIndex = null
let dragStartIndex = 0
let starEnergy
let positionPct
let starGlow = 1
let particlePaintAt = 0

function cacheStarAnimations(stars) {
  for (let i = 0; i < stars.length; i++) {
    const star = stars[i]
    if (star.animations && star.animations.length) continue
    if (typeof star.el.getAnimations === 'function') star.animations = star.el.getAnimations()
  }
}
function setStarRate(star, rate) {
  if (!star.animations) return
  for (let i = 0; i < star.animations.length; i++) {
    const animation = star.animations[i]
    if (animation.playbackRate !== rate) animation.playbackRate = rate
  }
}
function paintStar(slot, glow) {
  const brightness = (slot.brightness * glow).toFixed(3)
  if (brightness !== slot.b) {
    slot.b = brightness
    slot.dot.style.setProperty('--ts-b', brightness)
  }
  const opacity = (slot.visibility * (0.7 + 0.3 * slot.brightness)).toFixed(3)
  if (slot.opacity !== opacity) {
    slot.opacity = opacity
    slot.dot.style.opacity = opacity
  }
}

/* 每颗星穿过轨道后换一条轨道带与亮度，保持星野分布均匀 */
function nextStarPass(event) {
  if (!event || event.animationName !== 'ts-star-sweep' || !starSlots.length) return
  const slot = starSlots.find((p) => p.el === event.target)
  if (!slot) return
  const turn = slot.index + (++slot.lap) * starSlots.length
  const population = [0, 0, 0, 0]
  for (let i = 0; i < starSlots.length; i++) population[starSlots[i].band] += 1 + starSlots[i].visibility
  const first = (slot.band + 1 + Math.floor(starHash01(turn, 73) * 3)) % 4
  let band = first
  for (let j = 1; j < 4; j++) {
    const candidate = (first + j) % 4
    if (candidate !== slot.band && population[candidate] < population[band]) band = candidate
  }
  slot.band = band
  slot.el.style.top = (8 + 21 * (band + starHash01(turn, 113))).toFixed(2) + '%'
  slot.brightness = (starBrightnessFor(slot.index) + starBrightnessFor(turn)) / 2
  paintStar(slot, starGlow)
  if (slot.visibility === 0) {
    const peer = starSlots[(slot.index + 1 + Math.floor(starHash01(turn, 97) * (starSlots.length - 1))) % starSlots.length]
    if (peer.visibility === 0) {
      const rank = slot.rank
      slot.rank = peer.rank
      peer.rank = rank
    }
  }
}

/* ── 绘制 ── */
function paintPosition(pct, count, time) {
  if (!rootEl.value || !visualsEl.value || !starsEl.value || !knobMotionEl.value || !fillEl.value) return
  const energy = energyFor(pct)
  const energyChanged = starEnergy === undefined || (starEnergy > 0) !== (energy > 0)
  starEnergy = energy
  const moved = positionPct !== pct
  if (moved) {
    const offset = knobOffsetOf(pct)
    positionPct = pct
    knobMotionEl.value.style.transform = `translateX(${pct * 100}%)`
    visualsEl.value.style.setProperty('--ts-fill-edge', offset)
    rootEl.value.style.setProperty('--ts-energy', String(energy))
  }
  if (moved || !fillEl.value.style.backgroundImage) {
    fillEl.value.style.backgroundImage = fillBackgroundFor(pct)
  }
  if (energyChanged) rootEl.value.setAttribute('data-energy', energy > 0 ? '1' : '0')

  if (time !== undefined && !energyChanged && time - particlePaintAt < PARTICLE_UPDATE_MS) return
  particlePaintAt = time
  starsEl.value.style.opacity = starLayerOpacityFor(pct).toFixed(3)
  const anchor = count > 1 ? pctFromIndex(1, count) : 0
  const progress = anchor < 1 ? clamp01((pct - anchor) / (1 - anchor)) : pct
  const glow = 0.45 + 0.55 * progress
  starGlow = glow
  const rate = speedFor(pct)
  cacheStarAnimations(starSlots)
  for (let i = 0; i < starSlots.length; i++) {
    const p = starSlots[i]
    p.visibility = clamp01((progress - p.rank / starSlots.length) / 0.22)
    paintStar(p, glow)
    setStarRate(p, rate)
  }
}
function render(pct, time) {
  const count = props.levels.length
  const shownPct = typeof pct === 'number' ? pct : pctFromIndex(idx.value, count)
  paintPosition(shownPct, count, time)
}

/* ── 帧循环 ── */
function startFrames() {
  if (frameHandle !== null) return
  lastTs = nowMs()
  const step = (ts) => {
    frameHandle = null
    const dt = Math.min(MAX_FRAME_DT, Math.max(0.001, (ts - lastTs) / 1000))
    lastTs = ts
    motion.vPtr = decayPointerSpeed(motion.vPtr, (ts - lastPointerAt) / 1000, POINTER_STALE_S, POINTER_SPEED_TAU)
    motionStep(motion, dt, MOTION)
    if (motionSettled(motion, MOTION)) {
      motion.x = motion.target
      motion.v = 0
      motion.a = 0
      if (activePointerId !== null) {
        render(motion.x)
        return
      }
      snapIndex = null
      render()
      return
    }
    render(motion.x, ts)
    frameHandle = scheduleFrame(step)
  }
  frameHandle = scheduleFrame(step)
}

/* ── 档位切换与外部同步 ── */
function emitIndex(next) {
  if (next === idx.value) return
  idx.value = next
  emit('update:modelValue', props.levels[next].id)
}
function resetPosition(nextIndex, emitChange = false) {
  const count = props.levels.length
  const safe = Math.max(0, Math.min(count - 1, nextIndex))
  if (safe !== idx.value) {
    idx.value = safe
    if (emitChange) emit('update:modelValue', props.levels[safe].id)
  }
  motion.snap = null
  cancelFrame(frameHandle)
  frameHandle = null
  motion.x = pctFromIndex(safe, count)
  motion.v = 0
  motion.a = 0
  motion.target = motion.x
  motion.vPtr = 0
  snapIndex = null
  render()
}
function setIdx(i) {
  moveByStep(i)
}
function moveByStep(next) {
  const count = props.levels.length
  const safe = Math.max(0, Math.min(count - 1, next))
  emitIndex(safe)
  motion.snap = null
  snapIndex = safe
  motion.target = pctFromIndex(safe, count)
  render(motion.x)
  startFrames()
}
watch(() => props.modelValue, (val) => {
  const next = props.levels.findIndex((l) => l.id === val)
  if (next < 0 || next === idx.value) return
  resetPosition(next)
})
watch(() => props.levels, () => {
  let next = props.levels.findIndex((l) => l.id === props.modelValue)
  if (next < 0) next = Math.min(idx.value, Math.max(0, props.levels.length - 1))
  resetPosition(next)
}, { deep: true })

/* ── 指针交互 ── */
function pctAt(clientX) {
  const el = trackEl.value
  if (!el) return null
  const rect = el.getBoundingClientRect()
  // 轨道高度 = 旋钮直径（随 --ts-s 缩放），取渲染后的高度换算半径，保证缩放下手感一致
  const knobR = rect.height / 2
  const usable = rect.width - knobR * 2
  if (!(usable > 0)) return null
  return clamp01((clientX - rect.left - knobR) / usable)
}
function onMove(event) {
  const count = props.levels.length
  if (count <= 1) return
  const pct = pctAt(event.clientX)
  if (pct === null || pct === lastPtrPct) return
  const now = nowMs()
  const dtPtr = (now - lastPointerAt) / 1000
  if (lastPtrPct !== null && dtPtr > 0.001) {
    const raw = (pct - lastPtrPct) / dtPtr
    motion.vPtr = motion.vPtr * (1 - POINTER_SPEED_EMA) + clampAbs(raw, MOTION.vmax) * POINTER_SPEED_EMA
  }
  motion.snap = null
  lastPtrPct = pct
  lastPointerAt = now
  motion.target = pct
  const next = indexFromPct(pct, count)
  if (next !== idx.value) emitIndex(next)
  render(motion.x)
  if (motion.x !== motion.target) startFrames()
}
function onPointerDown(event) {
  if (event.button !== undefined && event.button !== 0) return
  if (activePointerId !== null) return
  try {
    trackEl.value?.setPointerCapture(event.pointerId)
  } catch { /* 合成事件无捕获句柄时忽略 */ }
  activePointerId = event.pointerId
  dragStartIndex = idx.value
  snapIndex = null
  lastPtrPct = null
  onMove(event)
}
function onPointerMove(event) {
  if (event.pointerId !== activePointerId) return
  if (event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
    endDrag(event)
    return
  }
  onMove(event)
}
function endDrag(event) {
  if (activePointerId === null || (event && event.pointerId !== activePointerId)) return
  activePointerId = null
  const count = props.levels.length
  snapIndex = idx.value
  snapOnRelease(motion, pctFromIndex(idx.value, count), 'full')
  if (motion.snap) lastTs = nowMs()
  motion.vPtr = 0
  render(motion.x)
  startFrames()
}
function onPointerUp(event) {
  endDrag(event)
}
function cancelDrag(event) {
  if (activePointerId === null || (event && event.pointerId !== undefined && event.pointerId !== activePointerId)) return
  activePointerId = null
  try {
    trackEl.value?.releasePointerCapture(event.pointerId)
  } catch { /* 忽略 */ }
  resetPosition(dragStartIndex, true)
}
function onPointerCancel(event) {
  cancelDrag(event)
}
function onBlurWindow() {
  cancelDrag()
}

/* ── 键盘 ── */
function onKeydown(event) {
  const count = props.levels.length
  let next = null
  if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = Math.max(0, idx.value - 1)
  else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(count - 1, idx.value + 1)
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = count - 1
  else return
  event.preventDefault()
  moveByStep(next)
}

/* ── 生命周期 ── */
onMounted(() => {
  starSlots.length = 0
  for (let i = 0; i < starEls.length; i++) {
    const el = starEls[i]
    if (!el) continue
    const dot = el.firstElementChild
    const def = { top: PARTICLES[i].y, brightness: starBrightnessFor(i) }
    el.style.setProperty('--ts-glint-period', (1.7 + 1.4 * starHash01(i, 47)) + 's')
    el.style.setProperty('--ts-glint-delay', (-3 * starHash01(i, 79)) + 's')
    el.style.top = def.top + '%'
    dot.style.setProperty('--ts-b', def.brightness.toFixed(3))
    const duration = starDurationFor(i)
    el.style.animationDuration = duration.toFixed(3) + 's'
    el.style.animationDelay = starDelayFor(i, duration).toFixed(3) + 's'
    starSlots.push({
      el, dot, index: i, rank: i, lap: 0,
      band: Math.min(3, Math.floor((PARTICLES[i].y - 8) / 21)),
      brightness: def.brightness, visibility: 0, b: undefined, opacity: undefined, animations: null,
    })
  }
  starsEl.value?.addEventListener('animationiteration', nextStarPass)
  window.addEventListener('blur', onBlurWindow)
  resetPosition(idx.value)
})
onBeforeUnmount(() => {
  cancelFrame(frameHandle)
  frameHandle = null
  starsEl.value?.removeEventListener('animationiteration', nextStarPass)
  window.removeEventListener('blur', onBlurWindow)
})
</script>

<style scoped>
.ts-root {
  /* --ts-s：整体等比缩放系数（轨道高度 / 旋钮 / 圆角都按它换算，默认 0.8 比参考稿小一圈） */
  --ts-s: 0.8;
  --ts-knob: calc(42px * var(--ts-s));
  --ts-knob-r: calc(21px * var(--ts-s));
  --ts-fill-edge: calc(var(--ts-knob-r) + 0 * (100% - var(--ts-knob)));
  --ts-energy: 0;
  --ts-glow: 168, 85, 247;
  user-select: none;
  -webkit-user-select: none;
}
.ts-track {
  position: relative;
  box-sizing: border-box;
  height: var(--ts-knob);
  margin-top: 2px;
  border-radius: calc(17px * var(--ts-s));
  background: rgba(15, 17, 21, 0.08);
  cursor: pointer;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.ts-track:focus-visible {
  outline: 2px solid var(--accent, #4d93f8);
  outline-offset: 2px;
}
.ts-root[data-energy='1'] .ts-track {
  box-shadow: 0 0 calc(var(--ts-energy, 0) * 16px) rgba(var(--ts-glow, 168, 85, 247), 0.5);
}
.ts-visuals {
  position: absolute;
  inset: 0;
  height: 100%;
  clip-path: inset(0 calc(100% - var(--ts-fill-edge)) 0 0);
  pointer-events: none;
}
.ts-fill {
  position: absolute;
  inset: 0;
  border-radius: var(--ts-knob-r) 0 0 var(--ts-knob-r);
  background-size: var(--ts-fill-edge) 100%;
  background-repeat: no-repeat;
}
.ts-energy {
  position: absolute;
  inset: 0;
  border-radius: var(--ts-knob-r) 0 0 var(--ts-knob-r);
  overflow: hidden;
  opacity: var(--ts-energy, 0);
  transition: opacity 0.2s ease;
  background-image: linear-gradient(90deg, #3b1178 0%, #6d28d9 30%, #9333ea 62%, #c084fc 100%);
  background-size: var(--ts-fill-edge) 100%;
  background-repeat: no-repeat;
}
.ts-energy-sweep {
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, transparent 18%, rgba(255, 255, 255, 0.3) 50%, transparent 82%);
  transform: translateX(100%);
  animation: ts-sweep 2.4s linear infinite;
}
.ts-stars {
  position: absolute;
  inset: 0;
  border-radius: var(--ts-knob-r) 0 0 var(--ts-knob-r);
  overflow: hidden;
  transition: opacity 0.2s ease;
}
.ts-effects {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.ts-star {
  position: absolute;
  left: 0;
  right: 0;
  height: 3px;
  margin-top: -1.5px;
  pointer-events: none;
  animation-name: ts-star-sweep;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}
.ts-star-dot {
  position: absolute;
  left: 100%;
  top: 0;
  width: 3px;
  height: 3px;
  margin-left: -1.5px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 4px rgba(255, 255, 255, 0.85);
  opacity: var(--ts-b, 1);
  transform: scale(var(--ts-b, 1));
  transition: opacity 0.14s linear;
}
.ts-root[data-energy='0'] .ts-star,
.ts-root[data-energy='0'] .ts-energy-sweep {
  animation-play-state: paused;
}
@keyframes ts-star-sweep {
  0% { transform: translate3d(0, 0, 0); opacity: 0; }
  6% { opacity: 1; }
  94% { opacity: 1; }
  100% { transform: translate3d(-100%, 0, 0); opacity: 0; }
}
@keyframes ts-sweep {
  0% { transform: translateX(100%); }
  100% { transform: translateX(-100%); }
}
.ts-tick {
  position: absolute;
  top: 50%;
  width: 3px;
  height: 3px;
  margin: -1.5px 0 0 -1.5px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--text-1, #0f1115) 26%, transparent);
  pointer-events: none;
}
.ts-tick[data-on='1'] {
  background: rgba(255, 255, 255, 0.5);
}
.ts-root[data-reached-ticks='hidden'] .ts-tick[data-on='1'] {
  display: none;
}
.ts-knob-motion {
  position: absolute;
  height: 100%;
  inset: 0 var(--ts-knob-r);
  pointer-events: none;
}
.ts-knob {
  position: absolute;
  top: 50%;
  left: 0;
  width: var(--ts-knob);
  height: var(--ts-knob);
  margin: calc(var(--ts-knob-r) * -1) 0 0 calc(var(--ts-knob-r) * -1);
  border-radius: calc(15px * var(--ts-s));
  background: #fff;
  box-shadow: 0 1px 5px rgba(0, 0, 0, 0.34), 0 0 0 0.5px rgba(0, 0, 0, 0.06);
  pointer-events: none;
}
.ts-scale {
  display: flex;
  justify-content: space-between;
  padding: 8px 4px 0;
}
.ts-scale-item {
  font: 500 var(--fs-sm)/1.2 var(--font-sans, system-ui);
  color: var(--text-3, #76756f);
  background: none;
  border: none;
  padding: 2px 4px;
  border-radius: 6px;
  cursor: pointer;
  transition: color 0.2s ease, transform 0.2s ease;
}
.ts-scale-item:hover {
  color: var(--text-1, #141413);
}
.ts-scale-item.active {
  font-weight: 700;
  transform: translateY(-1px);
}
.ts-desc {
  margin-top: 7px;
  font: 500 var(--fs-sm)/1.45 var(--font-sans, system-ui);
  color: var(--text-3, #76756f);
}
@media (prefers-reduced-motion: reduce) {
  .ts-energy { transition: none; }
  .ts-energy-sweep { display: none; }
}
</style>
