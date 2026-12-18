import type { JSONContent } from '@tiptap/core'
import { toMarkdown } from './serialize'

/**
 * .md com UMA cópia de cada bloco: o que o Markdown representa sem perdas vai como Markdown;
 * o restante (timer, árvore, imagem com layout...) vai só como <!--np {json}-->.
 */
const BLOCK = '<!--np '
const OLD = '\n<!-- noteplus:' // formato anterior (documento duplicado no fim), ainda é lido

/** Forma comparável: sem atributos vazios e com chaves ordenadas. */
function canon(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([k, x]) => x !== null && x !== '' && !((k === 'content' || k === 'attrs') && canonEmpty(x)))
            .sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : v,
  )
}
const canonEmpty = (x: unknown) =>
  Array.isArray(x) ? x.length === 0 : !!x && Object.values(x as object).every((v) => v === null || v === '')

export function toFile(doc: JSONContent, title: string, id?: string): string {
  const header = `# ${title || 'Sem título'}`
  const parts = (doc.content ?? []).map((block) => {
    const md = toMarkdown({ type: 'doc', content: [block] }, title).slice(header.length).trim()
    return md && canon(blocks(md.split('\n'))) === canon([block])
      ? md
      : `${BLOCK}${JSON.stringify(block).replace(/>/g, '\\u003e')}-->`
  })
  return `${[header, ...(id ? [`${ID_PREFIX}${id} -->`] : []), ...parts].join('\n\n')}\n`
}

/** ID único da nota gravado no arquivo; confirma o vínculo aba × arquivo. */
const ID_PREFIX = '<!-- noteplus-id: '
export function noteIdOf(raw: string): string | null {
  return /<!-- noteplus-id: ([\w-]{6,64}) -->/.exec(raw.slice(0, 4000))?.[1] ?? null
}

function inline(src: string): JSONContent[] {
  const out: JSONContent[] = []
  const re = /`([^`]+)`|\*\*(.+?)\*\*|~~(.+?)~~|\*([^*\s][^*]*)\*|\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0
  const push = (text: string, marks?: JSONContent['marks']) => { if (text) out.push({ type: 'text', text, ...(marks ? { marks } : {}) }) }
  for (let m = re.exec(src); m; m = re.exec(src)) {
    push(src.slice(last, m.index))
    if (m[1]) push(m[1], [{ type: 'code' }])
    else if (m[2]) push(m[2], [{ type: 'bold' }])
    else if (m[3]) push(m[3], [{ type: 'strike' }])
    else if (m[4]) push(m[4], [{ type: 'italic' }])
    else push(m[5], [{ type: 'link', attrs: { href: m[6] } }])
    last = re.lastIndex
  }
  push(src.slice(last))
  return out
}

const para = (text: string): JSONContent => ({ type: 'paragraph', content: inline(text) })
const TASK = /^[-*] \[([ xX])\] ?(.*)$/
const BULLET = /^[-*] (?!\[(?:[ xX]|progresso \d+%)\])(.*)$/
const ORDERED = /^\d+\. (.*)$/
const PROGRESS = /^- \[progresso (\d+)%\] ?(.*)$/
const IMAGE = /^!\[([^\]]*)\]\((.*)\)$/

function blocks(lines: string[]): JSONContent[] {
  const out: JSONContent[] = []
  let i = 0
  /** Itens consecutivos de lista; linhas com dois espaços pertencem ao item anterior. */
  const items = (re: RegExp, make: (m: RegExpMatchArray, children: JSONContent[]) => JSONContent) => {
    const list: JSONContent[] = []
    let m: RegExpMatchArray | null
    while (i < lines.length && (m = lines[i].match(re))) {
      i++
      const child: string[] = []
      while (i < lines.length && lines[i].startsWith('  ')) child.push(lines[i++].slice(2))
      list.push(make(m, [para(m[m.length - 1]), ...blocks(child)]))
    }
    return list
  }
  // Toda passagem consome ao menos uma linha.
  while (i < lines.length) {
    const line = lines[i]
    let m: RegExpMatchArray | null
    if (!line.trim()) i++
    else if (line.startsWith(BLOCK) && line.endsWith('-->')) {
      try { out.push(JSON.parse(line.slice(BLOCK.length, -3)) as JSONContent) } catch { out.push(para(line)) }
      i++
    } else if (line.startsWith('```')) {
      const code: string[] = []
      i++
      while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++])
      i++
      const text = code.join('\n')
      out.push({ type: 'codeBlock', attrs: { language: line.slice(3).trim() || null }, content: text ? [{ type: 'text', text }] : [] })
    } else if ((m = line.match(/^(#{1,6}) (.*)$/))) {
      out.push({ type: 'heading', attrs: { level: Math.min(2, m[1].length) }, content: inline(m[2]) })
      i++
    } else if (/^(---|\*\*\*)\s*$/.test(line)) {
      out.push({ type: 'horizontalRule' })
      i++
    } else if ((m = line.match(PROGRESS))) {
      out.push({ type: 'progress', attrs: { value: Number(m[1]), label: m[2] } })
      i++
    } else if ((m = line.match(IMAGE))) {
      out.push(m[2] ? { type: 'imageBlock', attrs: { src: m[2], label: m[1] } } : para(m[1]))
      i++
    } else if (line.startsWith('>')) {
      const quote: string[] = []
      while (i < lines.length && lines[i].startsWith('>')) quote.push(lines[i++].replace(/^> ?/, ''))
      const inner = blocks(quote)
      out.push({ type: 'blockquote', content: inner.length ? inner : [para('')] })
    } else if (TASK.test(line)) {
      out.push({ type: 'taskList', content: items(TASK, (t, content) => ({ type: 'taskItem', attrs: { checked: t[1] !== ' ' }, content })) })
    } else if (BULLET.test(line)) {
      out.push({ type: 'bulletList', content: items(BULLET, (_, content) => ({ type: 'listItem', content })) })
    } else if (ORDERED.test(line)) {
      out.push({ type: 'orderedList', content: items(ORDERED, (_, content) => ({ type: 'listItem', content })) })
    } else if (line.startsWith('|') && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      const rows: string[][] = []
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++].trim().slice(1, -1).split('|').map((c) => c.trim()))
      rows.splice(1, 1)
      out.push({
        type: 'table',
        content: rows.map((cells, r) => ({
          type: 'tableRow',
          content: cells.map((c) => ({ type: r ? 'tableCell' : 'tableHeader', content: [para(c)] })),
        })),
      })
    } else {
      out.push(para(line.replace(/ {2}$/, '')))
      i++
    }
  }
  return out
}

export function fromMarkdown(raw: string): { title?: string; doc: JSONContent } {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/^<!-- noteplus-id: [\w-]+ -->\n?/m, '')
  const at = text.lastIndexOf(OLD)
  if (at >= 0) {
    try {
      const saved = JSON.parse(text.slice(at + OLD.length, text.lastIndexOf('-->'))) as { title: string; doc: JSONContent }
      if (saved.doc?.type === 'doc') return { title: saved.title, doc: saved.doc }
    } catch { /* usa o Markdown */ }
  }
  const lines = (at >= 0 ? text.slice(0, at) : text).split('\n')
  const title = lines[0]?.match(/^# (.+)$/)?.[1]
  const content = blocks(title ? lines.slice(1) : lines)
  return { title, doc: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] } }
}
