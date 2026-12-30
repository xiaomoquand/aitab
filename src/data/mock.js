/* ---------------- 文件类型映射 ---------------- */
export const fileTypeMap = {
  doc: { icon: 'file-doc', color: '#0a84ff', label: '文档' },
  pdf: { icon: 'file-doc', color: '#ff3b30', label: 'PDF' },
  sheet: { icon: 'file-doc', color: '#30d158', label: '表格' },
  image: { icon: 'file-image', color: '#ff375f', label: '图片' },
  video: { icon: 'file-video', color: '#bf5af2', label: '视频' },
  audio: { icon: 'file-audio', color: '#ff9f0a', label: '音频' },
  zip: { icon: 'file-zip', color: '#8e8e93', label: '压缩包' },
}

export const folderColors = {
  blue: '#0a84ff',
  green: '#30d158',
  orange: '#ff9f0a',
  pink: '#ff375f',
  purple: '#bf5af2',
}

/* ---------------- 文件系统（模拟） ---------------- */
export const fileTree = {
  root: {
    folders: [
      { id: 'f-course', name: '课件资料', count: 12, color: 'blue', date: '12-14' },
      { id: 'f-homework', name: '作业收集', count: 36, color: 'green', date: '12-15' },
      { id: 'f-notice', name: '班级通知', count: 8, color: 'orange', date: '12-12' },
      { id: 'f-photo', name: '照片与视频', count: 54, color: 'pink', date: '12-10' },
    ],
    files: [
      { id: 'w1', type: 'doc', name: '第十八周课程安排.docx', size: '2.4 MB', date: '2026-12-15', starred: true },
      { id: 'w2', type: 'pdf', name: '冬季长跑活动方案.pdf', size: '5.8 MB', date: '2026-12-14' },
      { id: 'w3', type: 'sheet', name: '期末复习计划表.xlsx', size: '860 KB', date: '2026-12-13' },
      { id: 'w4', type: 'zip', name: '元旦晚会素材包.zip', size: '128 MB', date: '2026-12-11' },
    ],
  },
  'f-course': {
    folders: [],
    files: [
      { id: 'c1', type: 'doc', name: '分数的初步认识（公开课）.pptx', size: '18.2 MB', date: '2026-12-14', starred: true },
      { id: 'c2', type: 'doc', name: '古诗三首·望洞庭.docx', size: '3.1 MB', date: '2026-12-13' },
      { id: 'c3', type: 'pdf', name: '英语 Unit 6 知识点梳理.pdf', size: '4.2 MB', date: '2026-12-12' },
      { id: 'c4', type: 'video', name: '科学实验·水的沸腾.mp4', size: '246 MB', date: '2026-12-09' },
    ],
  },
  'f-homework': {
    folders: [
      { id: 'f-hw-math', name: '数学作业', count: 18, color: 'purple', date: '12-15' },
      { id: 'f-hw-cn', name: '语文作业', count: 18, color: 'orange', date: '12-15' },
    ],
    files: [
      { id: 'h1', type: 'sheet', name: '第五单元作业完成情况.xlsx', size: '1.1 MB', date: '2026-12-15' },
      { id: 'h2', type: 'doc', name: '优秀作文选（第六期）.docx', size: '6.4 MB', date: '2026-12-13' },
    ],
  },
  'f-notice': {
    folders: [],
    files: [
      { id: 'n1', type: 'doc', name: '关于期末考试安排的通知.docx', size: '280 KB', date: '2026-12-12', starred: true },
      { id: 'n2', type: 'doc', name: '寒假放假时间告知书.docx', size: '320 KB', date: '2026-12-10' },
      { id: 'n3', type: 'audio', name: '家长会语音提醒.m4a', size: '1.8 MB', date: '2026-12-08' },
    ],
  },
  'f-photo': {
    folders: [],
    files: [
      { id: 'p1', type: 'image', name: '运动会班级合影.jpg', size: '8.6 MB', date: '2026-12-10', starred: true },
      { id: 'p2', type: 'image', name: '黑板报评比现场.jpg', size: '6.2 MB', date: '2026-12-06' },
      { id: 'p3', type: 'video', name: '大课间比赛实录.mp4', size: '380 MB', date: '2026-12-05' },
      { id: 'p4', type: 'image', name: '图书馆阅读课.png', size: '4.9 MB', date: '2026-12-02' },
    ],
  },
  'f-hw-math': {
    folders: [],
    files: [
      { id: 'm1', type: 'doc', name: '口算练习第 12 周.docx', size: '420 KB', date: '2026-12-15' },
      { id: 'm2', type: 'pdf', name: '应用题专项训练.pdf', size: '2.6 MB', date: '2026-12-14' },
    ],
  },
  'f-hw-cn': {
    folders: [],
    files: [
      { id: 'k1', type: 'doc', name: '生字词默写清单.docx', size: '360 KB', date: '2026-12-15' },
      { id: 'k2', type: 'audio', name: '课文朗读录音.mp3', size: '12.4 MB', date: '2026-12-13' },
    ],
  },
}

export const searchPool = Object.values(fileTree)
  .flatMap((node) => [...node.folders.map((f) => ({ ...f, isFolder: true })), ...node.files])

/* ---------------- 工具箱（已迁移至完整工具注册表） ---------------- */
export { tools, toolCategories } from './tools.js'

/* ---------------- AI 助手 ---------------- */
export const aiSuggestions = [
  { icon: 'clipboard', text: '帮我总结今天的语文作业要点' },
  { icon: 'wand', text: '出 5 道分数加减法练习题' },
  { icon: 'message', text: '用通俗的话解释光合作用' },
  { icon: 'sparkles', text: '生成一组运动会班级口号' },
]

export const aiModels = [
  { id: 'smart', name: '智能模型', desc: '响应快，适合日常问答', badge: '默认' },
  { id: 'pro', name: '进阶推理模型', desc: '逻辑更强，适合数学题', badge: 'Pro' },
  { id: 'vision', name: '视觉理解模型', desc: '可识别图片与板书', badge: 'Beta' },
]

export const aiHistory = [
  { id: 'h1', title: '分数加减法练习题', time: '10:24', preview: '已为你生成 5 道同分母分数加减题……' },
  { id: 'h2', title: '家长会发言稿提纲', time: '昨天', preview: '建议从班级整体情况、亮点、建议三部分展开……' },
  { id: 'h3', title: '《望洞庭》备课资料', time: '昨天', preview: '这首诗描绘了秋夜洞庭湖的宁静月色……' },
  { id: 'h4', title: '元旦晚会创意节目', time: '周一', preview: '可以安排合唱、课本剧、科学秀三个板块……' },
  { id: 'h5', title: '英语单词记忆方法', time: '上周', preview: '推荐自然拼读 + 艾宾浩斯复习节奏……' },
]

export function getCannedReply(question) {
  const q = question.toLowerCase()
  if (q.includes('作业')) {
    return '今天的语文作业有三项：① 抄写第 21 课生字词各 2 遍；② 背诵《望洞庭》并请家长签字；③ 完成练习册对应课时。建议先完成抄写，再利用 15 分钟熟读成诵，最后用练习册自测巩固。'
  }
  if (q.includes('题') || q.includes('数学') || q.includes('分数')) {
    return '好的，为你准备 5 道同分母分数加减法：\n1. 1/7 + 3/7 = 4/7\n2. 5/9 − 2/9 = 1/3\n3. 2/11 + 6/11 = 8/11\n4. 7/12 − 5/12 = 1/6\n5. 3/8 + 4/8 = 7/8\n记得结果能约分的要约成最简分数，需要我再出一组异分母的吗？'
  }
  if (q.includes('光合')) {
    return '可以把光合作用想象成植物在「做饭」：叶片是厨房，阳光是炉火，二氧化碳和水是食材，植物用它们做出养分（淀粉），同时释放出氧气。公式可以简记为：二氧化碳 + 水 →（光能 / 叶绿体）→ 有机物 + 氧气。'
  }
  if (q.includes('口号') || q.includes('运动会')) {
    return '为三年二班准备了一组口号：\n① 二班二班，锐不可当，超越自我，再创辉煌！\n② 春风吹，战鼓擂，我们二班怕过谁！\n③ 强身健体，立志成才，二班少年，永不言败！\n可以挑选一个作为入场式口号，需要更活泼的版本随时告诉我。'
  }
  return '收到！这是演示环境中的模拟回复。接入真实 AI 服务后，我可以回答学科问题、生成教学素材、整理班级事务。你可以试试下方的推荐问题，体验完整的对话交互。'
}
