<template>
  <div class="rc-root">
    <!-- 点名统计与设置 -->
    <div class="card rc-top">
      <div class="rc-class-row">
        <div class="rc-stats">
          <span v-if="numberOnly">学号 <b>{{ candidateCount }}</b> 个</span>
          <span v-else>可抽 <b>{{ candidateCount }}</b> 人</span>
          <i></i>
          <span>剩余未点 <b class="accent">{{ remainingCount }}</b> 人</span>
          <i></i>
          <span class="rc-noise" :class="{ on: noiseStatus.external }" :title="noiseTitle">
            <Icon :name="noiseStatus.external ? 'shield-check' : 'cpu'" :size="13" />
            {{ noiseLabel }}
          </span>
        </div>
      </div>
      <div class="rc-opt-row">
        <div class="nr-toggle">
          <UiSwitch v-model="noRepeat" label="不重复点名" />
          <span>不重复点名</span>
        </div>
        <div class="count-chips">
          <span class="lbl">抽取</span>
          <button
            v-for="n in countOptions"
            :key="n"
            class="chip small-chip"
            :class="{ active: count === n }"
            @click="count = n"
          >{{ n }}人</button>
        </div>
      </div>
      <div class="rc-opt-row rc-settings-row">
        <div class="nr-toggle">
          <UiSwitch v-model="numberOnly" label="只抽学号" />
          <span>只抽学号</span>
        </div>
        <div class="range-setter">
          <span class="lbl">学号范围</span>
          <input
            v-model="rangeMinDraft"
            class="range-input"
            type="number"
            min="1"
            max="999"
            inputmode="numeric"
            aria-label="最小学号"
            @change="commitRange"
          />
          <span class="range-sep">—</span>
          <input
            v-model="rangeMaxDraft"
            class="range-input"
            type="number"
            min="1"
            max="999"
            inputmode="numeric"
            aria-label="最大学号"
            @change="commitRange"
          />
          <span class="range-count">{{ numberOnly ? `共 ${candidateCount} 个学号` : `共 ${candidateCount} 人` }}</span>
        </div>
      </div>
    </div>

    <!-- 点名舞台 -->
    <div class="roll-stage" :class="{ rolling: rolling, hasResult: !rolling && picked.length }">
      <div v-if="rolling" class="stage-inner">
        <p class="stage-kicker">正在随机抽取…</p>
        <template v-if="count === 1 && rollingList[0]">
          <div class="roll-num-big">{{ rollingList[0].num }}<small>号</small></div>
          <div v-if="showName(rollingList[0])" class="roll-name-mid">{{ rollingList[0].name }}</div>
        </template>
        <div v-else class="roll-mini-grid">
          <div v-for="(s, i) in rollingList" :key="i" class="roll-mini-card">
            <span>{{ s.num }}号</span>
            <strong v-if="showName(s)">{{ s.name }}</strong>
          </div>
        </div>
      </div>

      <div v-else-if="picked.length" class="stage-inner">
        <p class="stage-kicker result-kicker">本轮结果</p>
        <template v-if="picked.length === 1">
          <div class="result-num">{{ picked[0].num }}<small>号</small></div>
          <div v-if="showName(picked[0])" class="result-name">{{ picked[0].name }}</div>
        </template>
        <div v-else class="result-grid" :class="{ five: picked.length === 5, 'num-only': numberOnly }">
          <div v-for="s in picked" :key="s.num" class="result-card">
            <span class="rc-badge">{{ s.num }}号</span>
            <strong v-if="showName(s)">{{ s.name }}</strong>
          </div>
        </div>
        <p v-if="refilledNote" class="refill-note">{{ refilledNote }}</p>
      </div>

      <div v-else class="stage-inner idle">
        <div class="dice-bubble"><Icon name="dice" :size="40" color="var(--ink)" /></div>
        <div class="idle-title">准备就绪</div>
        <p class="idle-sub">点击下方按钮，随机抽取课堂回答小能手</p>
      </div>
    </div>

    <!-- 主操作按钮 -->
    <div class="rc-actions">
      <!-- 组件库 #7 机械键帽：按下开始抽取 / 立即揭晓 -->
      <div class="rc-keycap-row">
        <MotionComp comp="keycap" :patches="keycapPatches" @ready="onKeycapReady" />
        <p class="rc-keycap-tip">{{ rolling ? '按下立即揭晓' : picked.length ? '再抽一次' : '按下开始点名' }}</p>
      </div>
      <div class="sub-btn-row">
        <button class="btn btn-ghost" @click="fullscreen = true">
          <Icon name="expand" :size="16" /> 全屏点名
        </button>
        <button class="btn btn-ghost" @click="openManage">
          <Icon name="users" :size="16" /> 名单管理
        </button>
      </div>
    </div>

    <!-- 点完全部提示 -->
    <div v-if="allPicked && noRepeat" class="all-done-bar">
      <span>本轮 {{ candidateCount }} {{ numberOnly ? '个学号' : '位' }}已全部点完</span>
      <button class="btn btn-primary mini-btn" @click="startNewRound">开启新一轮</button>
    </div>

    <!-- 已点记录 -->
    <div class="card history-card">
      <div class="hist-head">
        <span>已点记录（<b>{{ history.length }}</b> 人）</span>
        <button v-if="history.length" class="text-btn" @click="clearHistory">清空本轮记录</button>
      </div>
      <div class="hist-chips">
        <span v-for="(h, i) in history" :key="h.num + '-' + i" class="hist-chip">{{ h.num }}号<template v-if="h.name"> · {{ h.name }}</template></span>
        <span v-if="!history.length" class="hist-empty">暂无点名记录，点名结果会自动记录在这里</span>
      </div>
    </div>

    <!-- 学号统计 → 抽中排行（只列被抽中的学号） -->
    <div class="card stats-card">
      <div class="hist-head">
        <span>学号统计 <em class="stats-total">累计抽中 <b>{{ totalDraws }}</b> 次</em></span>
        <button v-if="totalDraws" class="text-btn" @click="onClearStats">清空统计</button>
      </div>
      <div v-if="totalDraws" class="lb-list">
        <div v-for="row in leaderboard" :key="row.num" class="lb-row">
          <b class="lb-num num">{{ row.num }}号</b>
          <span class="lb-detail">被抽中 <b class="num">{{ row.count }}</b> 次 · 概率 <b class="num">{{ pctText(row.count) }}</b></span>
        </div>
      </div>
      <p v-else class="lb-empty">还没有抽中记录，开始点名后会在这里按次数排序统计。</p>
    </div>

    <!-- 名单管理弹窗：UiDialog（焦点圈定 / Esc 只关最上层） -->
    <UiDialog :open="showManage" title="名单管理" :description="`当前 ${roster.length} 人`" @update:open="showManage = $event">
      <div class="mm-body">
        <label class="mm-label">批量编辑名单（支持换行、逗号、顿号分隔，可带学号序号）</label>
        <textarea v-model="rosterDraft" class="form-input roster-area" rows="7" placeholder="每行输入一个姓名"></textarea>
        <div class="mm-row">
          <UiButton variant="primary" @click="saveBatchRoster">保存名单</UiButton>
          <UiButton :class="{ 'confirm-danger': confirmDefault }" @click="onRestoreDefault">
            {{ confirmDefault ? '确认恢复默认45人？' : '恢复默认 45 人名单' }}
          </UiButton>
        </div>

        <div class="mm-divider"></div>
        <label class="mm-label">单独添加</label>
        <div class="add-row">
          <input v-model="newName" class="form-input" placeholder="输入姓名后回车添加" maxlength="20" @keyup.enter="onAddStudent" />
          <UiButton variant="primary" :disabled="!newName.trim()" @click="onAddStudent">
            <template #icon><Icon name="plus" :size="15" /></template>
            添加
          </UiButton>
        </div>

        <label class="mm-label mm-label-gap">当前名单（点 × 删除，学号自动重排）</label>
        <div class="stu-tags">
          <span v-for="s in roster" :key="s.num" class="stu-tag">
            <i>{{ s.num }}</i>{{ s.name }}
            <button class="stu-del" @click="removeStudent(s.num)" :aria-label="`删除 ${s.name}`"><Icon name="x" :size="11" /></button>
          </span>
        </div>
      </div>
    </UiDialog>

    <Teleport to="body">

      <!-- 全屏点名大屏 -->
      <div v-if="fullscreen" class="fullscreen-stage rc-fullscreen">
        <div class="fs-top">
          <div class="fs-pill">
            {{ numberOnly ? `学号 ${numRange.min}–${numRange.max} · 共 ${candidateCount} 个` : `共 ${candidateCount} 人` }} · 本轮剩余 {{ remainingCount }} 人
          </div>
          <button class="fs-exit" @click="fullscreen = false"><Icon name="shrink" :size="18" /> 退出全屏 (ESC)</button>
        </div>

        <div class="fs-stage-body">
          <template v-if="rolling">
            <p class="fs-kicker">正在抽取… 点击「停！」立即揭晓</p>
            <template v-if="count === 1 && rollingList[0]">
              <div class="fs-num">{{ rollingList[0].num }} 号</div>
              <div v-if="showName(rollingList[0])" class="fs-name">{{ rollingList[0].name }}</div>
            </template>
            <div v-else class="fs-multi" :class="{ 'num-only': numberOnly }">
              <div v-for="(s, i) in rollingList" :key="i" class="fs-mcard">
                <span>{{ s.num }}号</span><strong v-if="showName(s)">{{ s.name }}</strong>
              </div>
            </div>
          </template>

          <template v-else-if="picked.length">
            <p class="fs-kicker win">被抽中</p>
            <template v-if="picked.length === 1">
              <div class="fs-num">{{ picked[0].num }} 号</div>
              <div v-if="showName(picked[0])" class="fs-name win-name">{{ picked[0].name }}</div>
            </template>
            <div v-else class="fs-multi result" :class="{ 'num-only': numberOnly }">
              <div v-for="s in picked" :key="s.num" class="fs-mcard win-card">
                <span>{{ s.num }}号</span><strong v-if="showName(s)">{{ s.name }}</strong>
              </div>
            </div>
          </template>

          <template v-else>
            <div class="fs-dice"><Icon name="dice" :size="86" color="var(--n-72)" /></div>
            <div class="fs-ready">准备开始随机点名</div>
            <p class="fs-tip">不重复模式剩余 {{ remainingCount }} 人 · 当前每次抽 {{ count }} 人{{ numberOnly ? ' · 仅抽学号' : '' }}</p>
          </template>
        </div>

        <div class="fs-bottom">
          <div class="fs-chip-row">
            <button v-for="n in countOptions" :key="n" class="fs-chip" :class="{ active: count === n }" @click="count = n">每次 {{ n }} 人</button>
            <button class="fs-chip" :class="{ active: noRepeat }" @click="noRepeat = !noRepeat">不重复：{{ noRepeat ? '开' : '关' }}</button>
            <button class="fs-chip" :class="{ active: numberOnly }" @click="numberOnly = !numberOnly">只抽学号：{{ numberOnly ? '开' : '关' }}</button>
            <button class="fs-chip" @click="openManage">名单管理</button>
          </div>
          <button v-if="rolling" class="fs-main-btn stop" @click="finishRoll">停！立即揭晓</button>
          <button v-else class="fs-main-btn" :disabled="!candidateCount" @click="startRoll">{{ picked.length ? '再抽一次' : '开始点名' }}</button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import Icon from '../Icon.vue'
import UiButton from '../ui/UiButton.vue'
import UiDialog from '../ui/UiDialog.vue'
import UiSwitch from '../ui/UiSwitch.vue'
import MotionComp from '../../motion/MotionComp.vue'
import { useRollCall } from '../../composables/useRollCall.js'
import { useToast } from '../../composables/useToast.js'
import { playTick, playWin, playClick } from '../../services/sound.js'
import { randomInt, randomFloat, noiseStatus, warmRandomNoise } from '../../services/random.js'
import { useFullscreenEsc } from './fullscreenEsc.js'

const props = defineProps({ payload: { type: Object, default: null } })
const { toast } = useToast()
const {
  roster, noRepeat, history, remainingCount, rosterText,
  numberOnly, numRange, pool, candidateCount, statsRows, totalDraws, setNumRange, clearStats,
  setRosterFromText, addStudent, removeStudent, restoreDefaultRoster, resetHistory, pickRandom,
} = useRollCall()

const countOptions = [1, 2, 3, 5]
const count = ref(1)
const rangeMinDraft = ref(numRange.value.min)
const rangeMaxDraft = ref(numRange.value.max)
watch(numRange, (r) => {
  rangeMinDraft.value = r.min
  rangeMaxDraft.value = r.max
}, { deep: true })
function commitRange() {
  const prev = { ...numRange.value }
  const r = setNumRange(rangeMinDraft.value, rangeMaxDraft.value)
  rangeMinDraft.value = r.min
  rangeMaxDraft.value = r.max
  if (r.min !== prev.min || r.max !== prev.max) {
    toast(`学号范围已设为 ${r.min}–${r.max}（${numberOnly.value ? `共 ${candidateCount.value} 个学号` : `共 ${candidateCount.value} 人`}）`, 'success', 2400)
  }
}
function showName(s) {
  return !numberOnly.value && !!s?.name
}

/* ---------- 随机源状态（外部物理噪声 + 系统 CSPRNG 异或混合） ---------- */
const noiseLabel = computed(() => {
  if (noiseStatus.external) {
    const names = noiseStatus.sources.map((s) => s.name).filter(Boolean)
    return names.length ? `真随机 · ${names.join(' + ')}` : '真随机噪声'
  }
  if (noiseStatus.pending) return '连接噪声源…'
  return '系统熵池'
})
const noiseTitle = computed(() => {
  const base = '随机点名把外部物理噪声与系统加密随机源（crypto.getRandomValues）异或混合，再做无偏洗牌。'
  if (noiseStatus.external) {
    const names = noiseStatus.sources.map((s) => s.name).join('、')
    return `${base}\n当前外部噪声：${names}（池内剩余 ${noiseStatus.poolBytes} 字节）`
  }
  return `${base}\n当前仅系统熵池${noiseStatus.error ? '（' + noiseStatus.error + '）' : ''}`
})
onMounted(() => {
  void warmRandomNoise()
})
function onClearStats() {
  clearStats()
  toast('学号统计已清空', 'info')
}

/* ---------- 抽中排行：只列被抽中的学号，按次数降序 ---------- */
const leaderboard = computed(() =>
  statsRows.value
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count || a.num - b.num)
)
function pctText(count) {
  const pct = (count / totalDraws.value) * 100
  return (pct >= 100 ? Math.round(pct) : pct.toFixed(1).replace(/\.0$/, '')) + '%'
}
/* ---------- 组件库接入：机械键帽 ---------- */
const keycapPatches = computed(() => [
  {
    sel: '.kc-top',
    html: rolling.value
      ? '<span class="kc-led"></span><i class="bi bi-stop-fill kc-glyph" aria-hidden="true"></i>'
      : '<span class="kc-led"></span><i class="bi bi-dice-5-fill kc-glyph" aria-hidden="true"></i>',
  },
  { sel: ':scope', attr: { 'aria-label': rolling.value ? '停！立即揭晓' : '开始点名' } },
])
function onKeycapReady(root) {
  root.addEventListener('click', () => {
    if (rolling.value) finishRoll()
    else startRoll()
  })
}

const rolling = ref(false)
const rollingList = ref([])
const picked = ref([])
const refilledNote = ref('')
const fullscreen = ref(false)

const allPicked = computed(() => candidateCount.value > 0 && remainingCount.value === 0)

let rollInterval = null
let rollTimeout = null
let autoTimer = null

function randomSample(n) {
  const candidates = pool.value
  if (!candidates.length) return []
  const size = Math.max(1, Math.min(n, candidates.length))
  const out = []
  for (let i = 0; i < size; i++) {
    const pick = candidates[randomInt(candidates.length)]
    out.push({ num: pick.num, name: pick.name })
  }
  return out
}

function clearRollTimers() {
  if (rollInterval) { clearInterval(rollInterval); rollInterval = null }
  if (rollTimeout) { clearTimeout(rollTimeout); rollTimeout = null }
}

function startRoll() {
  if (rolling.value) return finishRoll()
  if (!candidateCount.value) {
    toast(numberOnly.value ? '学号范围无效，请重新设置' : '当前学号范围内没有可抽取对象，请调整范围或名单', 'error')
    return
  }
  clearRollTimers()
  picked.value = []
  refilledNote.value = ''
  rolling.value = true
  rollingList.value = randomSample(count.value)
  rollInterval = setInterval(() => {
    rollingList.value = randomSample(count.value)
    playTick()
  }, 60)
  const duration = 1700 + randomFloat() * 400
  rollTimeout = setTimeout(finishRoll, duration)
}

function finishRoll() {
  if (!rolling.value) return
  clearRollTimers()
  rolling.value = false
  const res = pickRandom(count.value)
  picked.value = res.students
  if (res.refilled) refilledNote.value = '本轮未点名额不足，已自动开启新一轮并补全抽取'
  if (res.students.length) {
    playWin()
    const label = res.students.map((s) => (showName(s) ? s.name : `${s.num}号`)).join('、')
    toast(`已点到：${label}`, 'success', 3000)
  }
}

function clearHistory() {
  resetHistory()
  toast('本轮点名记录已清空', 'info')
}

function startNewRound() {
  resetHistory()
  picked.value = []
  playClick()
  toast('已开启新一轮点名，全部重新进入候选池', 'success')
}

/* 名单管理 */
const showManage = ref(false)
const rosterDraft = ref('')
const newName = ref('')
const confirmDefault = ref(false)
let confirmTimer = null

function openManage() {
  rosterDraft.value = rosterText.value
  confirmDefault.value = false
  showManage.value = true
}
function saveBatchRoster() {
  const n = setRosterFromText(rosterDraft.value)
  if (!n) {
    toast('未识别到有效姓名，请检查输入内容', 'error')
    return
  }
  picked.value = []
  toast(`名单已保存，共 ${n} 位`, 'success')
}
function onRestoreDefault() {
  if (!confirmDefault.value) {
    confirmDefault.value = true
    clearTimeout(confirmTimer)
    confirmTimer = setTimeout(() => { confirmDefault.value = false }, 2600)
    return
  }
  clearTimeout(confirmTimer)
  confirmDefault.value = false
  restoreDefaultRoster()
  picked.value = []
  rosterDraft.value = rosterText.value
  toast('已恢复默认 45 人名单', 'success')
}
function onAddStudent() {
  const ok = addStudent(newName.value)
  if (ok) {
    playClick()
    newName.value = ''
  } else {
    toast('请输入有效的姓名', 'info')
  }
}

useFullscreenEsc(fullscreen, () => { fullscreen.value = false })

watch([numberOnly, numRange], () => {
  picked.value = []
  refilledNote.value = ''
})

watch(
  () => props.payload,
  (p) => {
    if (p && p.autoRoll) {
      autoTimer = setTimeout(() => startRoll(), 120)
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  clearRollTimers()
  clearTimeout(confirmTimer)
  clearTimeout(autoTimer)
})
</script>

<style scoped>
.rc-root { display: flex; flex-direction: column; gap: var(--g3); padding-bottom: var(--g2); }
.rc-top { padding: var(--g4); }
.rc-class-row { display: flex; align-items: center; justify-content: flex-end; gap: var(--g3); margin-bottom: var(--g3); }
.rc-stats { display: flex; align-items: center; gap: var(--g2); font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-2); }
.rc-stats b { color: var(--text-1); font-size: var(--t-callout); font-variant-numeric: tabular-nums; }
.rc-stats b.accent { color: var(--accent-text); }
.rc-stats i { width: 1px; height: 12px; background: var(--line-strong); }
.rc-noise { display: inline-flex; align-items: center; gap: 4px; color: var(--text-3); white-space: nowrap; }
.rc-noise.on { color: var(--accent-text); }
.rc-opt-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--g2); }
.nr-toggle { display: flex; align-items: center; gap: var(--g2); font-size: var(--t-callout); line-height: var(--lh-callout); font-weight: var(--fw-medium); color: var(--text-2); user-select: none; }
.rc-settings-row { margin-top: var(--g3); padding-top: var(--g3); border-top: 1px solid var(--line); }
.range-setter { display: flex; align-items: center; gap: var(--g1); font-size: var(--t-footnote); color: var(--text-3); flex-wrap: wrap; }
.range-setter .lbl { color: var(--text-3); }
.range-input { width: 48px; height: var(--ctl-sm); padding: 0 var(--g1); border-radius: var(--r-md); border: 0; box-shadow: inset 0 0 0 1px var(--rule); background: var(--paper); color: var(--ink); text-align: center; font: 600 var(--t-footnote)/1 var(--font-sans, system-ui); outline: none; transition: box-shadow var(--dur-1) var(--ease-out-quart), background var(--dur-1) var(--ease-out-quart); }
.range-input:focus { background: var(--paper); box-shadow: inset 0 0 0 2px var(--accent); }
.range-input::-webkit-outer-spin-button,
.range-input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.range-input[type='number'] { appearance: textfield; -moz-appearance: textfield; }
.range-sep { color: var(--text-3); }
.range-count { margin-left: var(--g1); font-size: var(--t-footnote); color: var(--text-3); white-space: nowrap; }
.count-chips { display: flex; align-items: center; gap: var(--g1); }
.count-chips .lbl { font-size: var(--t-footnote); color: var(--text-3); margin-right: var(--gh); }
.small-chip { height: var(--ctl-sm); padding: 0 var(--g3); font-size: var(--t-footnote); cursor: pointer; }

.roll-stage {
  min-height: 232px; border-radius: var(--r-4xl); padding: var(--g5) var(--g4);
  background: var(--paper-2);
  border: 1px solid var(--rule);
  display: flex; align-items: center; justify-content: center; text-align: center;
  position: relative; overflow: hidden;
  transition: border-color var(--dur-3) var(--ease-out), background var(--dur-3) var(--ease-out), color var(--dur-3) var(--ease-out);
}
.roll-stage.rolling { border-color: var(--accent); }
.roll-stage.hasResult { background: var(--n-15); border-color: var(--n-30); color: var(--n-98); }
.stage-inner { width: 100%; position: relative; z-index: 1; }
.stage-kicker { font-size: var(--t-micro); line-height: var(--lh-micro); font-weight: var(--fw-medium); letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent-text); margin-bottom: var(--g3); }
.hasResult .stage-kicker { color: var(--n-98); opacity: 0.72; }
.roll-num-big { font-size: 54px; font-weight: var(--fw-bold); color: var(--ink); line-height: 1.05; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
.roll-num-big small, .result-num small { font-size: 20px; margin-left: var(--gh); font-weight: var(--fw-semibold); }
.roll-name-mid { font-size: 32px; font-weight: var(--fw-bold); color: var(--ink); margin-top: var(--g2); letter-spacing: 0.02em; }
.result-num { font-size: 64px; font-weight: var(--fw-bold); color: var(--n-98); line-height: 1; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; animation: popIn var(--dur-6) var(--ease-out) both; }
.result-name { font-size: 40px; font-weight: var(--fw-bold); color: var(--n-98); margin-top: var(--g3); letter-spacing: 0.02em; animation: popIn var(--dur-6) var(--ease-out) 40ms both; }
@keyframes popIn { from { transform: translateY(8px); opacity: 0; } to { transform: none; opacity: 1; } }
.roll-mini-grid, .result-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--g3); margin-top: var(--g2); }
.roll-mini-card { background: var(--paper); border: 1px solid var(--rule); border-radius: var(--r-xl); padding: var(--g3); display: flex; flex-direction: column; gap: var(--gh); }
.roll-mini-card span { font-size: var(--t-footnote); color: var(--accent-text); }
.roll-mini-card strong { font-size: 20px; color: var(--ink); }
.result-card { background: var(--n-98); border-radius: var(--r-2xl); padding: var(--g3) var(--g2); display: flex; flex-direction: column; align-items: center; gap: var(--g1); animation: popIn var(--dur-6) var(--ease-out) both; }
.result-card .rc-badge { font-size: var(--t-footnote); font-weight: var(--fw-semibold); color: var(--n-15); background: var(--n-93); padding: var(--gh) var(--g2); border-radius: var(--r-pill); }
.result-card strong { font-size: 20px; font-weight: var(--fw-semibold); color: var(--n-15); }
.result-grid.num-only .result-card { padding: var(--g4) var(--g2); }
.result-grid.num-only .result-card .rc-badge { font-size: var(--t-title2); padding: var(--g1) var(--g3); }
.refill-note { margin-top: var(--g3); font-size: var(--t-footnote); color: var(--n-98); opacity: 0.72; font-weight: var(--fw-medium); }
.dice-bubble { width: 72px; height: 72px; margin: 0 auto var(--g3); border-radius: var(--r-4xl); background: var(--paper); border: 1px solid var(--rule); display: flex; align-items: center; justify-content: center; }
.idle-title { font-size: 20px; font-weight: var(--fw-bold); color: var(--ink); }
.idle-sub { margin-top: var(--gh); font-size: var(--t-footnote); color: var(--ink-3); }

.rc-actions { display: flex; flex-direction: column; gap: var(--g3); }
.rc-keycap-row { display: flex; flex-direction: column; align-items: center; gap: var(--g2); }
.rc-keycap-tip { font-size: var(--t-footnote); color: var(--text-3); }
/* 组件库 #7 机械键帽：扁平化覆写——去掉立体侧壁 / 凹槽 / 光晕 / 弹跳，改为一枚墨色方块主按钮 */
.rc-keycap-row :deep(.motion-comp) {
  width: 100%;
  max-width: 232px;
}
.rc-keycap-row :deep(.motion-comp__host) {
  display: block;
  width: 100%;
  height: 100%;
}
.rc-keycap-row :deep(.c-keycap) {
  width: 100%;
  max-width: 232px;
  height: 64px;
  border-radius: var(--r-2xl);
}
.rc-keycap-row :deep(.c-keycap .kc-aura),
.rc-keycap-row :deep(.c-keycap .kc-seam),
.rc-keycap-row :deep(.c-keycap .kc-skirt),
.rc-keycap-row :deep(.c-keycap .kc-led) {
  display: none;
}
.rc-keycap-row :deep(.c-keycap .kc-well) {
  width: 100%;
  height: 100%;
  border-radius: var(--r-2xl);
  background: var(--ink);
  box-shadow: none;
  transition: transform var(--dur-1) var(--ease-out-quart), background var(--dur-1) var(--ease-out-quart);
}
.rc-keycap-row :deep(.c-keycap .kc-stack) {
  position: static;
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
}
.rc-keycap-row :deep(.c-keycap .kc-top),
.rc-keycap-row :deep(.c-keycap:hover .kc-top),
.rc-keycap-row :deep(.c-keycap:active .kc-top),
.rc-keycap-row :deep(.c-keycap.is-press .kc-top) {
  position: static;
  width: auto;
  height: auto;
  border-radius: 0;
  background: none;
  box-shadow: none;
  color: var(--paper);
  transform: none;
  transition: none;
}
.rc-keycap-row :deep(.c-keycap .kc-glyph),
.rc-keycap-row :deep(.c-keycap:active .kc-glyph),
.rc-keycap-row :deep(.c-keycap.is-press .kc-glyph) {
  width: 28px;
  height: 28px;
  color: var(--paper);
  opacity: 1;
  filter: none;
}
.rc-keycap-row :deep(.c-keycap:active .kc-well),
.rc-keycap-row :deep(.c-keycap.is-press .kc-well) {
  transform: scale(var(--press-scale));
  background: var(--ink);
}
.sub-btn-row { display: grid; grid-template-columns: 1fr 1fr; gap: var(--g3); }
.sub-btn-row .btn { height: var(--ctl-xl); font-size: var(--t-body); }

.all-done-bar { display: flex; align-items: center; justify-content: space-between; gap: var(--g2); padding: var(--g3) var(--g4); border-radius: var(--r-2xl); background: var(--green-soft); color: var(--green-text); font-size: var(--t-callout); font-weight: var(--fw-semibold); }
.mini-btn { height: var(--ctl-sm); padding: 0 var(--g3); font-size: var(--t-footnote); }

.history-card, .stats-card { padding: var(--g4); }
.hist-head { display: flex; justify-content: space-between; align-items: center; font-size: var(--t-callout); line-height: var(--lh-callout); color: var(--text-2); font-weight: var(--fw-semibold); margin-bottom: var(--g3); }
.hist-head b { color: var(--accent-text); font-variant-numeric: tabular-nums; }
.text-btn { font-size: var(--t-footnote); color: var(--accent-text); cursor: pointer; }
.hist-chips { display: flex; flex-wrap: wrap; gap: var(--g2); max-height: 108px; overflow-y: auto; }
.hist-chip { font-size: var(--t-footnote); padding: var(--g1) var(--g2); border-radius: var(--r-pill); background: var(--fill-1); color: var(--text-2); font-variant-numeric: tabular-nums; }
.hist-empty { font-size: var(--t-footnote); color: var(--text-3); }

.stats-total { font-style: normal; font-weight: 400; color: var(--text-3); margin-left: var(--g2); font-size: var(--t-footnote); }
.stats-total b { color: var(--accent-text); font-size: var(--t-footnote); }
/* 抽中排行：发丝线行，只列被抽中的学号（Swiss × iOS 扁平） */
.lb-list { display: flex; flex-direction: column; max-height: 220px; overflow-y: auto; padding: var(--gh) 0; }
.lb-row { display: flex; align-items: baseline; gap: var(--g2); padding: 6px var(--gh); border-top: 1px solid var(--line); font-size: var(--t-body); color: var(--text-2); }
.lb-row:first-child { border-top: 0; }
.lb-num { flex: none; min-width: 40px; font-weight: var(--fw-bold); color: var(--text-1); font-variant-numeric: tabular-nums; }
.lb-detail b { font-weight: var(--fw-semibold); color: var(--text-1); font-variant-numeric: tabular-nums; }
.lb-empty { padding: var(--g2) var(--gh); font-size: var(--t-footnote); color: var(--text-3); }

/* 名单管理弹窗正文（UiDialog 默认插槽） */
.mm-body { display: flex; flex-direction: column; }
.mm-label { display: block; font-size: var(--t-footnote); line-height: var(--lh-footnote); color: var(--text-2); font-weight: var(--fw-semibold); margin-bottom: var(--g2); }
.mm-label-gap { margin-top: var(--g3); }
.roster-area { font-size: var(--t-callout); line-height: 1.65; min-height: 148px; }
.mm-row { display: flex; gap: var(--g2); margin-top: var(--g3); flex-wrap: wrap; }
.confirm-danger { color: var(--red); }
.mm-divider { height: 1px; background: var(--line); margin: var(--g4) 0; }
.add-row { display: flex; gap: var(--g2); }
.add-row .btn { flex: none; }
.add-row .form-input { flex: 1; min-width: 0; }
.stu-tags { display: flex; flex-wrap: wrap; gap: var(--g2); max-height: 160px; overflow-y: auto; padding: var(--gh); }
.stu-tag { display: inline-flex; align-items: center; gap: var(--g1); padding: var(--g1) var(--g1) var(--g1) var(--g2); border-radius: var(--r-md); background: var(--fill-1); font-size: var(--t-callout); color: var(--text-1); }
.stu-tag i { font-style: normal; font-size: var(--t-footnote); color: var(--text-3); font-variant-numeric: tabular-nums; }
.stu-del { width: 20px; height: 20px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--text-3); background: var(--fill-1); cursor: pointer; }
@media (hover: hover) {
  .stu-del:hover { color: var(--accent-text); background: var(--accent-soft); }
}

/* 全屏大屏 */
.rc-fullscreen { padding: 28px 40px 36px; align-items: center; justify-content: space-between; }
.fs-top { width: 100%; display: flex; justify-content: space-between; align-items: center; }
.fs-pill { padding: 10px 20px; border-radius: var(--r-pill); background: var(--n-24); color: var(--n-98); font-size: 20px; font-weight: 600; }
.fs-exit { display: inline-flex; align-items: center; gap: 8px; padding: 11px 22px; border-radius: var(--r-pill); background: var(--n-24); color: var(--n-98); font-size: 17px; font-weight: 600; cursor: pointer; transition: background var(--dur-1) var(--ease-out-quart); }
@media (hover: hover) {
  .fs-exit:hover { background: var(--n-30); }
}
.fs-stage-body { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; width: 100%; }
.fs-kicker { margin: 0 0 18px; font-size: 26px; line-height: 1.35; color: var(--n-72); font-weight: 600; }
.fs-kicker.win { color: var(--accent); }
.fs-num { font-size: 72px; line-height: 1.15; font-weight: var(--fw-bold); color: var(--n-98); letter-spacing: 0.02em; }
.fs-name { font-size: clamp(84px, 13vw, 150px); font-weight: var(--fw-bold); line-height: 1.15; margin-top: 8px; color: var(--n-98); letter-spacing: 0.02em; }
.fs-multi { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 24px; width: min(1200px, 90vw); }
.fs-mcard { background: var(--n-19); border: 1px solid var(--n-30); border-radius: var(--r-3xl); padding: 26px 20px; display: flex; flex-direction: column; gap: 8px; color: var(--n-98); }
.fs-mcard span { font-size: 24px; color: var(--n-72); font-weight: 600; }
.fs-mcard strong { font-size: clamp(40px, 5.5vw, 72px); font-weight: var(--fw-bold); }
.fs-mcard.win-card { border-color: var(--accent); }
.fs-mcard.win-card span { color: var(--n-98); }
.fs-multi.num-only .fs-mcard { align-items: center; }
.fs-multi.num-only .fs-mcard span { font-size: clamp(48px, 8vw, 110px); font-weight: var(--fw-bold); }
.fs-dice { margin-bottom: 22px; }
.fs-ready { margin: 0; font-size: 58px; line-height: 1.2; font-weight: var(--fw-bold); }
.fs-tip { margin: 16px 0 0; font-size: 24px; line-height: 1.4; color: var(--n-72); }
.fs-bottom { width: 100%; max-width: 760px; display: flex; flex-direction: column; gap: 18px; align-items: center; }
.fs-chip-row { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; }
.fs-chip { padding: 10px 20px; border-radius: var(--r-pill); background: var(--n-19); color: var(--n-98); font-size: 19px; font-weight: 600; cursor: pointer; border: 1px solid var(--n-30); transition: background var(--dur-1) var(--ease-out-quart), color var(--dur-1) var(--ease-out-quart), border-color var(--dur-1) var(--ease-out-quart); }
.fs-chip.active { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
.fs-main-btn { width: 100%; height: 80px; border-radius: var(--r-3xl); background: var(--accent); color: var(--on-accent); font-size: 34px; font-weight: var(--fw-bold); cursor: pointer; letter-spacing: 0.04em; transition: opacity var(--dur-1) var(--ease-out-quart), transform var(--dur-1) var(--ease-out-quart); }
.fs-main-btn:active:not(:disabled) { transform: scale(var(--press-scale)); }
.fs-main-btn:disabled { opacity: 0.4; }
.fs-main-btn.stop { background: var(--n-98); color: var(--n-15); }
</style>
