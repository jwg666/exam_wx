// 题库详情：对齐 Web 版 pages/bank/[id].vue（路由守卫对齐 middleware/auth.global.ts，需登录）
// - GET /api/banks/{id}：题库详情含题目目录（测评题库不下发 ans/exp）
// - 三个入口：顺序练习(practice) / 错题重练(exam, GET /api/wrong-book?bankId=) / 随机10题(exam, GET /api/banks/{id}/random?n=10)
// - 测评题库（mbti/iq）：单一「开始测评」入口，kind='assessment'、mode='exam'
const { api } = require('../../utils/api.js')
const store = require('../../utils/store.js')
const toast = require('../../utils/toast.js')
const quizState = require('../../utils/quizState.js')

const CAT_EMOJI = {
  exam: '📝',
  skill: '🛠️',
  license: '📜',
  language: '🌐',
  interest: '🎨',
  assess: '🎭'
}
const CAT_NAME_EMOJI = {
  '考试类': '📝',
  '技能类': '🛠️',
  '资格类': '📜',
  '语言类': '🌐',
  '兴趣类': '🎨',
  '专业测评': '🎭'
}

// IQ 分数说明：与服务端 buildIqReport 的换算与分档完全一致
// （正确率线性映射 60~145；正态分布 均值100 标准差15，percentile 估算超越人群比例）
const IQ_TIERS = [
  { range: '135 ~ 145', label: '极有天赋', color: '#A78BFA',
    advice: '推理能力极为出众，远超绝大多数人。可挑战竞赛级题目或研究型课题。' },
  { range: '120 ~ 134', label: '优秀', color: '#34D399',
    advice: '逻辑思维非常扎实，学新知识往往更快。复杂问题拆解与多角度思考是优势。' },
  { range: '110 ~ 119', label: '中上', color: '#60A5FA',
    advice: '思维能力良好，多数推理问题都能从容应对。练习数列与逻辑题可再上台阶。' },
  { range: '90 ~ 109', label: '中等', color: '#FBBF24',
    advice: '推理能力处于正常范围，日常问题处理没有压力。坚持刻意练习会看到提升。' },
  { range: '60 ~ 89', label: '待提升', color: '#FB923C',
    advice: '可能发挥不够理想或题目类型不熟。放慢节奏、善用排除法，多练几组再试试。' }
]
const IQ_CATS = ['数列推理', '数字运算', '逻辑推理', '语言文字', '空间想象', '图形推理']

function emojiOf(bank) {
  return CAT_EMOJI[bank.type] || CAT_NAME_EMOJI[bank.typeName || bank.type_name] || '📚'
}

// 16 型人格图鉴：与分析报告页（shared/assessment.ts）同一套事实，按四组分栏展示
const MBTI_GROUPS = [
  {
    key: 'NT', title: '分析家', emoji: '🔬', color: '#A78BFA',
    note: '理性与策略，擅长洞察系统与规律',
    types: [
      { code: 'INTJ', name: '建筑师', tagline: '独立而深邃的战略思考者' },
      { code: 'INTP', name: '逻辑学家', tagline: '沉迷理解世界底层规律' },
      { code: 'ENTJ', name: '指挥官', tagline: '天生的领导者与组织者' },
      { code: 'ENTP', name: '辩论家', tagline: '点子层出不穷的挑战者' }
    ]
  },
  {
    key: 'NF', title: '外交家', emoji: '💫', color: '#34D399',
    note: '共情与理想，关注人的感受与意义',
    types: [
      { code: 'INFJ', name: '提倡者', tagline: '温和外表下有坚定的信念' },
      { code: 'INFP', name: '调停者', tagline: '为认同的价值而活的理想家' },
      { code: 'ENFJ', name: '主人公', tagline: '热衷于看见每个人变好' },
      { code: 'ENFP', name: '竞选者', tagline: '把生活过成冒险的收藏家' }
    ]
  },
  {
    key: 'SJ', title: '守护者', emoji: '🛡️', color: '#60A5FA',
    note: '秩序与责任，让一切井然可靠',
    types: [
      { code: 'ISTJ', name: '物流师', tagline: '可靠到可以托付一切' },
      { code: 'ISFJ', name: '守卫者', tagline: '默默守护身边人的后盾' },
      { code: 'ESTJ', name: '总经理', tagline: '秩序和效率的代言人' },
      { code: 'ESFJ', name: '执政官', tagline: '把所有人都照顾妥帖' }
    ]
  },
  {
    key: 'SP', title: '探险家', emoji: '⚡', color: '#F59E0B',
    note: '行动与体验，活在当下的实干派',
    types: [
      { code: 'ISTP', name: '鉴赏家', tagline: '用双手拆解并征服世界' },
      { code: 'ISFP', name: '探险家', tagline: '用审美温柔感受当下' },
      { code: 'ESTP', name: '企业家', tagline: '哪里有机遇哪里就有他' },
      { code: 'ESFP', name: '表演者', tagline: '自带聚光灯的快乐源泉' }
    ]
  }
]

// '#8B5CF6' → '139,92,246'
function rgbStr(hex) {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex || '')
  if (!m) return null
  const n = parseInt(m[1], 16)
  return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255)
}

Page({
  data: {
    guest: false,
    loading: true,
    bank: null,
    coverBg: '',
    isAssessment: false,
    reportWord: '人格',
    assessCount: 0,
    progress: 0,
    pct: 0,
    wrongCount: 0,
    questions: [],
    loadingRandom: false,
    loadingWrong: false
  },

  onLoad(options) {
    this.bankId = (options && options.id) || ''
    this.bankRaw = null
    this.loaded = false
    this.loginJumped = false
  },

  onShow() {
    // 登录守卫（对齐 Web auth.global.ts：/bank/[id] 不在公开路径）
    if (!store.isLoggedIn()) {
      this.setData({ guest: true, loading: false })
      // 自动带去登录页只带一次，避免从登录页返回时反复压栈
      if (!this.loginJumped) {
        this.loginJumped = true
        wx.navigateTo({ url: '/pages/login/login' })
      }
      return
    }
    this.loginJumped = false
    if (this.data.guest) this.setData({ guest: false })
    if (!this.loaded) this.fetchBank()
    else this.refreshStats()
  },

  fetchBank() {
    this.setData({ loading: true })
    api.get('/api/banks/' + this.bankId).then((bank) => {
      this.loaded = true
      this.bankRaw = bank
      const rgb = rgbStr(bank.color)
      const typeName = bank.typeName || bank.type_name || bank.type || ''
      this.setData({
        loading: false,
        guest: false,
        bank: {
          id: bank.id,
          name: bank.name || '',
          description: bank.description || '',
          total: Number(bank.total || 0),
          typeName: typeName,
          difficulty: bank.difficulty || '',
          emoji: emojiOf(bank)
        },
        coverBg: rgb
          ? 'linear-gradient(160deg, rgba(' + rgb + ',0.4) 0%, rgba(11,17,32,0.2) 55%, #0B1120 100%)'
          : 'linear-gradient(160deg, #1C2942 0%, #0B1120 100%)',
        isAssessment: (bank.kind || 'quiz') === 'assessment',
        reportWord: bank.id === 'mbti' ? '人格' : '智商',
        assessCount: (bank.questions || []).length,
        // MBTI 详情页展示 16 型图鉴说明
        mbtiGroups: bank.id === 'mbti' ? MBTI_GROUPS : [],
        // IQ 详情页展示结果说明
        iqTiers: bank.id === 'iq' ? IQ_TIERS : [],
        iqCats: bank.id === 'iq' ? IQ_CATS : [],
        questions: this.buildQuestionVMs(bank.questions || [], 0)
      })
      try { wx.setNavigationBarTitle({ title: bank.name || '题库详情' }) } catch (e) { /* 忽略 */ }
      this.refreshStats()
    }).catch((e) => {
      this.setData({ loading: false })
      toast.error((e && e.message) || '题库加载失败')
      // 对齐 Web：题库不存在时回题库中心（页面已被销毁则跳过）
      setTimeout(() => {
        const pages = getCurrentPages()
        const cur = pages[pages.length - 1]
        if (!cur || cur.route !== 'pages/bank/detail') return
        if (pages.length > 1) wx.navigateBack()
        else wx.switchTab({ url: '/pages/index/index' })
      }, 800)
    })
  },

  // 进度/错题数：先取本地缓存立即渲染，再拉服务端刷新（并回写缓存）
  refreshStats() {
    if (!this.bankRaw) return
    const applyProgress = (map) => {
      if (!this.bankRaw) return
      const total = Number(this.bankRaw.total || 0)
      const progress = Number((map || {})[this.bankId] || 0)
      this.setData({
        progress: progress,
        pct: total ? Math.min(100, Math.round((progress / total) * 100)) : 0,
        questions: this.buildQuestionVMs(this.bankRaw.questions || [], progress)
      })
    }
    applyProgress(store.getCache('bankProgress') || {})
    api.get('/api/progress').then((map) => {
      store.setCache('bankProgress', map || {})
      applyProgress(map)
    }).catch(() => { /* 静默 */ })

    const applyWrong = (list) => {
      const n = (list || []).filter((w) => w.bankId === this.bankId).length
      this.setData({ wrongCount: n })
    }
    applyWrong(store.getCache('wrongBook') || [])
    api.get('/api/wrong-book?bankId=' + this.bankId).then(applyWrong).catch(() => { /* 静默 */ })
  },

  buildQuestionVMs(questions, progress) {
    return (questions || []).map((q, i) => ({
      idx: i,
      no: i + 1,
      q: q.q || '',
      done: i < progress
    }))
  },

  // 统一入口：对齐 Web startQuiz(mode, questions, startIndex, name, kind)
  startQuiz(mode, questions, startIndex, name, kind) {
    if (!questions || !questions.length) return
    quizState.init({
      bankId: this.bankId,
      bankName: name || (this.bankRaw && this.bankRaw.name) || '',
      kind: kind || 'quiz',
      mode: mode,
      questions: questions,
      startTime: Date.now()
    })
    if (startIndex > 0) quizState.setCurrentIdx(startIndex)
    wx.navigateTo({ url: '/pages/quiz/quiz' })
  },

  // 顺序练习：从上次进度继续（Web: Math.min(progress, len-1)）
  startPractice() {
    const qs = (this.bankRaw && this.bankRaw.questions) || []
    if (!qs.length) {
      toast.info('该题库暂无题目')
      return
    }
    const start = Math.max(0, Math.min(this.data.progress, qs.length - 1))
    this.startQuiz('practice', qs, start, this.bankRaw.name)
  },

  // 测评：kind='assessment'、mode='exam'
  startAssessment() {
    const qs = (this.bankRaw && this.bankRaw.questions) || []
    if (!qs.length) {
      toast.info('该题库暂无题目')
      return
    }
    this.startQuiz('exam', qs, 0, this.bankRaw.name || '', 'assessment')
  },

  // 随机 10 题：GET /api/banks/{id}/random?n=10，mode='exam'
  startRandom() {
    if (this.data.loadingRandom) return
    this.setData({ loadingRandom: true })
    api.get('/api/banks/' + this.bankId + '/random?n=10').then((res) => {
      this.setData({ loadingRandom: false })
      if (!res.questions || !res.questions.length) {
        toast.info('该题库暂无题目')
        return
      }
      this.startQuiz('exam', res.questions, 0, (this.bankRaw.name || '') + ' · 随机' + res.questions.length + '题')
    }).catch(() => {
      this.setData({ loadingRandom: false })
      toast.error('抽题失败')
    })
  },

  // 错题重练：GET /api/wrong-book?bankId=，映射字段后 mode='exam'
  startWrong() {
    if (this.data.loadingWrong) return
    this.setData({ loadingWrong: true })
    api.get('/api/wrong-book?bankId=' + this.bankId).then((wrongs) => {
      this.setData({ loadingWrong: false, wrongCount: (wrongs || []).length })
      if (!wrongs || !wrongs.length) {
        toast.info('该题库暂无错题')
        return
      }
      const questions = wrongs.map((w) => ({
        id: w.questionId,
        type: w.type,
        q: w.question,
        opts: w.opts,
        ans: w.ans,
        exp: w.exp
      }))
      this.startQuiz('exam', questions, 0, (this.bankRaw.name || '') + ' · 错题重练')
    }).catch(() => {
      this.setData({ loadingWrong: false })
      toast.error('获取错题失败')
    })
  },

  // 题目目录单题直达：测评题库点击任意题重新开始测评，普通题库从该题顺序练习
  onQuestionTap(e) {
    const idx = Number(e.currentTarget.dataset.idx || 0)
    if (this.data.isAssessment) {
      this.startAssessment()
      return
    }
    const qs = (this.bankRaw && this.bankRaw.questions) || []
    this.startQuiz('practice', qs, idx, this.bankRaw.name)
  },

  goLogin() {
    this.loginJumped = true
    wx.navigateTo({ url: '/pages/login/login' })
  },

  onRetry() {
    if (store.isLoggedIn()) this.fetchBank()
  }
})
