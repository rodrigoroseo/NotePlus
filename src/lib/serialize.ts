import type { JSONContent } from '@tiptap/core'
import { treeLinesToAscii } from './tree'

function inline(node: JSONContent | undefined): string {
  if (!node) return ''
  if (node.type === 'text') {
    let t = node.text ?? ''
    const marks = node.marks ?? []
    const link = marks.find((m) => m.type === 'link')?.attrs?.href
    if (marks.some((m) => m.type === 'code')) return `\`${t}\``
    if (marks.some((m) => m.type === 'bold')) t = `**${t}**`
    if (marks.some((m) => m.type === 'italic')) t = `*${t}*`
    if (marks.some((m) => m.type === 'strike')) t = `~~${t}~~`
    return link ? `[${t}](${link})` : t
  }
  if (node.type === 'hardBreak') return '  \n'
  return (node.content ?? []).map(inline).join('')
}

function blockText(node: JSONContent): string {
  return (node.content ?? []).map((c) => inline(c)).join('')
}

/** Recalcula o value de barras vinculadas às checklists irmãs abaixo (para o .md sair certo). */
function fixLinkedProgress(node: JSONContent): void {
  const kids = node.content
  if (!kids) return
  kids.forEach((child, i) => {
    if (child.type === 'progress') {
      let total = 0
      let checked = 0
      for (let j = i + 1; j < kids.length; j++) {
        if (kids[j].type !== 'taskList') break
        for (const item of kids[j].content ?? []) {
          total++
          if (item.attrs?.checked) checked++
        }
      }
      if (total > 0) child.attrs = { ...child.attrs, value: Math.round((checked / total) * 100) }
    }
    fixLinkedProgress(child)
  })
}

const CALLOUT_LABEL: Record<string, string> = { idea: 'Ideia', warn: 'Aviso', bug: 'Bug' }

function walk(node: JSONContent, depth = 0): string {
  const kids = node.content ?? []
  switch (node.type) {
    case 'doc':
      return kids.map((c) => walk(c)).join('\n\n')
    case 'heading': {
      const level = Math.min(2, Number(node.attrs?.level ?? 1))
      return `${'#'.repeat(level)} ${blockText(node)}`
    }
    case 'paragraph':
      return blockText(node)
    case 'blockquote':
      return kids.map((c) => walk(c)).join('\n\n').split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n')
    case 'callout': {
      const label = String(node.attrs?.title ?? '').trim() || CALLOUT_LABEL[String(node.attrs?.kind ?? 'idea')] || 'Nota'
      const body = kids.map((c) => walk(c, depth)).join('\n\n')
      return `> **${label}:** ${body}`.split('\n').map((l) => (l ? l.replace(/^/, '> ').replace('> > ', '> ') : '>')).join('\n')
    }
    case 'codeBlock': {
      const lang = node.attrs?.language ? String(node.attrs.language) : ''
      return `\`\`\`${lang}\n${blockText(node)}\n\`\`\``
    }
    case 'horizontalRule':
      return '---'
    case 'progress':
      return `- [progresso ${node.attrs?.value ?? 0}%] ${node.attrs?.label ?? 'Progresso'}`
    case 'imageBlock': {
      const src = String(node.attrs?.src ?? '')
      const alt = String(node.attrs?.label ?? '').trim() || 'imagem'
      // Imagens embutidas (data:) são exportadas de verdade no .md —
      // o arquivo aberto em qualquer editor mostra a foto sem arquivos extras.
      return src ? `![${alt.replace(/[\]]/g, '')}](${src})` : `![${alt}]()`
    }
    case 'countdown': {
      const label = String(node.attrs?.label ?? '').trim() || 'Prazo'
      const date = String(node.attrs?.date ?? '')
      const rel = countdownTextFor(date)
      return `- ⏳ ${label}: ${fmtIsoDatePt(date)} (${rel})`
    }
    case 'focusTimer': {
      const label = String(node.attrs?.label ?? '').trim() || 'Foco'
      const mode = String(node.attrs?.mode ?? 'timer')
      const mins = Math.max(1, Number(node.attrs?.minutes ?? 25) || 25)
      return mode === 'timer' ? `- ⏱ ${label}: timer ${mins}:00` : `- ⏱ ${label}: cronômetro (progressivo)`
    }
    case 'folderTree': {
      const ascii = treeLinesToAscii(String(node.attrs?.text ?? ''))
      return ascii ? `\`\`\`text\n${ascii}\n\`\`\`` : ''
    }
    case 'columns':
      return kids.map((c) => walk(c, depth)).join('\n\n—\n\n')
    case 'column':
      return kids.map((c) => walk(c, depth)).join('\n\n')
    case 'bulletList':
      return kids.map((c) => walk(c, depth)).join('\n')
    case 'orderedList':
      return kids.map((c, i) => walk(c, depth).replace(/^/, `${i + 1}. `)).join('\n')
    case 'listItem': {
      const text = kids.map((c) => walk(c, depth + 1)).join('\n')
      return text.split('\n').map((l, i) => (i === 0 ? `- ${l}` : `  ${l}`)).join('\n')
    }
    case 'taskList':
      return kids.map((c) => walk(c, depth)).join('\n')
    case 'taskItem': {
      const checked = node.attrs?.checked ? 'x' : ' '
      const text = kids.map((c) => walk(c, depth + 1)).join('\n')
      return text.split('\n').map((l, i) => (i === 0 ? `- [${checked}] ${l}` : `  ${l}`)).join('\n')
    }
    case 'table': {
      const rows = kids.map((row) =>
        (row.content ?? []).map((cell) => (cell.content ?? []).map((c) => walk(c).replace(/\n+/g, ' ')).join(' ')),
      )
      if (!rows.length) return ''
      const head = `| ${rows[0].join(' | ')} |`
      const sep = `| ${rows[0].map(() => '---').join(' | ')} |`
      return [head, sep, ...rows.slice(1).map((r) => `| ${r.join(' | ')} |`)].join('\n')
    }
    default:
      return kids.map((c) => walk(c, depth)).join('\n')
  }
}

export function toMarkdown(doc: JSONContent, title: string): string {
  const clone = JSON.parse(JSON.stringify(doc)) as JSONContent
  fixLinkedProgress(clone)
  const body = walk(clone).trim()
  return `# ${title || 'Sem título'}\n\n${body}\n`
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function inlineHtml(node: JSONContent | undefined): string {
  if (!node) return ''
  if (node.type === 'text') {
    let t = esc(node.text ?? '')
    const marks = node.marks ?? []
    if (marks.some((m) => m.type === 'code')) return `<code>${t}</code>`
    if (marks.some((m) => m.type === 'bold')) t = `<strong>${t}</strong>`
    if (marks.some((m) => m.type === 'italic')) t = `<em>${t}</em>`
    if (marks.some((m) => m.type === 'strike')) t = `<s>${t}</s>`
    const link = marks.find((m) => m.type === 'link')?.attrs?.href
    return link ? `<a href="${esc(String(link))}">${t}</a>` : t
  }
  if (node.type === 'hardBreak') return '<br>'
  return (node.content ?? []).map(inlineHtml).join('')
}

function blockHtml(node: JSONContent): string {
  return (node.content ?? []).map(inlineHtml).join('')
}

function walkHtml(node: JSONContent): string {
  const kids = node.content ?? []
  switch (node.type) {
    case 'doc':
      return kids.map((c) => walkHtml(c)).join('\n')
    case 'heading': {
      const level = Math.min(2, Math.max(1, Number(node.attrs?.level ?? 1)))
      return `<h${level}>${blockHtml(node)}</h${level}>`
    }
    case 'paragraph':
      return `<p>${blockHtml(node)}</p>`
    case 'blockquote':
      return `<blockquote>${kids.map((c) => walkHtml(c)).join('\n')}</blockquote>`
    case 'callout': {
      const label = String(node.attrs?.title ?? '').trim() || CALLOUT_LABEL[String(node.attrs?.kind ?? 'idea')] || 'Nota'
      return `<blockquote><strong>${esc(label)}:</strong> ${kids.map((c) => walkHtml(c)).join('\n')}</blockquote>`
    }
    case 'codeBlock':
      return `<pre><code>${esc(blockText(node))}</code></pre>`
    case 'horizontalRule':
      return '<hr>'
    case 'progress':
      return `<p>Progresso ${esc(String(node.attrs?.value ?? 0))}% — ${esc(String(node.attrs?.label ?? 'Progresso'))}</p>`
    case 'imageBlock': {
      const src = String(node.attrs?.src ?? '')
      if (!src) return ''
      const width = Math.min(100, Math.max(5, Number(node.attrs?.width ?? 85)))
      return `<p><img src="${esc(src)}" alt="Imagem da nota" style="width:${width}%;max-width:100%;height:auto;border-radius:8px"></p>`
    }
    case 'countdown': {
      const label = String(node.attrs?.label ?? '').trim() || 'Prazo'
      const date = String(node.attrs?.date ?? '')
      return `<p>⏳ <strong>${esc(label)}:</strong> ${esc(fmtIsoDatePt(date))} (${esc(countdownTextFor(date))})</p>`
    }
    case 'focusTimer': {
      const label = String(node.attrs?.label ?? '').trim() || 'Foco'
      const mode = String(node.attrs?.mode ?? 'timer')
      const mins = Math.max(1, Number(node.attrs?.minutes ?? 25) || 25)
      return `<p>⏱ <strong>${esc(label)}:</strong> ${mode === 'timer' ? `timer ${mins}:00` : 'cronômetro (progressivo)'}</p>`
    }
    case 'folderTree': {
      const ascii = treeLinesToAscii(String(node.attrs?.text ?? ''))
      return ascii ? `<pre>${esc(ascii)}</pre>` : ''
    }
    case 'columns':
    case 'column':
      return kids.map((c) => walkHtml(c)).join('\n')
    case 'bulletList':
      return `<ul>${kids.map((c) => walkHtml(c)).join('')}</ul>`
    case 'orderedList':
      return `<ol>${kids.map((c) => walkHtml(c)).join('')}</ol>`
    case 'listItem':
      return `<li>${kids.map((c) => walkHtml(c)).join('')}</li>`
    case 'taskList':
      return `<ul>${kids.map((c) => walkHtml(c)).join('')}</ul>`
    case 'taskItem': {
      const checked = node.attrs?.checked ? ' checked disabled' : ' disabled'
      return `<li><input type="checkbox"${checked}> ${kids.map((c) => walkHtml(c)).join('')}</li>`
    }
    case 'table': {
      const rows = kids.map((row) =>
        `<tr>${(row.content ?? []).map((cell) => `<td>${(cell.content ?? []).map((c) => walkHtml(c)).join(' ')}</td>`).join('')}</tr>`,
      )
      return `<table border="1" cellspacing="0" cellpadding="6">${rows.join('')}</table>`
    }
    default:
      return kids.map((c) => walkHtml(c)).join('\n')
  }
}

/** HTML autossuficiente: imagens data: embutidas, abre em qualquer navegador. */
export function toHTML(doc: JSONContent, title: string): string {
  const clone = JSON.parse(JSON.stringify(doc)) as JSONContent
  fixLinkedProgress(clone)
  const safeTitle = esc(title || 'Sem título')
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
body{font-family:"Segoe UI",system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px 48px;line-height:1.55;color:#18181b;background:#fdfdfc}
h1{font-size:24px} h2{font-size:19px} blockquote{border-left:3px solid #d4d4d8;margin-left:0;padding-left:12px;color:#3f3f46}
pre{background:#f4f4f5;padding:10px 12px;border-radius:8px;overflow-x:auto} code{font-family:Consolas,monospace;font-size:.92em}
table{border-collapse:collapse} td{border:1px solid #d4d4d8;padding:4px 8px} a{color:#2563eb} hr{border:none;border-top:1px solid #d4d4d8}
</style>
</head>
<body>
<h1>${safeTitle}</h1>
${walkHtml(clone)}
</body>
</html>
`
}

const remoteImageCache = new Map<string, Promise<string>>()

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = reject
    r.readAsDataURL(blob)
  })
}

function fetchImageAsDataUrl(src: string): Promise<string> {
  const cached = remoteImageCache.get(src)
  if (cached) return cached
  const p = (async () => {
    const ctrl = new AbortController()
    const timer = window.setTimeout(() => ctrl.abort(), 8000)
    try {
      const res = await fetch(src, { signal: ctrl.signal })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blob = await res.blob()
      if (!blob.size || (blob.type && !blob.type.startsWith('image/'))) throw new Error('Não é imagem')
      return await blobToDataUrl(blob)
    } finally {
      window.clearTimeout(timer)
    }
  })()
  remoteImageCache.set(src, p)
  p.catch(() => remoteImageCache.delete(src))
  return p
}

/**
 * Devolve uma cópia do documento em que toda imagem REMOTA (http/https —
 * colada ou arrastada da web) foi convertida para data: embutida, quando o
 * servidor permite a leitura. Se a conversão falhar (CORS/offline), a URL
 * original é mantida: melhor referenciada do que descartada. Imagens já
 * embutidas (data:) não são tocadas. Usado por TODO salvamento manual
 * (exportar .md/.html/.json e arquivo vinculado) para o arquivo salvo ser
 * autossuficiente e consistente.
 */
export async function embedRemoteImages(doc: JSONContent): Promise<JSONContent> {
  const clone = JSON.parse(JSON.stringify(doc)) as JSONContent
  const visit = async (node: JSONContent): Promise<void> => {
    if ((node.type === 'imageBlock' || node.type === 'image') && node.attrs?.src) {
      const src = String(node.attrs.src)
      if (/^https?:\/\//i.test(src)) {
        try {
          node.attrs = { ...node.attrs, src: await fetchImageAsDataUrl(src) }
        } catch { /* mantém a URL — nunca descarta a imagem */ }
      }
    }
    for (const child of node.content ?? []) await visit(child)
  }
  await visit(clone)
  return clone
}

/** Diferença em dias corridos entre hoje e a data ISO (aaaa-mm-dd); null se inválida. */
export function daysBetween(iso: string, from: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''))
  if (!m) return null
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (Number.isNaN(target.getTime())) return null
  const base = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  return Math.round((target.getTime() - base.getTime()) / 86_400_000)
}

/** Texto da etiqueta de prazo: "hoje", "amanhã", "em 5 dias", "passou há 3 dias". */
export function countdownTextFor(iso: string, from: Date = new Date()): string {
  const d = daysBetween(iso, from)
  if (d === null) return 'sem data'
  if (d === 0) return 'hoje'
  if (d === 1) return 'amanhã'
  if (d > 1) return `em ${d} dias`
  if (d === -1) return 'passou há 1 dia'
  return `passou há ${-d} dias`
}

/** Formata ISO (aaaa-mm-dd) como dd/mm/aaaa para exibição. */
export function fmtIsoDatePt(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''))
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'
}

export function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'nota'
