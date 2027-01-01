import { ref, computed } from 'vue'
let mammothPromise = null
function loadMammoth() {
  if (!mammothPromise) mammothPromise = import('mammoth').then((m) => m.default || m)
  return mammothPromise
}

const DB_NAME = 'aitab-files-db'
const DB_VERSION = 1
const STORE_NAME = 'items'
const SEED_KEY = 'aitab-files-seeded-v1'

/* 瑞士风格：类型不靠颜色区分（单一信号色只留给主操作），统一墨色底 + 纸色图标 */
const INK_TILE = 'var(--ink)'
export const FILE_TYPE_META = {
  folder: { icon: 'folder', color: INK_TILE, label: '文件夹' },
  doc: { icon: 'file-doc', color: INK_TILE, label: '文档' },
  pdf: { icon: 'file-doc', color: INK_TILE, label: 'PDF' },
  sheet: { icon: 'file-doc', color: INK_TILE, label: '表格' },
  image: { icon: 'file-image', color: INK_TILE, label: '图片' },
  video: { icon: 'file-video', color: INK_TILE, label: '视频' },
  audio: { icon: 'file-audio', color: INK_TILE, label: '音频' },
  zip: { icon: 'file-zip', color: INK_TILE, label: '压缩包' },
  text: { icon: 'file-doc', color: INK_TILE, label: '文本' },
  ppt: { icon: 'file-doc', color: INK_TILE, label: '演示文稿' },
}

export function getTypeMeta(itemOrType) {
  if (!itemOrType) return FILE_TYPE_META.doc
  if (typeof itemOrType === 'object') {
    if (itemOrType.isFolder) return FILE_TYPE_META.folder
    return FILE_TYPE_META[itemOrType.type] || FILE_TYPE_META.doc
  }
  return FILE_TYPE_META[itemOrType] || FILE_TYPE_META.doc
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)))
  const val = n / Math.pow(1024, i)
  if (i === 0) return Math.round(val) + ' B'
  const rounded = val >= 100 ? String(Math.round(val)) : val.toFixed(1).replace(/\.0$/, '')
  return rounded + ' ' + units[i]
}

function todayStr(ts = Date.now()) {
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return d.getFullYear() + '-' + m + '-' + day
}

function uid(prefix = 'it') {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return prefix + '-' + globalThis.crypto.randomUUID()
  }
  return prefix + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10)
}

function extOf(name = '') {
  const idx = name.lastIndexOf('.')
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : ''
}

export function detectFileType(file) {
  const name = (file && file.name) || ''
  const mime = (file && file.type) || ''
  const ext = extOf(name)
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf'
  if (['xls', 'xlsx', 'csv'].includes(ext) || mime.includes('spreadsheet') || mime.includes('excel')) return 'sheet'
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'avif', 'ico'].includes(ext) || mime.startsWith('image/')) return 'image'
  if (['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v'].includes(ext) || mime.startsWith('video/')) return 'video'
  if (['mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac'].includes(ext) || mime.startsWith('audio/')) return 'audio'
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'zip'
  if (['ppt', 'pptx'].includes(ext) || mime.includes('presentationml')) return 'ppt'
  if (['doc', 'docx'].includes(ext) || mime === 'application/msword' || mime.includes('wordprocessingml')) return 'doc'
  if (['txt', 'md', 'json', 'log'].includes(ext) || mime.startsWith('text/') || mime === 'application/json') return 'text'
  return 'doc'
}

/* ---------------- IndexedDB 原生 Promise 封装 ---------------- */
let dbPromise = null
function openDB() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('当前环境不支持 IndexedDB'))
    const req = globalThis.indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      dbPromise = null
      reject(req.error || new Error('IndexedDB 打开失败'))
    }
  })
  return dbPromise
}

async function idbGetAll() {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).getAll()
    req.onsuccess = () => resolve(req.result || [])
    req.onerror = () => reject(req.error)
  })
}

async function idbPutMany(records) {
  if (!records.length) return
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    records.forEach((r) => store.put(r))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 写入失败'))
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 事务中止'))
  })
}

async function idbDeleteMany(ids) {
  if (!ids.length) return
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    ids.forEach((id) => store.delete(id))
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 删除失败'))
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 删除中止'))
  })
}

/* ---------------- 种子数据（真实中文教学文本 + SVG 海报） ---------------- */
function makePosterSvg(opts) {
  const { bg1, bg2, accent, tag, title, sub, footer, iconText } = opts
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">',
    '<defs>',
    '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">',
    '<stop offset="0%" stop-color="' + bg1 + '"/>',
    '<stop offset="100%" stop-color="' + bg2 + '"/>',
    '</linearGradient>',
    '<linearGradient id="card" x1="0" y1="0" x2="0" y2="1">',
    '<stop offset="0%" stop-color="#ffffff" stop-opacity="0.22"/>',
    '<stop offset="100%" stop-color="#ffffff" stop-opacity="0.08"/>',
    '</linearGradient>',
    '</defs>',
    '<rect width="800" height="1000" fill="url(#bg)"/>',
    '<circle cx="680" cy="120" r="180" fill="#ffffff" opacity="0.10"/>',
    '<circle cx="110" cy="880" r="230" fill="#ffffff" opacity="0.08"/>',
    '<circle cx="700" cy="820" r="90" fill="' + accent + '" opacity="0.28"/>',
    '<rect x="70" y="70" width="660" height="860" rx="40" fill="url(#card)" stroke="#ffffff" stroke-opacity="0.35" stroke-width="2"/>',
    '<rect x="290" y="130" width="220" height="46" rx="23" fill="#ffffff" opacity="0.24"/>',
    '<text x="400" y="161" text-anchor="middle" font-family="HarmonyOS Sans, HarmonyOS Sans SC, Microsoft YaHei, sans-serif" font-size="24" font-weight="600" fill="#ffffff">' + tag + '</text>',
    '<circle cx="400" cy="340" r="100" fill="#ffffff" opacity="0.2"/>',
    '<text x="400" y="378" text-anchor="middle" font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif" font-size="92" fill="#ffffff">' + iconText + '</text>',
    '<text x="400" y="545" text-anchor="middle" font-family="HarmonyOS Sans, HarmonyOS Sans SC, Microsoft YaHei, sans-serif" font-size="56" font-weight="700" fill="#ffffff">' + title + '</text>',
    '<text x="400" y="615" text-anchor="middle" font-family="HarmonyOS Sans, HarmonyOS Sans SC, Microsoft YaHei, sans-serif" font-size="30" fill="#ffffff" opacity="0.92">' + sub + '</text>',
    '<rect x="180" y="672" width="440" height="2" fill="#ffffff" opacity="0.35"/>',
    '<text x="400" y="740" text-anchor="middle" font-family="HarmonyOS Sans, HarmonyOS Sans SC, Microsoft YaHei, sans-serif" font-size="25" fill="#ffffff" opacity="0.88">' + footer + '</text>',
    '<text x="400" y="875" text-anchor="middle" font-family="HarmonyOS Sans, HarmonyOS Sans SC, Microsoft YaHei, sans-serif" font-size="20" fill="#ffffff" opacity="0.65">三年级二班 · 班级本地资料库</text>',
    '</svg>',
  ].join('')
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
}

function buildSeedRecords() {
  const now = Date.now()
  const date = todayStr(now)
  const list = []
  const folder = (id, name, parentId = 'root') => {
    list.push({ id, parentId, isFolder: true, name, sizeBytes: 0, mime: '', starred: false, isSeed: true, createdAt: now, updatedAt: now, date })
  }
  const textFile = (id, name, parentId, textContent, starred = false) => {
    const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' })
    const type = detectFileType({ name, type: blob.type })
    list.push({ id, parentId, isFolder: false, name, type, sizeBytes: blob.size, mime: blob.type, textContent, starred, isSeed: true, createdAt: now, updatedAt: now, date })
  }
  const csvFile = (id, name, parentId, textContent) => {
    const blob = new Blob(['\ufeff' + textContent], { type: 'text/csv;charset=utf-8' })
    list.push({ id, parentId, isFolder: false, name, type: 'sheet', sizeBytes: blob.size, mime: 'text/csv;charset=utf-8', textContent, starred: false, isSeed: true, createdAt: now, updatedAt: now, date })
  }
  const imageFile = (id, name, parentId, blob, starred = false) => {
    list.push({ id, parentId, isFolder: false, name, type: 'image', sizeBytes: blob.size, mime: blob.type, blob, starred, isSeed: true, createdAt: now, updatedAt: now, date })
  }

  folder('f-course', '课件资料')
  folder('f-homework', '作业收集')
  folder('f-notice', '班级通知')
  folder('f-photo', '照片与视频')
  folder('f-hw-math', '数学作业', 'f-homework')
  folder('f-hw-cn', '语文作业', 'f-homework')

  textFile('seed-week', '第十八周课程安排.txt', 'root', [
    '第十八周课程安排（三年级二班）',
    '',
    '一、本周主题',
    '本周围绕「期末复习与冬季锻炼」展开，兼顾知识梳理、方法总结和劳逸结合。晨读时间为每天 7:50-8:10，请各组长按时清点人数并组织朗读。',
    '',
    '二、每日课程与活动重点',
    '周一：上午语文（古诗三首复习）、数学（分数初步认识练习）；下午英语 Unit 6 词汇过关。第七节课后进行卫生大扫除。',
    '周二：上午数学（应用题专项训练）、语文（生字词听写）；下午科学实验课《水的沸腾》，请提前准备实验记录单。',
    '周三：上午语文（阅读理解方法指导）、数学（单元检测与讲评）；下午班会课「冬季安全教育」，重点强调上下楼梯防滑与取暖安全。',
    '周四：上午英语（情景对话演练）、数学（错题整理）；下午图书馆阅读课，请同学们自带一本课外书并做好摘抄。',
    '周五：上午班级作业查漏补缺、口算竞赛；下午冬季长跑活动总结与表彰，发放下周预习清单。',
    '',
    '三、温馨提示',
    '1. 请家长督促孩子每天保证 8 小时以上睡眠，带齐水杯与保暖衣物。',
    '2. 本周五放学时间照常，请值日生检查门窗与多媒体设备电源。',
  ].join('\n'), true)

  textFile('seed-run', '冬季长跑活动方案.txt', 'root', [
    '三年级二班冬季长跑活动方案',
    '',
    '一、指导思想',
    '为增强学生体质、磨练意志品质，营造「阳光体育、健康校园」的良好氛围，结合学校冬季体育锻炼要求，特组织本次班级冬季长跑活动。',
    '',
    '二、活动主题',
    '奔跑迎寒冬，坚持强体魄。',
    '',
    '三、时间与对象',
    '1. 活动时间：第十八周周五下午 16:00-16:40（如遇雨雪或重度雾霾天气顺延至下周一）。',
    '2. 参与对象：全班学生及班主任、副班主任；身体不适或近期有伤病学生凭请假条在终点担任志愿者或啦啦队员。',
    '',
    '四、活动路线与流程',
    '1. 集合热身（15:50-16:00）：操场主席台前按四列纵队集合，体育委员带领做关节活动与动态拉伸。',
    '2. 正式起跑（16:00-16:30）：沿操场跑道逆时针进行，男生 1200 米（3 圈），女生 1000 米（2.5 圈）。采用分组错峰起跑，每两组间隔 1 分钟。',
    '3. 终点冲线与放松（16:30-16:40）：终点设饮水补给点，跑完后慢走 3 分钟，不得立即坐下或饮用冰水。',
    '',
    '五、安全保障与注意事项',
    '1. 学生统一穿运动鞋与宽松校服，裤脚不宜过长；不佩戴围巾、硬物饰品跑步。',
    '2. 班主任在弯道内侧值守，副班主任在终点接应；赛道旁安排 4 名学生志愿者维持秩序，提醒跑者不推挤、不逆行。',
    '3. 若出现头晕、胸闷等不适，立即举手示意，由志愿者搀扶至休息区，校医随时待命。',
    '',
    '六、评比奖励',
    '设「坚持之星」10 名、「最快进步奖」5 名，并为全班颁发「阳光运动班集体」流动红旗。',
  ].join('\n'))

  csvFile('seed-plan-csv', '期末复习计划表.csv', 'root', [
    '学科,复习时间,复习重点,学习方式,完成情况',
    '语文,12月21日-12月25日,课本生字词、必背古诗文默写,每日晨读+听写,进行中',
    '语文,12月26日-12月29日,课内阅读理解答题规范与概括方法,典型例题精讲+限时训练,未开始',
    '数学,12月21日-12月24日,分数初步认识、两位数乘除法口算,口算天天练+错题本重做,进行中',
    '数学,12月25日-12月29日,应用题数量关系分析与单位换算,专项训练卷+小组互讲,未开始',
    '英语,12月22日-12月28日,Unit 1-6 核心单词、重点句型与情景对话,单词卡片配对+课堂抢答,进行中',
  ].join('\n'))

  textFile('seed-nye', '元旦晚会节目单.txt', 'root', [
    '「迎新年·向未来」班级元旦联欢会节目单',
    '',
    '时间：12月31日 14:00-16:00    地点：本班教室',
    '主持人：林晓阳、陈思雨',
    '',
    '1. 开场合唱《新年好》—— 全班同学',
    '2. 课本剧《狐假虎威》—— 第三小组',
    '3. 口风琴独奏《欢乐颂》—— 周子墨',
    '4. 趣味科学小实验「不会湿的纸团」—— 科学兴趣小组',
    '5. 诗歌朗诵《假如我有一支马良的神笔》—— 语文课代表领诵',
    '6. 互动游戏：你画我猜（词语均为本学期课本词汇）',
    '7. 舞蹈串烧《青春律动》—— 舞蹈社团',
    '8. 闭幕大合唱《明天会更好》—— 全班同学',
    '',
    '备注：教室布置由宣传委员负责，零食以水果和健康点心为主，离场前各小组清理本组桌面垃圾。',
  ].join('\n'))

  textFile('seed-fraction', '分数的初步认识（公开课）教案.txt', 'f-course', [
    '《分数的初步认识》公开课教案',
    '',
    '【授课对象】小学三年级学生（40 分钟）',
    '【教材分析】本节课是学生第一次接触分数，是从整数认识向分数认识拓展的关键起点，核心是理解「平均分」和「部分与整体的关系」。',
    '',
    '一、教学目标',
    '1. 知识与技能：初步认识几分之一，能结合具体情境说出 1/2、1/4、1/8 表示的含义，会读、会写简单分数，知道分子、分数线、分母各部分的名称。',
    '2. 过程与方法：通过折纸、涂色、分月饼等动手操作活动，经历分数产生的过程，培养观察、比较与动手实践能力。',
    '3. 情感态度：感受数学与日常生活的密切联系，在合作探究中体会「公平分配」与「平均分」的数学思想。',
    '',
    '二、教学重难点',
    '重点：理解几分之一的含义，掌握分数各部分的名称与读写法。',
    '难点：理解「平均分」是产生分数的前提；理解同一个整体被平均分的份数不同，得到的分数大小也不同。',
    '',
    '三、教学准备',
    '教师：多媒体课件、圆形和正方形月饼教具图片、磁贴板书。',
    '学生：每人准备正方形、圆形纸片各 2 张，彩笔和直尺。',
    '',
    '四、教学过程',
    '（一）情境导入（5 分钟）',
    '出示分月饼情境：把 4 个月饼平均分给 2 人，每人得几个？把 2 个月饼平均分给 2 人，每人得几个？追问：把 1 个月饼平均分给 2 人，每人得几个？「半个」用数学上的数该怎样表示？引出分数 1/2。',
    '（二）动手探究（15 分钟）',
    '1. 学生拿出圆形纸片对折后涂色，表示其中的一份，同桌互相说一说 1/2 表示「把圆平均分成 2 份，涂色部分占其中 1 份」。',
    '2. 对比反例：出示没有平均分的圆片涂色图，讨论为什么不能用 1/2 表示，强化「平均分」的前提。',
    '3. 自主创作：用正方形纸片折一折、涂一涂，创造出 1/4、1/8 或其他几分之一，并上台展示讲解。',
    '（三）读写与认识各部分名称（8 分钟）',
    '讲解分数线表示「平均分」，分母表示「平均分的份数」，分子表示「取的份数」。示范 1/2 读作「二分之一」，先读分母再读分子。学生书空练习书写 3 个分数。',
    '（四）分层练习与总结（12 分钟）',
    '基础练习：看图说出涂色部分用几分之一表示。提升练习：辨析图形阴影与空白部分各占整体的几分之一。课堂总结：请学生用一句话说说今天学会了什么，布置课后「寻找生活中的分数」小任务。',
    '',
    '五、板书设计',
    '分数的初步认识',
    '把 1 个月饼 平均分成 2 份 → 每份是它的 1/2（二分之一）',
    '1 —— 分子（取的份数）',
    '—— 分数线（平均分）',
    '2 —— 分母（平均分的份数）',
  ].join('\n'), true)

  textFile('seed-poem', '古诗三首·望洞庭.txt', 'f-course', [
    '望洞庭',
    '〔唐〕刘禹锡',
    '',
    '湖光秋月两相和，潭面无风镜未磨。',
    '遥望洞庭山水翠，白银盘里一青螺。',
    '',
    '【注释】',
    '洞庭：洞庭湖，在今湖南省北部。',
    '相和：相互映衬、和谐融和。',
    '潭面：指湖面。',
    '镜未磨：古人使用的铜镜未经打磨时表面朦胧，这里比喻月下湖面薄雾轻笼、水波不兴的景象。',
    '山水翠：一作「山水色」，指君山与湖水的苍翠色彩。',
    '',
    '【译文】',
    '洞庭湖的湖水与秋天的月光交相辉映，显得十分和谐。湖面上没有一丝风，就像一面未经打磨的铜镜。远远望去，洞庭湖山水一片苍翠，好似一只白银盘里放着一枚小小的青螺。',
    '',
    '【赏析】',
    '诗人以轻快的笔触勾勒秋夜洞庭的静美。前两句写近景，以「镜未磨」比喻月夜湖面的朦胧柔和；后两句写远望，把八百里洞庭比作「白银盘」，把湖中的君山比作「青螺」，想象新奇贴切，展现了诗人壮阔而细腻的艺术构思。',
  ].join('\n'))

  textFile('seed-en', '英语 Unit 6 知识点梳理.txt', 'f-course', [
    '英语 Unit 6 知识点梳理（Colors and Shapes 主题拓展）',
    '',
    '一、核心词汇',
    '颜色类：red 红色、blue 蓝色、yellow 黄色、green 绿色、orange 橙色、purple 紫色、pink 粉色、brown 棕色、black 黑色、white 白色。',
    '物品与形状类：circle 圆形、square 正方形、triangle 三角形、star 星星、book 书本、ruler 尺子、bag 书包、pencil box 铅笔盒。',
    '',
    '二、重点句型',
    '1. What color is it? —— It is blue.（它是什么颜色？——它是蓝色的。）',
    '2. What color are they? —— They are yellow and green.（它们是什么颜色？——它们是黄绿相间的。）',
    '3. I can see a red star.（我能看见一颗红色的星星。）',
    '4. How many pencils can you see? —— I can see eight.（你能看见几支铅笔？——我能看见八支。）',
    '',
    '三、语法小贴士',
    '1. 问单数物品颜色用 is it，回答用 It is + 颜色；问复数物品用 are they，回答用 They are + 颜色。',
    '2. 颜色词修饰名词时放在名词前面，如 a green bag（一个绿色的书包）。',
    '',
    '四、课堂活动建议',
    '开展「教室寻宝颜色卡」游戏：学生抽取颜色词卡片，在教室里找出对应颜色的物品并用句型「I can see...」造句，巩固词汇与句型的综合运用。',
  ].join('\n'))

  textFile('seed-essay', '优秀作文选（第六期）.txt', 'f-homework', [
    '优秀作文选（第六期）—— 冬日校园',
    '',
    '【第一篇】雪后的小操场（王雨桐）',
    '早晨推开教室门，一阵清凉的风扑面而来。窗外的小操场盖上了厚厚的白毯子，篮球架戴上了白帽子，连跑道边的小松树也披上了银装。下课铃一响，同学们像一群快乐的小鸟飞向操场。我们堆了一个笑眯眯的雪人，用两颗黑石子当眼睛，用一根胡萝卜当鼻子。上课铃响了，大家依依不舍地回到教室，小脸冻得通红，心里却暖洋洋的。',
    '',
    '【第二篇】一次难忘的跑步比赛（李浩然）',
    '发令枪「砰」的一声响了，我像离弦的箭一样冲了出去。跑到第二圈时，我的腿像灌了铅一样沉，真想停下来歇一歇。这时，耳边传来同学们响亮的加油声：「浩然加油！坚持就是胜利！」我咬紧牙关，摆动双臂，一步一步向终点跑去。最后我得了第三名，虽然没拿第一，但我战胜了自己！',
    '',
    '教师点评：两篇习作都能抓住细节描写，比喻生动形象，把冬日的景与人物的心情写得真切自然。',
  ].join('\n'))

  csvFile('seed-hw-sheet', '第五单元作业完成情况.csv', 'f-homework', [
    '小组,应交人数,实交人数,优秀人数,需订正人数,备注',
    '第一小组,8,8,6,1,整体完成质量高',
    '第二小组,8,7,5,2,1人病假未交已登记',
    '第三小组,8,8,7,1,书写工整',
    '第四小组,8,8,4,3,应用题审题需加强',
    '第五小组,8,8,6,0,全部按时上交',
    '合计,40,39,28,7,未交同学周五前补齐',
  ].join('\n'))

  textFile('seed-math1', '口算练习第 12 周.txt', 'f-hw-math', [
    '第 12 周口算天天练（限时 5 分钟）',
    '',
    '一、两位数乘一位数',
    '12×4=    23×3=    31×2=    42×2=    11×8=',
    '15×5=    24×4=    16×3=    25×2=    18×4=',
    '',
    '二、除法口算',
    '36÷3=    48÷4=    69÷3=    84÷2=    96÷3=',
    '45÷5=    56÷7=    63÷9=    81÷9=    72÷8=',
    '',
    '三、同分母分数加减法',
    '1/5 + 2/5 =     3/7 + 2/7 =     5/8 - 2/8 =',
    '4/9 + 3/9 =     7/10 - 3/10 =    1 - 3/6 =',
    '',
    '参考答案：',
    '一：48、69、62、84、88、75、96、48、50、72',
    '二：12、12、23、42、32、9、8、7、9、9',
    '三：3/5、5/7、3/8、7/9、4/10、3/6（第 6 题化简后为 1/2）',
  ].join('\n'))

  textFile('seed-math2', '应用题专项训练.txt', 'f-hw-math', [
    '三年级数学应用题专项训练（含解题思路）',
    '',
    '1. 学校图书馆新买来 6 包故事书，每包 24 本。把这些书平均分给 4 个年级，每个年级分到多少本？',
    '   【思路】先求总本数：6 × 24 = 144（本），再平均分：144 ÷ 4 = 36（本）。',
    '',
    '2. 一块长方形菜地，长 12 米，宽 8 米。四周围上篱笆（一面靠墙的长边不围），至少需要多少米篱笆？',
    '   【思路】长边靠墙时篱笆最短，只围一条长和两条宽：12 + 8 × 2 = 28（米）。',
    '',
    '3. 小明有 3/8 张彩纸，小红有 2/8 张彩纸。两人合起来一共有几分之几张彩纸？小明比小红多几分之几张？',
    '   【思路】同分母分数相加减，分母不变，分子相加减：3/8 + 2/8 = 5/8；3/8 - 2/8 = 1/8。',
    '',
    '4. 一辆公共汽车限乘 45 人，三年二班 40 名师生要包车去科技馆参观，包 1 辆车够坐吗？还剩几个空座位？',
    '   【思路】40 < 45，够坐；空座位数：45 - 40 = 5（个）。',
  ].join('\n'))

  textFile('seed-cn1', '生字词默写清单.txt', 'f-hw-cn', [
    '三年级上册语文生字词默写清单（第 6-8 单元）',
    '',
    '一、必默词语',
    '1. 第 6 单元：海滨、沙滩、贝壳、海鸥、朝霞、渔民、遍布、躺着、庭院、偶遇。',
    '2. 第 7 单元：演奏、手风琴、温柔、感受、激动、乐器、雨滴、滴答。',
    '   易错提示：「演奏」的「奏」下面是「天」不是「木」；「温柔」的「柔」上边是「矛」。',
    '3. 第 8 单元：郊外、散步、胸脯、弯腰、或者、可惜、诚实、养病。',
    '   易错提示：「胸脯」二字都是月字旁；「诚实」的「诚」右边是「成」。',
    '',
    '二、背诵过关篇目',
    '《望洞庭》《山行》《赠刘景文》《夜书所见》，要求不漏字、不加字、标点正确，默写后自查一遍。',
  ].join('\n'))

  textFile('seed-notice1', '关于期末考试安排的通知.txt', 'f-notice', [
    '关于期末考试安排的通知',
    '',
    '各年级组、各位任课教师、各位家长：',
    '根据本学期教学工作计划，经学校教务处研究，现将期末质量监测考试安排通知如下：',
    '',
    '一、考试时间',
    '第十九周星期三至星期四（12 月 30 日—12 月 31 日），具体场次安排如下：',
    '1. 12 月 30 日（周三）上午 8:30-10:00 语文；下午 14:00-15:30 数学。',
    '2. 12 月 31 日（周四）上午 9:00-10:00 英语；下午 14:00-15:00 科学与道德与法治综合。',
    '',
    '二、考场与座次安排',
    '三至六年级按原班级考场考试，单人单桌，课桌抽屉清空并保持面向前方。考试前一天放学前，各班值日生协助班主任完成考场布置与卫生打扫。',
    '',
    '三、考试纪律与注意事项',
    '1. 请学生提前 20 分钟到达考场，携带黑色签字笔、铅笔、橡皮、直尺、三角板与圆规，严禁携带手机、智能手表等电子设备进入考场。',
    '2. 答题前务必在试卷指定位置写清班级、姓名与考号；答题卡填涂规范，作图题先用铅笔后描黑。',
    '3. 开考 15 分钟后不得入场；考试期间保持安静，独立完成作答。',
    '',
    '四、考后安排',
    '考试结束后按正常放学时间接孩子。请各位家长合理安排假期作息，避免过度焦虑，陪伴孩子做好试卷分析与假期阅读规划。',
    '',
    '特此通知，请遵照执行。',
    '',
    '学校教务处',
    '2026年12月22日',
  ].join('\n'), true)

  textFile('seed-notice2', '寒假放假时间告知书.txt', 'f-notice', [
    '寒假放假时间告知书',
    '',
    '尊敬的家长朋友：',
    '您好！本学期即将结束，衷心感谢您一直以来对学校工作的理解与支持。根据校历安排，现将寒假相关事宜告知如下：',
    '',
    '一、放假时间',
    '学生自 2027 年 1 月 23 日起正式放寒假；下学期报到时间为 2027 年 2 月 22 日上午 8:30，报到时携带《寒假生活手册》及各科实践作业。',
    '',
    '二、假期安全与成长建议',
    '1. 交通安全：外出遵守交通规则，不闯红灯，未满 12 周岁不骑自行车上路。',
    '2. 用火用电安全：规范使用取暖设备，燃放烟花爆竹须在家长陪同下到指定区域进行。',
    '3. 健康作息：坚持每天锻炼 1 小时，控制电子产品使用时长，保证充足睡眠。',
    '4. 阅读与实践：完成「寒假读一本好书」活动，记录读书笔记；参与一次家务劳动或社区志愿服务。',
    '',
    '祝孩子们度过一个平安、充实、快乐的寒假！',
    '',
    '三年级二班班主任',
    '2026年12月20日',
  ].join('\n'))

  imageFile('seed-img1', '运动会班级海报.svg', 'f-photo', makePosterSvg({
    bg1: '#0a84ff', bg2: '#5b4bff', accent: '#ffd60a', tag: '阳光体育节',
    title: '青春跃动', sub: '逐梦赛场 · 快乐成长', footer: '三年级二班 秋季运动会纪念', iconText: '🏆',
  }), true)
  imageFile('seed-img2', '黑板报评比海报.svg', 'f-photo', makePosterSvg({
    bg1: '#ff6a3d', bg2: '#e02f84', accent: '#ffe066', tag: '班级文化展示',
    title: '最美黑板报', sub: '一笔一画 绘出心中梦想', footer: '创意与色彩的校园舞台', iconText: '🎨',
  }))
  imageFile('seed-img3', '图书馆阅读课海报.svg', 'f-photo', makePosterSvg({
    bg1: '#16a085', bg2: '#0a84ff', accent: '#8ef6d2', tag: '书香满校园',
    title: '静心阅读', sub: '每周四下午 · 与好书相伴', footer: '让阅读成为一种生活习惯', iconText: '📚',
  }))

  return list
}

/* ---------------- 模块级共享状态 ---------------- */
const items = ref([])
const ready = ref(false)
let initPromise = null
const urlCache = new Map()
const textCache = new Map()

function readSeededFlag() {
  try { return globalThis.localStorage.getItem(SEED_KEY) === '1' } catch { return false }
}
function writeSeededFlag() {
  try { globalThis.localStorage.setItem(SEED_KEY, '1') } catch {}
}

function revokeUrlsFor(id) {
  for (const key of Array.from(urlCache.keys())) {
    if (key.startsWith(id + ':')) {
      try { URL.revokeObjectURL(urlCache.get(key)) } catch {}
      urlCache.delete(key)
    }
  }
  for (const key of Array.from(textCache.keys())) {
    if (key.startsWith(id + ':')) textCache.delete(key)
  }
}

export function revokeAllUrls() {
  for (const url of urlCache.values()) {
    try { URL.revokeObjectURL(url) } catch {}
  }
  urlCache.clear()
}

function findItem(id) {
  return items.value.find((it) => it.id === id) || null
}

function childrenOf(parentId = 'root') {
  const folders = []
  const files = []
  for (const it of items.value) {
    if (it.parentId !== parentId) continue
    if (it.isFolder) {
      let count = 0
      for (const c of items.value) if (c.parentId === it.id) count++
      folders.push({ ...it, count })
    } else {
      files.push(it)
    }
  }
  folders.sort((a, b) => a.createdAt - b.createdAt)
  files.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
  return { folders, files }
}

function pathOf(id = 'root') {
  if (!id || id === 'root') return '我的文件'
  const names = []
  const seen = new Set()
  let cur = findItem(id)
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    names.push(cur.name)
    if (!cur.parentId || cur.parentId === 'root') break
    cur = findItem(cur.parentId)
  }
  return ['我的文件', ...names.reverse()].join(' / ')
}

async function init() {
  if (initPromise) return initPromise
  initPromise = (async () => {
    try {
      let all = await idbGetAll()
      const seeded = readSeededFlag()
      if (!seeded) {
        if (!all.length) {
          const seeds = buildSeedRecords()
          await idbPutMany(seeds)
          all = await idbGetAll()
        }
        writeSeededFlag()
      }
      items.value = all
    } catch (err) {
      console.error('[fileStore] 初始化失败：', err)
    } finally {
      ready.value = true
    }
  })().catch((err) => {
    initPromise = null
    ready.value = true
    throw err
  })
  return initPromise
}

async function uploadFiles(fileList, parentId = 'root') {
  const files = Array.from(fileList || [])
  const now = Date.now()
  const date = todayStr(now)
  const added = files.map((file, idx) => ({
    id: uid('f'),
    parentId,
    isFolder: false,
    name: file.name || '未命名文件 ' + (idx + 1),
    type: detectFileType(file),
    sizeBytes: file.size || 0,
    mime: file.type || '',
    blob: file,
    starred: false,
    isSeed: false,
    createdAt: now + idx,
    updatedAt: now + idx,
    date,
  }))
  await idbPutMany(added)
  items.value = [...items.value, ...added]
  return added
}

async function createFolder(name, parentId = 'root') {
  const clean = String(name || '').trim()
  if (!clean) throw new Error('文件夹名称不能为空')
  const now = Date.now()
  const record = {
    id: uid('folder'),
    parentId,
    isFolder: true,
    name: clean,
    sizeBytes: 0,
    mime: '',
    starred: false,
    isSeed: false,
    createdAt: now,
    updatedAt: now,
    date: todayStr(now),
  }
  await idbPutMany([record])
  items.value = [...items.value, record]
  return record
}

async function renameItem(id, newName) {
  const item = findItem(id)
  const clean = String(newName || '').trim()
  if (!item || !clean) return null
  let finalName = clean
  if (!item.isFolder) {
    const dot = item.name.lastIndexOf('.')
    const origExt = dot > 0 ? item.name.slice(dot) : ''
    const hasExt = /\.[A-Za-z0-9]{1,10}$/.test(clean)
    if (origExt && !hasExt) finalName = clean + origExt
  }
  if (finalName === item.name) return item
  const updated = { ...item, name: finalName, updatedAt: Date.now(), date: todayStr() }
  await idbPutMany([updated])
  revokeUrlsFor(id)
  items.value = items.value.map((it) => (it.id === id ? updated : it))
  return updated
}

function getDescendantIds(folderId) {
  const result = new Set()
  const queue = [folderId]
  while (queue.length) {
    const cur = queue.shift()
    for (const it of items.value) {
      if (it.parentId === cur && !result.has(it.id)) {
        result.add(it.id)
        if (it.isFolder) queue.push(it.id)
      }
    }
  }
  return result
}

async function moveItem(id, targetFolderId = 'root') {
  const item = findItem(id)
  const targetId = targetFolderId || 'root'
  if (!item || id === targetId) return false
  if (item.parentId === targetId) return false
  if (targetId !== 'root') {
    const target = findItem(targetId)
    if (!target || !target.isFolder) return false
  }
  if (item.isFolder) {
    const descendants = getDescendantIds(id)
    if (descendants.has(targetId)) return false
  }
  const updated = { ...item, parentId: targetId, updatedAt: Date.now() }
  await idbPutMany([updated])
  items.value = items.value.map((it) => (it.id === id ? updated : it))
  return true
}

async function deleteItems(ids = []) {
  const removeSet = new Set(ids)
  for (const id of Array.from(removeSet)) {
    for (const desc of getDescendantIds(id)) removeSet.add(desc)
  }
  const list = Array.from(removeSet)
  if (!list.length) return
  await idbDeleteMany(list)
  list.forEach(revokeUrlsFor)
  items.value = items.value.filter((it) => !removeSet.has(it.id))
}

async function toggleStar(id) {
  const item = findItem(id)
  if (!item) return
  const updated = { ...item, starred: !item.starred }
  await idbPutMany([updated])
  items.value = items.value.map((it) => (it.id === id ? updated : it))
  return updated.starred
}

function getObjectUrl(item) {
  if (!item) return ''
  const key = item.id + ':' + item.updatedAt
  const cached = urlCache.get(key)
  if (cached) return cached
  for (const k of Array.from(urlCache.keys())) {
    if (k.startsWith(item.id + ':')) {
      try { URL.revokeObjectURL(urlCache.get(k)) } catch {}
      urlCache.delete(k)
    }
  }
  const blob = item.blob instanceof Blob
    ? item.blob
    : new Blob([item.textContent || ''], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  urlCache.set(key, url)
  return url
}

function isExtractableText(item) {
  if (!item || item.isFolder) return false
  if (typeof item.textContent === 'string') return true
  const ext = extOf(item.name)
  if (['txt', 'md', 'csv', 'json', 'log'].includes(ext)) return true
  if (item.mime && (item.mime.startsWith('text/') || item.mime === 'application/json')) return true
  if (item.type === 'text') return true
  if (item.blob && (ext === 'docx' || (item.mime && item.mime.includes('wordprocessingml')))) return true
  return false
}

function getPreviewText(item) {
  if (!item) return Promise.resolve('')
  if (typeof item.textContent === 'string') return Promise.resolve(item.textContent)
  const key = item.id + ':' + item.updatedAt
  if (textCache.has(key)) return textCache.get(key)
  const promise = (async () => {
    if (!item.blob || !(item.blob instanceof Blob)) return ''
    const ext = extOf(item.name)
    const mime = item.mime || item.blob.type || ''
    if (ext === 'docx' || mime.includes('wordprocessingml')) {
      const mammoth = await loadMammoth()
      const res = await mammoth.extractRawText({ arrayBuffer: await item.blob.arrayBuffer() })
      return (res && res.value) || ''
    }
    if (mime.startsWith('text/') || mime === 'application/json' || ['txt', 'md', 'csv', 'json', 'log'].includes(ext) || item.type === 'text') {
      return await item.blob.text()
    }
    return ''
  })().catch((err) => {
    textCache.delete(key)
    console.warn('[fileStore] 文本提取失败：', item.name, err)
    return ''
  })
  textCache.set(key, promise)
  return promise
}

const totalBytes = computed(() =>
  items.value.reduce((sum, it) => (it.isFolder ? sum : sum + (it.sizeBytes || 0)), 0)
)
const fileCount = computed(() => items.value.filter((it) => !it.isFolder).length)

export function useFileStore() {
  return {
    items,
    ready,
    init,
    childrenOf,
    uploadFiles,
    createFolder,
    renameItem,
    moveItem,
    deleteItems,
    toggleStar,
    getObjectUrl,
    revokeAllUrls,
    getPreviewText,
    isExtractableText,
    totalBytes,
    fileCount,
    formatBytes,
    getTypeMeta,
    FILE_TYPE_META,
    pathOf,
    getDescendantIds,
  }
}
