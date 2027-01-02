import { useTimer, formatSeconds } from '../composables/useTimer.js'
import { useRollCall } from '../composables/useRollCall.js'
import { useSchedule, DAY_KEYS, DAY_LABELS, PERIOD_TIMES } from '../composables/useSchedule.js'
import { useSettings } from '../composables/useSettings.js'
import { findTool } from '../data/tools.js'
import { requestTool } from '../composables/useToolIntent.js'
import { playWin } from './sound.js'
import { fetchWeather } from './weather.js'
import { searchWeb, formatSearchResultsText } from './webSearch.js'
import { petSay } from './petBridge.js'

const appBridge = {
  navigate: null,
  setTheme: null,
}

let settingsSectionCallback = null
let pendingSettingsSection = null
export function onOpenSettingsSection(fn) {
  settingsSectionCallback = fn
}
export function consumeSettingsSection() {
  const s = pendingSettingsSection
  pendingSettingsSection = null
  return s
}

export function registerAppBridge({ navigate, setTheme }) {
  if (navigate) appBridge.navigate = navigate
  if (setTheme) appBridge.setTheme = setTheme
}

export function navigateTo(view, section) {
  const map = {
    home: 'home', 主页: 'home',
    files: 'files', 文件: 'files', 文件管理: 'files',
    ai: 'ai', AI: 'ai', 'AI助手': 'ai',
    tools: 'tools', 工具: 'tools', 工具箱: 'tools',
    settings: 'settings', 设置: 'settings',
  }
  const target = map[view] || 'home'
  if (target === 'settings' && section) {
    pendingSettingsSection = section
    if (settingsSectionCallback) settingsSectionCallback(section)
  }
  appBridge.navigate && appBridge.navigate(target)
}

export const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'start_timer',
      description: '启动课堂计时器（正计时或倒计时）。当需要计时、倒计时几分钟、限时考试时调用。',
      parameters: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['countdown', 'countup'], description: 'countdown 倒计时，countup 正计时' },
          minutes: { type: 'number', description: '分钟数，例如 5 表示 5 分钟' },
          seconds: { type: 'number', description: '额外秒数，可为 0' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'pause_timer',
      description: '暂停当前正在运行的课堂计时器',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reset_timer',
      description: '重置并清除课堂计时器',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'roll_call',
      description: '随机抽取回答问题（自动避开本轮已点过的）',
      parameters: {
        type: 'object',
        properties: { count: { type: 'number', description: '抽取人数，默认 1' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_tool',
      description: '打开工具箱中的指定工具面板（随机点名、课堂计时器、自动翻页、倒数日、班级值日、考试日程、天气实况）',
      parameters: {
        type: 'object',
        properties: {
          toolId: {
            type: 'string',
            enum: ['roll-call', 'timer', 'auto-pager', 'date-countdown', 'class-duty', 'exam-schedule', 'weather'],
          },
        },
        required: ['toolId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'navigate_to',
      description: '切换工具箱页面（主页、文件管理、AI助手、工具箱、设置）',
      parameters: {
        type: 'object',
        properties: { view: { type: 'string', enum: ['home', 'files', 'ai', 'tools', 'settings'] } },
        required: ['view'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_theme',
      description: '切换界面外观主题：浅色、深色或跟随系统',
      parameters: {
        type: 'object',
        properties: { theme: { type: 'string', enum: ['light', 'dark', 'auto'] } },
        required: ['theme'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_weather',
      description: '获取当前城市实时天气，用于天气问答或判断是否适合户外活动',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_schedule',
      description: '查询班级课程表，获取今天或指定星期几的课程安排',
      parameters: {
        type: 'object',
        properties: { day: { type: 'string', description: 'today 或 mon/tue/wed/thu/fri' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'pet_say',
      description: '让桌面上的小黑桌宠说一句话（显示为桌宠气泡字幕），可用于课堂提醒、点名结果播报、鼓励或趣味互动',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: '要对班级说的话，简洁口语化，建议 30 字以内' },
          seconds: { type: 'number', description: '气泡停留秒数，1–15，默认 5' },
        },
        required: ['text'],
      },
    },
  },
]

/** 在线搜索工具：仅在设置里勾选「在线搜索」时随请求一起下发给模型 */
export const WEB_SEARCH_TOOL = {
  type: 'function',
  function: {
    name: 'web_search',
    description: '联网搜索最新网页资料（新闻、实时数据、事实核查、你不确定的知识）。返回标题、摘要与来源链接。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词，简洁明确' },
        count: { type: 'number', description: '返回结果条数，默认 5，最多 8' },
      },
      required: ['query'],
    },
  },
}

const VIEW_NAMES = { home: '主页', files: '文件管理', ai: 'AI 助手', tools: '工具箱', settings: '设置' }
const THEME_NAMES = { light: '浅色模式', dark: '深色模式', auto: '跟随系统' }

export async function executeToolboxTool(name, rawArgs = {}) {
  const args = rawArgs || {}
  const timer = useTimer()
  const roll = useRollCall()
  const sched = useSchedule()
  const { settings } = useSettings()

  switch (name) {
    case 'start_timer': {
      const m = args.mode === 'countup' ? 'countup' : 'countdown'
      if (m === 'countup') {
        timer.setMode('countup')
        timer.start()
        return {
          text: '已启动正计时，现在开始记录课堂用时。',
          card: { type: 'timer', mode: 'countup', seconds: 0 },
        }
      }
      let total = Math.round((Number(args.minutes) || 0) * 60 + (Number(args.seconds) || 0))
      if (!total && Number(args.seconds) > 0) total = Math.round(Number(args.seconds))
      if (total <= 0) total = 300
      timer.startCountdown(total)
      const disp = formatSeconds(total)
      return {
        text: `已设置并开始 ${disp} 的倒计时，到点会自动播放铃声提醒全班。`,
        card: { type: 'timer', mode: 'countdown', seconds: total },
      }
    }
    case 'pause_timer':
      timer.pause()
      return { text: '计时器已暂停。', card: { type: 'timer-control', action: 'pause' } }
    case 'reset_timer':
      timer.clearTimer()
      return { text: '计时器已重置并清除。', card: { type: 'timer-control', action: 'reset' } }

    case 'roll_call': {
      const res = roll.pickRandom(Number(args.count) || 1)
      if (!res.students.length) return { text: '当前学号范围内没有可抽取的对象，请检查名单或学号范围设置。' }
      playWin()
      const list = res.students.map((s) => (s.name ? `${s.num} 号 ${s.name}` : `${s.num} 号`)).join('、')
      const note = res.refilled ? '（本轮名单已点完一遍，已自动开启新一轮）' : ''
      if (settings.general.petSayRollCall) {
        try { petSay(`抽到 ${list}`, { seconds: 5 }) } catch {}
      }
      return {
        text: `本次随机点到了：${list}${note}。请起立回答问题！`,
        card: { type: 'roll-call', students: res.students, refilled: res.refilled },
      }
    }

    case 'pet_say': {
      const text = String(args.text || '').replace(/\s+/g, ' ').trim().slice(0, 120)
      if (!text) return { text: '缺少要对小黑说的话。' }
      const r = await petSay(text, { seconds: Number(args.seconds) || 5 })
      if (!r.ok) return { text: '桌宠暂时没有响应（可能未启动），无法让小黑说话。' }
      return {
        text: `已让小黑说：「${text}」`,
        card: { type: 'pet-say', text },
      }
    }

    case 'open_tool': {
      const t = findTool(args.toolId)
      if (!t) return { text: `未找到工具 ${args.toolId}` }
      requestTool(t.id)
      navigateTo('tools')
      return {
        text: `已为你打开「${t.name}」。`,
        card: { type: 'open-tool', toolId: t.id, name: t.name },
      }
    }

    case 'navigate_to': {
      navigateTo(args.view || 'home')
      return { text: `已切换到${VIEW_NAMES[args.view] || '主页'}页面。` }
    }

    case 'set_theme': {
      const th = ['light', 'dark', 'auto'].includes(args.theme) ? args.theme : 'light'
      if (appBridge.setTheme) appBridge.setTheme(th)
      return { text: `已切换为${THEME_NAMES[th]}。` }
    }

    case 'get_weather': {
      try {
        const w = await fetchWeather({
          city: settings.weather.city,
          lat: settings.weather.lat,
          lon: settings.weather.lon,
        })
        return {
          text: `${w.city}当前天气：${w.text}，气温 ${w.temp}°C，最高 ${w.high}° / 最低 ${w.low}°，体感 ${w.feels}°，湿度 ${w.humidity}%${w.windScale != null ? '，风力 ' + w.windScale + ' 级' : ''}。数据来源：${w.attribution || (w.source === 'qweather' ? '和风天气' : 'Open-Meteo')}。`,
          card: { type: 'weather', ...w },
        }
      } catch (e) {
        return { text: '暂时无法获取实时天气：' + e.message }
      }
    }

    case 'get_schedule': {
      const { currentInfo } = sched
      let key = args.day || 'today'
      if (key === 'today' || key === '今天') {
        if (currentInfo.value.dayIdx < 0) {
          return { text: '今天是周末，没有安排课程，记得好好休息！', card: { type: 'schedule', label: '周末', courses: [] } }
        }
        key = DAY_KEYS[currentInfo.value.dayIdx]
      } else if (key === 'tomorrow' || key === '明天') {
        const tmr = (new Date().getDay() + 1) % 7
        if (tmr === 0 || tmr === 6) return { text: '明天是周末，没有安排课程，好好休息！' }
        key = DAY_KEYS[tmr - 1]
      }
      const idx = DAY_KEYS.indexOf(key)
      if (idx < 0) return { text: '未识别的星期参数。' }
      const courses = sched.schedule.value[key] || []
      const cur = currentInfo.value
      let extra = ''
      if (key === DAY_KEYS[cur.dayIdx]) {
        if (cur.current) extra = ` 当前正在上第 ${cur.current.index + 1} 节「${cur.current.name}」，还剩 ${cur.current.remainMin} 分钟。`
        if (cur.next) extra += ` 下一节是「${cur.next.name}」（${cur.next.start}）。`
      }
      return {
        text: `${DAY_LABELS[idx]}课程（共 ${courses.length} 节）：${courses.map((c, i) => `${i + 1}.${c}`).join('，')}。${extra}`,
        card: { type: 'schedule', label: DAY_LABELS[idx], courses, currentIndex: key === DAY_KEYS[cur.dayIdx] && cur.current ? cur.current.index : -1 },
      }
    }

    case 'web_search': {
      const q = String(args.query || '').trim()
      if (!q) return { text: '缺少搜索关键词。' }
      const r = await searchWeb(q, { count: Number(args.count) || 5 })
      if (!r.ok) return { text: `联网搜索失败：${r.error || '未知错误'}`, card: { type: 'web-search', query: q, results: [], error: r.error || '' } }
      return { text: formatSearchResultsText(q, r.results), card: { type: 'web-search', query: q, results: r.results } }
    }

    default:
      return { text: `暂不支持的工具操作：${name}` }
  }
}
