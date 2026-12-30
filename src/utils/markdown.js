export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function inlineFormat(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
}

export function formatMarkdown(raw) {
  const text = String(raw || '')
  const lines = text.split(/\r?\n/)
  const out = []
  let inCode = false
  let codeBuf = []
  let listType = null

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`)
      listType = null
    }
  }

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (inCode) {
        out.push('<pre><code>' + escapeHtml(codeBuf.join('\n')) + '</code></pre>')
        codeBuf = []
        inCode = false
      } else {
        closeList()
        inCode = true
      }
      continue
    }
    if (inCode) {
      codeBuf.push(line)
      continue
    }
    const ul = line.match(/^\s*[-*•]\s+(.*)$/)
    const ol = line.match(/^\s*(\d+)[.、)]\s+(.*)$/)
    if (ul) {
      if (listType !== 'ul') { closeList(); listType = 'ul'; out.push('<ul>') }
      out.push('<li>' + inlineFormat(ul[1]) + '</li>')
    } else if (ol) {
      if (listType !== 'ol') { closeList(); listType = 'ol'; out.push('<ol>') }
      out.push('<li>' + inlineFormat(ol[2]) + '</li>')
    } else if (/^#{1,4}\s+/.test(line)) {
      closeList()
      const h = line.replace(/^#{1,4}\s+/, '')
      out.push('<p class="md-h">' + inlineFormat(h) + '</p>')
    } else if (!line.trim()) {
      closeList()
    } else {
      closeList()
      out.push('<p>' + inlineFormat(line) + '</p>')
    }
  }
  if (inCode) out.push('<pre><code>' + escapeHtml(codeBuf.join('\n')) + '</code></pre>')
  closeList()
  return out.join('')
}
