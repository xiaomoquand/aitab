/* AI 回答的 Markdown → 日常阅读排版。
   把模型输出的 Markdown / LaTeX 转成普通人直接可读的格式：
   - 标题、列表（含嵌套、任务清单）、表格、引用、分割线、链接、加粗/斜体/删除线、行内代码、代码块；
   - 数学式转日常书写：除号一律写成 ÷（不用斜杠 /），乘号 ×，分数 a÷b，幂用上标 x²，
     根号 √、π、≤、≥、≠、∠、△ 等符号，不把 LaTeX 源码（\frac、$...$ 等）露给用户。
   所有 HTML 都先转义再拼标签，不执行模型输出里的原始 HTML，避免注入。 */

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/* ==================== 数学 / 符号 ==================== */

const SUP_MAP = {
  0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ',
  m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ', t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ',
}
const SUB_MAP = {
  0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ',
  s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
}

function toScript(text, map, mark) {
  const t = String(text || '')
  if (!t) return ''
  let out = ''
  for (const ch of t) {
    const m = map[ch]
    if (!m) return mark + (t.length > 1 ? `(${t})` : t)
    out += m
  }
  return out
}

const LATEX_SYMBOLS = {
  div: '÷', times: '×', cdot: '·', ast: '∗', pm: '±', mp: '∓',
  le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥',
  ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', propto: '∝',
  lt: '<', gt: '>', infty: '∞', partial: '∂', nabla: '∇',
  pi: 'π', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ',
  mu: 'μ', nu: 'ν', xi: 'ξ', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ',
  varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  angle: '∠', triangle: '△', perp: '⊥', parallel: '∥', because: '∵', therefore: '∴',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
  cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃',
  rightarrow: '→', to: '→', leftarrow: '←', gets: '←', Rightarrow: '⇒', Leftarrow: '⇐',
  Leftrightarrow: '⇔', leftrightarrow: '↔', mapsto: '↦',
  cdots: '…', ldots: '…', dots: '…', prime: '′', degree: '°',
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
}
const LATEX_FUNCS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'det', 'gcd', 'lcm', 'mod',
])
const LATEX_WRAPPERS = new Set([
  'text', 'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathtt', 'operatorname', 'textbf', 'textit',
  'boxed', 'overline', 'underline', 'widehat', 'widetilde', 'vec', 'bar', 'hat', 'dot', 'ddot', 'tilde',
])
const LATEX_IGNORED = new Set([
  'left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'displaystyle', 'textstyle', 'scriptstyle',
  'limits', 'nolimits', 'middle',
])

/** 把一段 LaTeX 数学式转成日常书写文本（递归处理 \frac、\sqrt、上下标等） */
export function latexToText(input, { stray = false } = {}) {
  const s = String(input || '')
  let i = 0
  let out = ''

  const skipSpaces = () => { while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++ }

  const readGroup = () => {
    skipSpaces()
    if (i >= s.length) return ''
    if (s[i] === '{') {
      let depth = 1
      let j = i + 1
      let buf = ''
      while (j < s.length && depth > 0) {
        const ch = s[j]
        if (ch === '\\' && j + 1 < s.length) { buf += ch + s[j + 1]; j += 2; continue }
        if (ch === '{') depth++
        else if (ch === '}') { depth--; if (depth === 0) { j++; break } }
        buf += ch
        j++
      }
      i = j
      return buf
    }
    if (s[i] === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i))
      if (m) { i += m[0].length; return m[0] }
      return ''
    }
    // 单个字符或连续数字/字母（x^10 这类）
    let buf = ''
    while (i < s.length && /[0-9a-zA-Z]/.test(s[i])) { buf += s[i]; i++ }
    if (buf) return buf
    const ch = s[i]
    i++
    return ch
  }

  const wrapCompound = (t) => {
    const v = String(t || '')
    if (!v) return ''
    if (/^\(.*\)$/.test(v)) return v
    return /[+\-×÷±∓=]/.test(v) ? `(${v})` : v
  }

  while (i < s.length) {
    const ch = s[i]
    if (ch === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i))
      if (!m) { i++; continue }
      const cmd = m[1]
      i += m[0].length
      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac' || cmd === 'cfrac') {
        const a = latexToText(readGroup(), { stray })
        const b = latexToText(readGroup(), { stray })
        let f = `${wrapCompound(a)}÷${wrapCompound(b)}`
        // 与乘除同级运算相邻（或后面紧跟字母/括号）时加括号，避免 3÷4÷1÷2 这类歧义
        let j = i
        while (j < s.length && (s[j] === ' ' || s[j] === '\t')) j++
        const nextRest = s.slice(j)
        const tail = out.trimEnd().slice(-1)
        const mulDivPending = tail === '÷' || tail === '×' || tail === '·'
        const nextBinds = /^(?:\\(?:div|times|cdot)\b|\/|[0-9a-zA-Z(（])/.test(nextRest)
        if (mulDivPending || nextBinds) f = `(${f})`
        out += f
      } else if (cmd === 'sqrt') {
        skipSpaces()
        let idx = ''
        if (s[i] === '[') {
          const end = s.indexOf(']', i)
          if (end > i) { idx = s.slice(i + 1, end).trim(); i = end + 1 }
        }
        const a = latexToText(readGroup(), { stray })
        if (idx === '3') out += `∛${wrapCompound(a)}`
        else if (!idx || idx === '2') out += `√${wrapCompound(a)}`
        else out += `√[${idx}]${wrapCompound(a)}`
      } else if (LATEX_WRAPPERS.has(cmd)) {
        let inner = latexToText(readGroup(), { stray })
        if (cmd === 'vec') inner += '→'
        out += inner
      } else if (LATEX_IGNORED.has(cmd)) {
        // 忽略修饰命令；\left. / \right. 的点也忽略
        skipSpaces()
        if (s[i] === '.') i++
      } else if (cmd === 'begin' || cmd === 'end') {
        readGroup()
      } else if (cmd === '\\') {
        out += '；'
      } else if (cmd === ' ' || cmd === ',' || cmd === ';' || cmd === ':' || cmd === '!' || cmd === '>' || cmd === 'quad' || cmd === 'qquad' || cmd === 'enspace' || cmd === 'thinspace') {
        out += ' '
      } else if (cmd === '{' || cmd === '}' || cmd === '%' || cmd === '&' || cmd === '_' || cmd === '$' || cmd === '#') {
        out += cmd
      } else if (cmd === 'circ') {
        out += '°'
      } else if (LATEX_SYMBOLS[cmd]) {
        out += LATEX_SYMBOLS[cmd]
      } else if (LATEX_FUNCS.has(cmd)) {
        out += cmd
      } else {
        out += cmd // 未知命令：去掉反斜杠，至少不露出源码
      }
    } else if (ch === '^' || ch === '_') {
      const next = s[i + 1]
      // 非数学语境下（stray）下划线只处理 _{...}，避免把 snake_case 这类文本改坏；^ 仍可转上标
      if (stray && next !== '{' && ch === '_') { out += ch; i++; continue }
      i++
      skipSpaces()
      const raw = readGroup()
      const inner = latexToText(raw, { stray })
      if (ch === '^') {
        if (inner === '°' || raw.trim() === '\\circ') out += '°'
        else out += toScript(inner, SUP_MAP, '^')
      } else {
        out += toScript(inner, SUB_MAP, '_')
      }
    } else if (ch === '{' || ch === '}') {
      if (!stray) i++
      else { out += ch; i++ }
    } else if (ch === '~') {
      out += ' '
      i++
    } else {
      out += ch
      i++
    }
  }
  return out
    .replace(/([∠△⊥∥∵∴])\s+/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

const STRAY_LATEX_RE = /\\(?:d?frac|tfrac|cfrac|sqrt|div|times|cdot|pm|mp|le|leq|ge|geq|ne|neq|approx|equiv|sim|infty|pi|alpha|beta|gamma|delta|theta|lambda|mu|sigma|phi|omega|angle|triangle|perp|parallel|circ|degree|overline|vec|text|mathrm|mathbf|left|right|begin|end|because|therefore|in|notin|subset|subseteq|cup|cap|emptyset|forall|exists|rightarrow|leftarrow|Rightarrow|Leftrightarrow|cdots|ldots|dots|prime|boxed|sin|cos|tan|log|ln|lg|lim|max|min|arcsin|arccos|arctan)\b/

/** 识别并转换 $...$ / $$...$$ / \(...\) / \[...\] 以及没有定界符的裸露 LaTeX 命令 */
function convertMathDelimiters(s) {
  let out = s
  out = out.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => latexToText(expr))
  out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) => latexToText(expr))
  out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_, expr) => latexToText(expr))
  // 行内 $...$：$ 后不能是空白，结尾 $ 前不能是空白、后面不能紧跟数字（避免 $5 这类金额被当成公式）
  out = out.replace(/(^|[^\\$\w])\$(?!\s)((?:\\\$|[^$\n])+?)(?<!\s)\$(?!\d)/g, (m, pre, expr) => pre + latexToText(expr))
  if (STRAY_LATEX_RE.test(out)) out = latexToText(out, { stray: true })
  return out
}

/* ==================== 日常书写符号：除号 ÷、乘号 × ==================== */

/** 把算式中作除法的斜杠改写成手写除号 ÷（不动日期、单位、链接、代码、A/B 这类写法） */
function convertOperators(s) {
  const keep = []
  const stash = (m) => { keep.push(m); return `\u0000K${keep.length - 1}\u0000` }
  let out = String(s || '')
  // 日期 2027/01/02、01/02/2027
  out = out.replace(/\b(?:19|20)\d{2}\/\d{1,2}\/\d{1,2}\b/g, stash)
  out = out.replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, stash)
  // 速度 / 密度等单位 km/h、m/s、mg/L、r/min
  out = out.replace(/\b(?:km|m|cm|mm|dm|kg|g|mg|mL|L|ms|s|min|h|r|GB|MB|KB|TB|fps|Hz|kHz|MHz|GHz|W|kW|V|mV|mA|A|Wh|kWh|mol|Pa|kPa|N|J|kJ|kcal|dpi|ppi|px)\s*\/\s*(?:h|s|min|L|mL|kg|g|m|cm|mm|km|mol|d|rpm)\b/gi, stash)

  // 数字/数字、单字母变量/数字 等 → ÷
  out = out.replace(
    /(^|[^A-Za-z0-9_./\\:÷×+／⁄])(\d+(?:\.\d+)?|[a-z])\s*[\/／⁄]\s*(\d+(?:\.\d+)?|[a-z])(?=$|[^A-Za-z0-9_./\\:])/g,
    (m, pre, a, b) => `${pre}${a}÷${b}`,
  )
  // (a+b)/c
  out = out.replace(/([)）])\s*[\/／⁄]\s*(\d+(?:\.\d+)?|[a-z])(?=$|[^A-Za-z0-9_./\\:])/g, '$1÷$2')
  // a/(b+c)
  out = out.replace(/(^|[^A-Za-z0-9_./\\:÷×+／⁄])(\d+(?:\.\d+)?|[a-z])\s*[\/／⁄]\s*([(（])/g, '$1$2÷$3')
  // 2*3 → 2×3
  out = out.replace(/(\d)\s*\*\s*(\d)/g, '$1×$2')

  out = out.replace(/\u0000K(\d+)\u0000/g, (_, n) => keep[Number(n)] || '')
  return out
}

/* ==================== 行内格式 ==================== */

const idxToKey = (n) => {
  let s = ''
  n += 1
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(97 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}
const keyToIdx = (k) => {
  let n = 0
  for (const ch of k) n = n * 26 + (ch.charCodeAt(0) - 96)
  return n - 1
}

function linkHtml(url, labelHtml) {
  const raw = String(url || '').trim()
  const safe = /^(https?:\/\/|mailto:|tel:|#)/i.test(raw)
  if (!safe) return labelHtml
  return `<a class="md-link" href="${escapeHtml(raw)}" target="_blank" rel="noopener noreferrer">${labelHtml}</a>`
}

export function inlineFormat(text) {
  let s = String(text || '').replace(/\u0000/g, '')
  const slots = []
  const put = (html) => {
    slots.push(html)
    return `\u0000${idxToKey(slots.length - 1)}\u0000`
  }

  // 行内代码先抽走，内部原样保留（不做数学 / 斜杠 / 强调转换）
  s = s.replace(/`+([^`\n]+?)`+/g, (_, code) => put('<code>' + escapeHtml(code.trim()) + '</code>'))

  // 图片与链接（链接地址先抽走，避免其中斜杠被改写；地址允许一层成对括号）
  s = s.replace(/!\[([^\]]*)\]\(\s*((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\s*\)/g, (_, alt, url) => put(linkHtml(url, escapeHtml(alt || '图片'))))
  s = s.replace(/\[([^\]\n]+)\]\(\s*((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\s*\)/g, (_, label, url) => put(linkHtml(url, inlineFormat(label))))

  // 裸链接
  s = s.replace(/\bhttps?:\/\/[^\s<>()（）]+/g, (m) => {
    const tm = m.match(/[.,;:!?。，；、]+$/)
    const trail = tm ? tm[0] : ''
    const url = trail ? m.slice(0, -trail.length) : m
    return put(linkHtml(url, escapeHtml(url))) + trail
  })

  // 数学式 / LaTeX → 日常书写；除法斜杠 → ÷
  s = convertMathDelimiters(s)
  s = convertOperators(s)

  // 转义剩余纯文本
  s = escapeHtml(s)

  // 强调：***粗斜***、**粗体**、__粗体__、*斜体*、_斜体_、~~删除线~~
  // 加边界限制，避免把 2*3*4、snake_case 误判成格式
  s = s.replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>')
  s = s.replace(/(^|[^0-9A-Za-z*])\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*(?![0-9A-Za-z*])/g, '$1<strong>$2</strong>')
  s = s.replace(/(^|[^0-9A-Za-z_])__(?!\s)([^_\n]+?)(?<!\s)__(?![0-9A-Za-z_])/g, '$1<strong>$2</strong>')
  s = s.replace(/(^|[^0-9A-Za-z*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![0-9A-Za-z*])/g, '$1<em>$2</em>')
  s = s.replace(/(^|[^0-9A-Za-z_])_(?!\s)([^_\n]+?)(?<!\s)_(?![0-9A-Za-z_])/g, '$1<em>$2</em>')
  s = s.replace(/~~(?!\s)([^~\n]+?)(?<!\s)~~/g, '<del>$1</del>')

  s = s.replace(/\u0000([a-z]+)\u0000/g, (_, k) => slots[keyToIdx(k)] ?? '')
  return s
}

/** 多行文本按行做行内格式化，行间用 <br> 连接 */
function inlineLines(text) {
  return String(text || '').split('\n').map((l) => inlineFormat(l)).join('<br>')
}

/* ==================== 块级结构 ==================== */

function indentWidth(line) {
  const m = line.match(/^[ \t]*/)
  return m[0].replace(/\t/g, '  ').length
}

function listMatch(line) {
  const ul = line.match(/^(\s*)[-*+•]\s+(.*)$/)
  if (ul) return { ordered: false, start: 1, text: ul[2] }
  const ol = line.match(/^(\s*)(\d{1,3})[.、)）]\s+(.*)$/)
  if (ol) return { ordered: true, start: Number(ol[2]), text: ol[3] }
  return null
}

function buildList(items) {
  let html = ''
  const stack = [] // { ordered, indent, liOpen }
  const closeTop = () => {
    const t = stack.pop()
    if (t.liOpen) html += '</li>'
    html += t.ordered ? '</ol>' : '</ul>'
  }
  for (const it of items) {
    while (stack.length && it.indent < stack[stack.length - 1].indent) closeTop()
    if (stack.length && it.indent === stack[stack.length - 1].indent && it.ordered !== stack[stack.length - 1].ordered) closeTop()
    if (!stack.length || it.indent > stack[stack.length - 1].indent) {
      const startAttr = it.ordered && it.start !== 1 ? ` start="${it.start}"` : ''
      html += it.ordered ? `<ol${startAttr}>` : '<ul>'
      stack.push({ ordered: it.ordered, indent: it.indent, liOpen: false })
    }
    const top = stack[stack.length - 1]
    if (top.liOpen) { html += '</li>'; top.liOpen = false }
    // 任务清单 - [ ] / - [x]
    const tm = it.text.match(/^\[([ xX])\]\s+(.*)$/)
    if (tm) {
      const done = tm[1].toLowerCase() === 'x'
      html += '<li>' + (done ? '<i class="bi bi-check-square md-task on"></i>' : '<i class="bi bi-square md-task"></i>') + inlineLines(tm[2])
    } else {
      html += '<li>' + inlineLines(it.text)
    }
    top.liOpen = true
  }
  while (stack.length) closeTop()
  return html
}

function splitTableRow(line) {
  let s = String(line || '').trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|')) s = s.slice(0, -1)
  const cells = []
  let cur = ''
  for (let k = 0; k < s.length; k++) {
    const ch = s[k]
    if (ch === '\\' && s[k + 1] === '|') { cur += '|'; k++; continue }
    if (ch === '|') { cells.push(cur.trim()); cur = ''; continue }
    cur += ch
  }
  cells.push(cur.trim())
  return cells
}

function isTableSeparator(line) {
  const t = String(line || '').trim()
  if (!t.includes('-') || !t.includes('|')) return false
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(t)
}

function parseAligns(line) {
  return splitTableRow(line).map((c) => {
    const t = c.trim()
    const l = t.startsWith(':')
    const r = t.endsWith(':')
    if (l && r) return 'center'
    if (r) return 'right'
    if (l) return 'left'
    return ''
  })
}

const alignAttr = (a) => (a ? ` style="text-align:${a}"` : '')

function isBlockStart(line) {
  const t = line.trim()
  if (!t) return true
  if (/^```/.test(t) || /^\$\$/.test(t) || t === '\\[') return true
  if (/^#{1,6}\s/.test(t)) return true
  if (/^>\s?/.test(t)) return true
  if (/^(?:[-*_]\s*){3,}$/.test(t)) return true
  return false
}

export function formatMarkdown(raw) {
  const text = String(raw || '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '')
  const lines = text.split('\n')
  const out = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    // 围栏代码块
    if (/^\s*```/.test(line)) {
      const lang = trimmed.replace(/^```/, '').trim()
      const buf = []
      i++
      while (i < lines.length && !/^\s*```/.test(lines[i])) { buf.push(lines[i]); i++ }
      if (i < lines.length) i++
      out.push(
        `<pre class="md-pre">${lang ? `<span class="md-lang">${escapeHtml(lang)}</span>` : ''}<code>${escapeHtml(buf.join('\n'))}</code></pre>`,
      )
      continue
    }

    if (!trimmed) { i++; continue }

    // 块级数学公式 $$ ... $$ 或 \[ ... \]
    if (/^\$\$/.test(trimmed) || trimmed === '\\[') {
      const isDollar = /^\$\$/.test(trimmed)
      let body = ''
      if (isDollar && trimmed.length > 4 && /\$\$$/.test(trimmed)) {
        body = trimmed.slice(2, -2).trim()
        i++
      } else {
        i++
        const buf = []
        while (i < lines.length) {
          const cur = lines[i].trim()
          if (isDollar ? cur.endsWith('$$') : cur.endsWith('\\]')) {
            buf.push(cur.replace(/(\$\$|\\\])$/, '').trim())
            i++
            break
          }
          buf.push(lines[i])
          i++
        }
        body = buf.join(' ').trim()
      }
      out.push(`<p class="md-math">${escapeHtml(convertOperators(latexToText(body)))}</p>`)
      continue
    }

    // 分割线
    if (/^(?:[-*_]\s*){3,}$/.test(trimmed)) {
      out.push('<hr class="md-hr" />')
      i++
      continue
    }

    // 标题
    const hm = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/)
    if (hm) {
      const level = Math.min(hm[1].length, 4)
      out.push(`<p class="md-h md-h${level}">${inlineFormat(hm[2])}</p>`)
      i++
      continue
    }

    // 引用块
    if (/^\s{0,3}>\s?/.test(line)) {
      const buf = []
      while (i < lines.length && /^\s{0,3}>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s{0,3}>\s?/, ''))
        i++
      }
      out.push(`<blockquote class="md-quote">${formatMarkdown(buf.join('\n'))}</blockquote>`)
      continue
    }

    // 表格
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line)
      const aligns = parseAligns(lines[i + 1])
      i += 2
      const rows = []
      while (i < lines.length && lines[i].trim() && lines[i].includes('|') && !/^\s*```/.test(lines[i])) {
        rows.push(splitTableRow(lines[i]))
        i++
      }
      const cols = Math.max(header.length, ...rows.map((r) => r.length), 1)
      const th = Array.from({ length: cols }, (_, idx) => `<th${alignAttr(aligns[idx])}>${inlineFormat(header[idx] || '')}</th>`).join('')
      const tb = rows
        .map((r) => `<tr>${Array.from({ length: cols }, (_, idx) => `<td${alignAttr(aligns[idx])}>${inlineFormat(r[idx] || '')}</td>`).join('')}</tr>`)
        .join('')
      out.push(`<div class="md-table-wrap"><table class="md-table"><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table></div>`)
      continue
    }

    // 列表（含嵌套与续行）
    if (listMatch(line)) {
      const items = []
      while (i < lines.length && listMatch(lines[i])) {
        const m = listMatch(lines[i])
        const item = { indent: indentWidth(lines[i]), ordered: m.ordered, start: m.start, text: m.text }
        i++
        while (i < lines.length && lines[i].trim() && !listMatch(lines[i]) && /^\s{2,}/.test(lines[i]) && !isBlockStart(lines[i])) {
          item.text += '\n' + lines[i].trim()
          i++
        }
        items.push(item)
      }
      out.push(buildList(items))
      continue
    }

    // 普通段落：合并连续行，行间 <br>
    const para = []
    while (i < lines.length) {
      const cur = lines[i]
      if (!cur.trim() || isBlockStart(cur) || listMatch(cur)) break
      if (cur.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) break
      para.push(cur.trim())
      i++
    }
    out.push('<p>' + para.map((l) => inlineFormat(l)).join('<br>') + '</p>')
  }
  return out.join('')
}

/** 把回答转成适合朗读 / 粘贴的纯文本（去 Markdown 记号，保留换行） */
export function toPlainText(raw) {
  return formatMarkdown(raw)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' ')
    .replace(/<\/(p|li|tr|div|h[1-6]|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
