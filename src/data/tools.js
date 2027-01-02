export const toolCategories = ['全部', '班级管理', '教学辅助', '天气气象']

export const tools = [
  {
    id: 'roll-call', name: '随机点名', icon: 'dice', category: '班级管理', tag: '常用',
    gradient: ['#0a84ff', '#64d2ff'],
    desc: '不重复随机抽取，支持名单管理与全屏展示',
  },
  {
    id: 'timer', name: '课堂计时器', icon: 'timer', category: '班级管理', tag: '常用',
    gradient: ['#ff9f0a', '#ffd60a'],
    desc: '正计时 / 倒计时，全屏大字与到点铃声',
  },
  {
    id: 'auto-pager', name: '自动翻页', icon: 'file-doc', category: '教学辅助', tag: 'Word',
    gradient: ['#14b8a6', '#0a84ff'],
    desc: '加载 Word 文档并按设定时间与行数自动翻页，适合投影朗读',
  },
  {
    id: 'date-countdown', name: '倒数日', icon: 'hourglass', category: '教学辅助', tag: '主页组件',
    gradient: ['#7c3aed', '#ec4899'],
    desc: '倒计时到指定日期，支持事件名称并可在主页显示小组件',
  },
  {
    id: 'class-duty', name: '班级值日', icon: 'duty', category: '班级管理', tag: '主页组件',
    gradient: ['#34c759', '#30d158'],
    desc: '按考号轮换值日小组：前 2 人擦黑板，其余公区；每天自动换组并可在主页显示小组件',
  },
  {
    id: 'exam-schedule', name: '考试日程', icon: 'calendar-check', category: '班级管理', tag: '主页组件',
    gradient: ['#5e5ce6', '#bf5af2'],
    desc: '填写考试场次与各科时间，主页小组件自动显示最近一场考试倒计时',
  },
  {
    id: 'weather', name: '天气实况', icon: 'cloud-sun', category: '天气气象', tag: '15分钟刷新',
    gradient: ['#0a84ff', '#30d158'],
    desc: '查看全部气象数据：实况、逐小时与10天预报、空气质量、指数与预警',
  },
]

export function findTool(id) {
  return tools.find((t) => t.id === id) || null
}
