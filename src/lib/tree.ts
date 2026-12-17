import type { NativeTreeEntry } from './paths'

/**
 * Linhas da árvore de pastas: cada linha é `indent + nome + comentário?`,
 * onde indent usa tabs (1 por nível) e o comentário vem após ` # ` ou ` // `.
 */

export type TreeLine = {
  depth: number
  name: string
  comment: string | null
  folder: boolean
  isLast: boolean
  ancestorLasts: boolean[]
}

function splitComment(rest: string): { name: string; comment: string | null } {
  const m = /^(.*?)\s+(?:#|\/\/)(?:\s+(.*)|\s*)$/.exec(rest)
  if (!m) return { name: rest.trim(), comment: null }
  return { name: m[1].trim(), comment: m[2] ?? '' }
}

export function parseTreeLines(text: string): TreeLine[] {
  const rawLines = text.split('\n')
  const parsed: { depth: number; name: string; comment: string | null }[] = rawLines.map((raw) => {
    const prefix = /^[\t ]*/.exec(raw)?.[0] ?? ''
    const tabs = (prefix.match(/\t/g) ?? []).length
    const spaces = prefix.replace(/\t/g, '').length
    const depth = tabs + Math.floor(spaces / 2)
    const rest = raw.slice(prefix.length)
    const { name, comment } = splitComment(rest)
    return { depth, name, comment }
  })
  const stack: boolean[] = []
  return parsed.map((l, i) => {
    const next = parsed[i + 1]
    const isLast = !next || next.depth <= l.depth
    const ancestorLasts: boolean[] = []
    for (let d = 1; d < l.depth; d++) ancestorLasts.push(stack[d] ?? false)
    stack[l.depth] = isLast
    stack.length = l.depth + 1
    const folder = l.name.endsWith('/') || l.name.endsWith('\\') || (!!next && next.depth > l.depth)
    return { ...l, folder, isLast, ancestorLasts }
  })
}

export function linesToText(lines: { depth: number; name: string; comment: string | null }[]): string {
  return lines
    .map((l) => '\t'.repeat(Math.max(0, l.depth)) + l.name + (l.comment !== null ? ` # ${l.comment}` : ''))
    .join('\n')
}

/** Converte as linhas editáveis para o formato ASCII de README (├──, └──, │). */
export function treeLinesToAscii(text: string): string {
  const parsed = parseTreeLines(text).filter((l) => l.name !== '')
  if (!parsed.length) return ''
  const rendered = parsed.map((l) => {
    let prefix = ''
    for (let d = 1; d < l.depth; d++) prefix += l.ancestorLasts[d - 1] ? '    ' : '│   '
    if (l.depth > 0) prefix += l.isLast ? '└── ' : '├── '
    return { prefix, name: l.name, comment: l.comment }
  })
  const maxLen = Math.max(...rendered.map((r) => r.prefix.length + r.name.length))
  return rendered
    .map((r) => {
      const base = r.prefix + r.name
      if (r.comment === null) return base
      const pad = ' '.repeat(Math.max(2, maxLen + 2 - base.length))
      return `${base}${pad}${r.comment ? `# ${r.comment}` : '#'}`
    })
    .join('\n')
}

const ASCII_LINE_RE = /^((?:[│|]   |    )*)(?:├── |└── |\+-- |`-- )(.*)$/

/** Converte uma árvore ASCII colada (├──/└──) para linhas editáveis; null se não parece árvore. */
export function asciiToTreeLines(text: string): string | null {
  const rawLines = text.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let branches = 0
  for (const raw of rawLines) {
    const line = raw.replace(/\s+$/, '')
    if (!line.trim()) continue
    const m = ASCII_LINE_RE.exec(line)
    if (m) {
      branches++
      const depth = m[1].length / 4 + 1
      const rest = m[2].trim()
      const cm = /^(.+?)\s+(#|\/\/)\s+(.*)$/.exec(rest) ?? /^(.+?)\s+(#|\/\/)$/.exec(rest)
      const clean = cm
        ? (cm[3] !== undefined ? `${cm[1].trim()} ${cm[2]} ${cm[3].trim()}` : `${cm[1].trim()} ${cm[2]}`)
        : rest
      out.push('\t'.repeat(depth) + clean)
    } else if (out.length === 0 && branches === 0) {
      out.push(line.trim())
    } else {
      return null
    }
  }
  if (branches < 2 || out.length < 2) return null
  return out.join('\n')
}

/** Entradas do Rust (raiz incluída) → linhas editáveis indentadas. */
export function treeEntriesToLines(entries: NativeTreeEntry[]): string {
  const out: string[] = []
  const walk = (e: NativeTreeEntry, depth: number) => {
    out.push('\t'.repeat(depth) + e.name + (e.is_dir ? '/' : ''))
    for (const c of e.children ?? []) walk(c, depth + 1)
  }
  for (const e of entries) walk(e, 0)
  return out.join('\n')
}

export type TreeSizeInfo = { size: number; files: number }

/**
 * Mapa caminho-relativo → {size, files} a partir das entradas do Rust.
 * Chaves no mesmo formato de `relPaths` do bloco: "" (raiz), "src", "src/App.tsx".
 */
export function treeEntriesToSizes(entries: NativeTreeEntry[]): Record<string, TreeSizeInfo> {
  const out: Record<string, TreeSizeInfo> = {}
  const walk = (e: NativeTreeEntry, rel: string) => {
    out[rel] = { size: e.size ?? 0, files: e.files ?? (e.is_dir ? 0 : 1) }
    for (const c of e.children ?? []) walk(c, rel ? `${rel}/${c.name}` : c.name)
  }
  for (const e of entries) walk(e, '')
  return out
}

/** Formata bytes de forma compacta (B, KB, MB, GB), estilo explorador. */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return ''
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++ }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')} ${units[i]}`
}

/** Extensão (minúscula, sem ponto) de um nome de arquivo; '' se não tiver. */
export function extOf(name: string): string {
  const clean = name.replace(/[\\/]+$/, '')
  const dot = clean.lastIndexOf('.')
  if (dot <= 0) return ''
  return clean.slice(dot + 1).toLowerCase()
}

/** Contagem de arquivos por extensão presente nas linhas (para a busca por extensão). */
export function extCounts(lines: TreeLine[]): { ext: string; count: number }[] {
  const map = new Map<string, number>()
  for (const l of lines) {
    if (l.folder) continue
    const ext = extOf(l.name)
    if (ext) map.set(ext, (map.get(ext) ?? 0) + 1)
  }
  return [...map.entries()]
    .map(([ext, count]) => ({ ext, count }))
    .sort((a, b) => b.count - a.count || a.ext.localeCompare(b.ext))
}
