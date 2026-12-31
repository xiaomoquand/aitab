<template>
  <div class="rc-root">
    <!-- 班级与统计 -->
    <div class="card rc-top">
      <div class="rc-class-row">
        <template v-if="!editingClass">
          <button class="class-name-btn" title="点击修改班级名称" @click="startEditClass">
            {{ className }} <Icon name="pencil" :size="13" color="var(--text-3)" />
          </button>
        </template>
        <input
          v-else
          v-model="classDraft"
          class="form-input class-input"
          maxlength="20"
          @blur="commitClass"
          @keyup.enter="commitClass"
        />
        <div class="rc-stats">
          <span v-if="numberOnly">学号 <b>{{ candidateCount }}</b> 个</span>
          <span v-else>可抽 <b>{{ candidateCount }}</b> 人</span>
          <i></i>
          <span>剩余未点 <b class="accent">{{ remainingCount }}</b> 人</span>
        </div>
      </div>
      <div class="rc-opt-row">
        <div class="nr-toggle" @click="noRepeat = !noRepeat">
          <span>不重复点名</span>
          <div class="switch" :class="{ on: noRepeat }"></div>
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
        <div class="nr-toggle" @click="numberOnly = !numberOnly">
          <span>只抽学号</span>
          <div class="switch" :class="{ on: numberOnly }"></div>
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
        <p class="stage-kicker result-kicker">🎉 幸运儿诞生</p>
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
        <div class="dice-bubble"><Icon name="dice" :size="40" color="var(--accent)" /></div>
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
      <span>本轮 {{ candidateCount }} {{ numberOnly ? '个学号' : '位同学' }}已全部点完</span>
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

    <!-- 学号统计 -->
    <div class="card stats-card">
      <div class="hist-head">
        <span>学号统计 <em class="stats-total">累计抽中 <b>{{ totalDraws }}</b> 次</em></span>
        <button v-if="totalDraws" class="text-btn" @click="onClearStats">清空统计</button>
      </div>
      <div class="stats-grid">
        <div v-for="row in statsRows" :key="row.num" class="stat-chip" :class="{ hit: row.count > 0 }">
          <span class="stat-num">{{ row.num }}号</span>
          <span v-if="row.name" class="stat-name">{{ row.name }}</span>
          <b class="stat-count">×{{ row.count }}</b>
        </div>
        <span v-if="!statsRows.length" class="hist-empty">当前学号范围内没有可抽取的对象</span>
      </div>
    </div>

    <!-- 名单管理弹层（Teleport 到 body 避免被窗口缩放限制） -->
    <Teleport to="body">
      <div v-if="showManage" class="modal-overlay" @click.self="showManage = false">
        <div class="manage-modal">
          <div class="mm-head">
            <h3>名单管理 <span>当前 {{ roster.length }} 人</span></h3>
            <button class="icon-close" @click="showManage = false"><Icon name="x" :size="18" /></button>
          </div>
          <div class="mm-body">
            <label class="mm-label">批量编辑名单（支持换行、逗号、顿号分隔，可带学号序号）</label>
            <textarea v-model="rosterDraft" class="form-input roster-area" rows="7" placeholder="每行输入一位学生姓名"></textarea>
            <div class="mm-row">
              <button class="btn btn-primary" @click="saveBatchRoster">保存名单</button>
              <button class="btn btn-outline" :class="{ 'confirm-danger': confirmDefault }" @click="onRestoreDefault">
                {{ confirmDefault ? '确认恢复默认45人？' : '恢复默认 45 人名单' }}
              </button>
            </div>

            <div class="mm-divider"></div>
            <label class="mm-label">单独添加学生</label>
            <div class="add-row">
              <input v-model="newName" class="form-input" placeholder="输入学生姓名后回车添加" maxlength="20" @keyup.enter="onAddStudent" />
              <button class="btn btn-primary" :disabled="!newName.trim()" @click="onAddStudent">
                <Icon name="plus" :size="15" /> 添加
              </button>
            </div>

            <label class="mm-label" style="margin-top:12px">当前学生列表（点 × 删除，学号自动重排）</label>
            <div class="stu-tags">
              <span v-for="s in roster" :key="s.num" class="stu-tag">
                <i>{{ s.num }}</i>{{ s.name }}
                <button class="stu-del" @click="removeStudent(s.num)" aria-label="删除学生"><Icon name="x" :size="11" /></button>
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- 全屏点名大屏 -->
      <div v-if="fullscreen" class="fullscreen-stage rc-fullscreen">
        <div class="fs-top">
          <div class="fs-pill">
            {{ className }} · {{ numberOnly ? `学号 ${numRange.min}–${numRange.max} · 共 ${candidateCount} 个` : `共 ${candidateCount} 人` }} · 本轮剩余 {{ remainingCount }} 人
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
            <p class="fs-kicker win">🎉 恭喜被抽中 🎉</p>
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
            <div class="fs-dice"><Icon name="dice" :size="86" color="#64d2ff" /></div>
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
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import Icon from '../Icon.vue'
import MotionComp from '../../motion/MotionComp.vue'
import { useRollCall } from '../../composables/useRollCall.js'
import { useToast } from '../../composables/useToast.js'
import { playTick, playWin, playClick } from '../../services/sound.js'
import { randomInt, randomFloat } from '../../services/random.js'
import { useFullscreenEsc } from './fullscreenEsc.js'

const props = defineProps({ payload: { type: Object, default: null } })
const { toast } = useToast()
const {
  roster, noRepeat, history, remainingCount, rosterText, className,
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
function onClearStats() {
  clearStats()
  toast('学号统计已清空', 'info')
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
    toast(numberOnly.value ? '学号范围无效，请重新设置' : '当前学号范围内没有学生，请调整范围或名单', 'error')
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
  toast('已开启新一轮点名，全班同学重新进入候选池', 'success')
}

/* 班级名编辑 */
const editingClass = ref(false)
const classDraft = ref('')
function startEditClass() {
  classDraft.value = className.value
  editingClass.value = true
}
function commitClass() {
  if (editingClass.value) {
    className.value = classDraft.value
    editingClass.value = false
  }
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
  toast(`名单已保存，共 ${n} 位学生`, 'success')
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
    toast('请输入有效的学生姓名', 'info')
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
.rc-root { display: flex; flex-direction: column; gap: 13px; }
.rc-top { padding: 13px 14px; }
.rc-class-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.class-name-btn { display: inline-flex; align-items: center; gap: 6px; font-size: var(--fs-3xl); font-weight: 800; color: var(--text-1); cursor: pointer; }
.class-input { width: 150px; height: 34px; font-weight: 700; }
.rc-stats { display: flex; align-items: center; gap: 8px; font-size: var(--fs-md); color: var(--text-2); }
.rc-stats b { color: var(--text-1); font-size: var(--fs-lg); }
.rc-stats b.accent { color: var(--accent); }
.rc-stats i { width: 1px; height: 11px; background: var(--line-strong); }
.rc-opt-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.nr-toggle { display: flex; align-items: center; gap: 8px; font-size: var(--fs-lg); font-weight: 600; color: var(--text-2); cursor: pointer; user-select: none; }
.nr-toggle .switch { transform: scale(0.82); transform-origin: left center; margin-right: -7px; }
.rc-settings-row { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--line); }
.range-setter { display: flex; align-items: center; gap: 5px; font-size: var(--fs-md); color: var(--text-3); flex-wrap: wrap; }
.range-setter .lbl { color: var(--text-3); }
.range-input { width: 48px; height: 28px; padding: 0 4px; border-radius: 8px; border: 1px solid var(--glass-border); background: var(--inset); color: var(--text-1); text-align: center; font: 600 var(--fs-md)/1 var(--font-sans, system-ui); outline: none; transition: border-color 0.18s ease, background 0.18s ease; }
.range-input:focus { border-color: var(--accent); background: var(--card-solid); }
.range-input::-webkit-outer-spin-button,
.range-input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.range-input[type='number'] { appearance: textfield; -moz-appearance: textfield; }
.range-sep { color: var(--text-3); }
.range-count { margin-left: 4px; font-size: var(--fs-sm); color: var(--text-3); white-space: nowrap; }
.count-chips { display: flex; align-items: center; gap: 5px; }
.count-chips .lbl { font-size: var(--fs-md); color: var(--text-3); margin-right: 2px; }
.small-chip { height: 28px; padding: 0 10px; font-size: var(--fs-md); cursor: pointer; }

.roll-stage {
  min-height: 232px; border-radius: 24px; padding: 20px 16px;
  background: linear-gradient(140deg, rgba(10, 132, 255, 0.13), rgba(100, 210, 255, 0.17));
  border: 1.5px solid rgba(10, 132, 255, 0.22);
  display: flex; align-items: center; justify-content: center; text-align: center;
  position: relative; overflow: hidden;
}
.roll-stage.rolling { border-color: rgba(10, 132, 255, 0.5); box-shadow: 0 0 0 4px rgba(10, 132, 255, 0.1), 0 12px 30px rgba(10, 132, 255, 0.16); }
.roll-stage.hasResult { background: linear-gradient(140deg, rgba(10, 132, 255, 0.16), rgba(48, 209, 88, 0.14)); border-color: rgba(10, 132, 255, 0.32); }
.stage-inner { width: 100%; position: relative; z-index: 1; }
.stage-kicker { font-size: var(--fs-lg); font-weight: 600; color: var(--accent); margin-bottom: 12px; }
.result-kicker { color: #ff9f0a; }
.roll-num-big { font-size: 54px; font-weight: 900; color: var(--accent); line-height: 1.05; font-variant-numeric: tabular-nums; }
.roll-num-big small, .result-num small { font-size: 20px; margin-left: 3px; font-weight: 700; }
.roll-name-mid { font-size: 34px; font-weight: 800; color: var(--text-1); margin-top: 6px; letter-spacing: 0.04em; }
.result-num { font-size: 66px; font-weight: 900; color: var(--accent); line-height: 1; font-variant-numeric: tabular-nums; animation: popIn var(--dur-6) var(--ease-apple) both; }
.result-name { font-size: 42px; font-weight: 900; color: var(--text-1); margin-top: 10px; letter-spacing: 0.05em; animation: popIn var(--dur-6) 40ms var(--ease-apple) both; }
@keyframes popIn { from { transform: scale(0.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.roll-mini-grid, .result-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 6px; }
.roll-mini-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.roll-mini-card { background: var(--float-bg); border-radius: 14px; padding: 10px; display: flex; flex-direction: column; gap: 2px; }
.roll-mini-card span { font-size: var(--fs-sm); color: var(--accent); }
.roll-mini-card strong { font-size: 20px; color: var(--text-1); }
.result-card { background: var(--card-solid); border: 1px solid var(--glass-border); border-radius: 16px; padding: 12px 8px; box-shadow: var(--glass-shadow); display: flex; flex-direction: column; align-items: center; gap: 5px; animation: popIn var(--dur-6) var(--ease-apple) both; }
.result-card .rc-badge { font-size: var(--fs-sm); font-weight: 700; color: var(--accent); background: var(--accent-soft); padding: 2px 8px; border-radius: 999px; }
.result-card strong { font-size: 22px; font-weight: 800; color: var(--text-1); }
.result-grid.num-only .result-card { padding: 16px 8px; }
.result-grid.num-only .result-card .rc-badge { font-size: var(--fs-2xl); padding: 4px 12px; }
.refill-note { margin-top: 10px; font-size: var(--fs-sm); color: var(--orange); font-weight: 600; }
.dice-bubble { width: 76px; height: 76px; margin: 0 auto 10px; border-radius: 24px; background: var(--float-bg); display: flex; align-items: center; justify-content: center; box-shadow: var(--glass-shadow); }
.idle-title { font-size: 20px; font-weight: 800; color: var(--text-1); }
.idle-sub { margin-top: 6px; font-size: var(--fs-md); color: var(--text-3); }

.rc-actions { display: flex; flex-direction: column; gap: 9px; }
.rc-keycap-row { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.rc-keycap-tip { font-size: var(--fs-md); color: var(--text-3); }
.main-roll-btn { height: 50px; font-size: 17px; border-radius: 15px; }
.stop-btn { background: linear-gradient(135deg, #ff3b30, #ff6b61) !important; box-shadow: 0 8px 20px rgba(255, 59, 48, 0.32) !important; }
.sub-btn-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.sub-btn-row .btn { height: 40px; font-size: var(--fs-lg); }

.all-done-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; border-radius: 14px; background: rgba(48, 209, 88, 0.12); color: var(--text-1); font-size: var(--fs-lg); font-weight: 600; }
.mini-btn { height: 30px; padding: 0 12px; font-size: var(--fs-md); }

.history-card { padding: 12px 14px; }
.hist-head { display: flex; justify-content: space-between; align-items: center; font-size: var(--fs-lg); color: var(--text-2); font-weight: 600; margin-bottom: 10px; }
.hist-head b { color: var(--accent); }
.text-btn { font-size: var(--fs-md); color: var(--accent); cursor: pointer; }
.hist-chips { display: flex; flex-wrap: wrap; gap: 6px; max-height: 108px; overflow-y: auto; }
.hist-chip { font-size: var(--fs-md); padding: 4px 9px; border-radius: 999px; background: var(--inset); color: var(--text-2); }
.hist-empty { font-size: var(--fs-md); color: var(--text-3); }

.stats-card { padding: 12px 14px; }
.stats-total { font-style: normal; font-weight: 500; color: var(--text-3); margin-left: 8px; font-size: var(--fs-md); }
.stats-total b { color: var(--accent); font-size: var(--fs-md); }
.stats-grid { display: flex; flex-wrap: wrap; gap: 6px; max-height: 148px; overflow-y: auto; padding: 1px; }
.stat-chip { display: inline-flex; align-items: center; gap: 4px; padding: 4px 8px; border-radius: 9px; background: var(--inset); color: var(--text-2); font-size: var(--fs-md); border: 1px solid transparent; transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease; }
.stat-chip .stat-num { font-weight: 700; font-variant-numeric: tabular-nums; }
.stat-chip .stat-name { color: var(--text-3); font-size: var(--fs-sm); }
.stat-chip .stat-count { font-size: var(--fs-sm); font-weight: 700; color: var(--text-3); margin-left: 1px; font-variant-numeric: tabular-nums; }
.stat-chip.hit { background: var(--accent-soft); border-color: rgba(10, 132, 255, 0.22); color: var(--accent); }
.stat-chip.hit .stat-name { color: color-mix(in srgb, var(--accent) 72%, var(--text-2)); }
.stat-chip.hit .stat-count { color: var(--accent); }

.modal-overlay { position: fixed; inset: 0; z-index: 1200; background: rgba(0, 0, 0, 0.45); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; padding: 20px; }
.manage-modal { width: min(540px, 94vw); max-height: 88vh; display: flex; flex-direction: column; border-radius: 24px; background: var(--card-solid); color: var(--text-1); box-shadow: 0 30px 80px rgba(0, 0, 0, 0.35); overflow: hidden; }
.mm-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--line); }
.mm-head h3 { font-size: var(--fs-2xl); font-weight: 700; }
.mm-head h3 span { font-size: var(--fs-md); color: var(--text-3); font-weight: 500; margin-left: 6px; }
.icon-close { width: 30px; height: 30px; border-radius: 50%; background: var(--inset); display: flex; align-items: center; justify-content: center; color: var(--text-2); cursor: pointer; }
.mm-body { padding: 16px 20px 20px; overflow-y: auto; }
.mm-label { display: block; font-size: var(--fs-md); color: var(--text-2); font-weight: 600; margin-bottom: 8px; }
.roster-area { font-size: var(--fs-xl); line-height: 1.65; min-height: 150px; }
.mm-row { display: flex; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
.confirm-danger { color: var(--red); border-color: var(--red); background: rgba(255, 59, 48, 0.08); }
.mm-divider { height: 1px; background: var(--line); margin: 16px 0; }
.add-row { display: flex; gap: 8px; }
.add-row .btn { flex: none; }
.stu-tags { display: flex; flex-wrap: wrap; gap: 7px; max-height: 160px; overflow-y: auto; padding: 2px; }
.stu-tag { display: inline-flex; align-items: center; gap: 5px; padding: 5px 7px 5px 9px; border-radius: 10px; background: var(--inset); font-size: var(--fs-lg); color: var(--text-1); }
.stu-tag i { font-style: normal; font-size: var(--fs-sm); color: var(--text-3); }
.stu-del { width: 17px; height: 17px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--text-3); background: rgba(0,0,0,0.05); cursor: pointer; }
.stu-del:hover { color: var(--red); }

/* 全屏大屏 */
.rc-fullscreen { padding: 28px 40px 36px; align-items: center; justify-content: space-between; }
.fs-top { width: 100%; display: flex; justify-content: space-between; align-items: center; }
.fs-pill { padding: 10px 20px; border-radius: 999px; background: rgba(255, 255, 255, 0.12); font-size: 20px; font-weight: 600; }
.fs-exit { display: inline-flex; align-items: center; gap: 8px; padding: 11px 22px; border-radius: 999px; background: rgba(255, 255, 255, 0.16); color: #fff; font-size: 17px; font-weight: 600; cursor: pointer; }
.fs-exit:hover { background: rgba(255, 255, 255, 0.26); }
.fs-stage-body { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; width: 100%; }
.fs-kicker { font-size: 26px; color: #64d2ff; font-weight: 700; margin-bottom: 18px; }
.fs-kicker.win { color: #ffd60a; }
.fs-num { font-size: 72px; font-weight: 900; color: #64d2ff; letter-spacing: 0.04em; }
.fs-name { font-size: clamp(84px, 13vw, 150px); font-weight: 900; line-height: 1.15; margin-top: 8px; text-shadow: 0 10px 40px rgba(100, 210, 255, 0.35); letter-spacing: 0.06em; }
.win-name { text-shadow: 0 12px 48px rgba(255, 214, 10, 0.4); }
.fs-multi { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 24px; width: min(1200px, 90vw); }
.fs-mcard { background: rgba(255, 255, 255, 0.12); border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 28px; padding: 26px 20px; display: flex; flex-direction: column; gap: 8px; }
.fs-mcard span { font-size: 24px; color: #64d2ff; font-weight: 700; }
.fs-mcard strong { font-size: clamp(40px, 5.5vw, 72px); font-weight: 900; }
.fs-mcard.win-card { background: rgba(255, 214, 10, 0.14); border-color: rgba(255, 214, 10, 0.4); }
.fs-mcard.win-card span { color: #ffd60a; }
.fs-multi.num-only .fs-mcard { align-items: center; }
.fs-multi.num-only .fs-mcard span { font-size: clamp(48px, 8vw, 110px); font-weight: 900; }
.fs-dice { margin-bottom: 22px; }
.fs-ready { font-size: 58px; font-weight: 800; }
.fs-tip { margin-top: 16px; font-size: 24px; color: rgba(255, 255, 255, 0.7); }
.fs-bottom { width: 100%; max-width: 760px; display: flex; flex-direction: column; gap: 18px; align-items: center; }
.fs-chip-row { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; }
.fs-chip { padding: 10px 20px; border-radius: 999px; background: rgba(255, 255, 255, 0.12); color: #fff; font-size: 19px; font-weight: 600; cursor: pointer; border: 1.5px solid transparent; }
.fs-chip.active { border-color: #64d2ff; background: rgba(100, 210, 255, 0.24); color: #64d2ff; }
.fs-main-btn { width: 100%; height: 80px; border-radius: 24px; background: linear-gradient(180deg, #3aa5ff, #0a84ff); color: #fff; font-size: 34px; font-weight: 900; cursor: pointer; box-shadow: 0 16px 40px rgba(10, 132, 255, 0.45); letter-spacing: 0.06em; }
.fs-main-btn:disabled { opacity: 0.45; }
.fs-main-btn.stop { background: linear-gradient(180deg, #ff6b61, #ff3b30); box-shadow: 0 16px 40px rgba(255, 59, 48, 0.45); }
</style>
