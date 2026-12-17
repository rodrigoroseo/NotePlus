import type { JSONContent } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'

export interface SearchCoreOptions {
  caseSensitive: boolean
  wholeWord: boolean
  useRegex: boolean
  ignoreDiacritics: boolean
}

export interface SearchOptions extends SearchCoreOptions {
  query: string
  replacement: string
  preserveCase: boolean
  allTabs: boolean
}

export interface TextMatch {
  /** Início/fim no texto original */
  start: number
  end: number
  text: string
  /** Início/fim no texto transformado (espaço da busca/regex) */
  startT: number
  endT: number
}

export interface MatchResult {
  matches: TextMatch[]
  error: string | null
  /** Texto onde a busca rodou (com acentos removidos, se a opção estiver ativa) */
  searchText: string
  regex: RegExp | null
}

function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '')
}

interface Transformed {
  text: string
  /** índice no texto transformado -> índice no original */
  map: number[]
  /** índice no texto transformado -> fim do caractere original */
  endMap: number[]
}

function transformText(input: string, strip: boolean, lower: boolean): Transformed {
  let out = ''
  const map: number[] = []
  const endMap: number[] = []
  let i = 0
  for (const ch of input) {
    let t = strip ? stripAccents(ch) : ch
    if (lower) t = t.toLowerCase()
    for (let k = 0; k < t.length; k++) {
      out += t[k]
      map.push(i)
      endMap.push(i + ch.length)
    }
    i += ch.length
  }
  return { text: out, map, endMap }
}

const WORD_CHAR = /[\p{L}\p{N}_]/u

function isWordCharAt(text: string, idx: number): boolean {
  if (idx < 0 || idx >= text.length) return false
  const cp = text.codePointAt(idx)
  if (cp == null) return false
  return WORD_CHAR.test(String.fromCodePoint(cp))
}

const emptyResult = (text: string): MatchResult => ({ matches: [], error: null, searchText: text, regex: null })

export function findMatches(text: string, query: string, core: SearchCoreOptions): MatchResult {
  if (!query) return emptyResult(text)
  try {
    if (core.useRegex) {
      let src = core.ignoreDiacritics ? stripAccents(query) : query
      if (core.wholeWord) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`
      const re = new RegExp(src, 'gmu' + (core.caseSensitive ? '' : 'i'))
      const hay = core.ignoreDiacritics ? transformText(text, true, false) : null
      const searchText = hay ? hay.text : text
      const matches: TextMatch[] = []
      let m: RegExpExecArray | null
      while ((m = re.exec(searchText)) !== null) {
        if (m[0].length === 0) {
          re.lastIndex++
          if (re.lastIndex > searchText.length) break
          continue
        }
        const startT = m.index
        const endT = m.index + m[0].length
        const start = hay ? hay.map[startT] : startT
        const end = hay ? hay.endMap[endT - 1] : endT
        if (start != null && end != null && end > start) {
          matches.push({ start, end, text: text.slice(start, end), startT, endT })
        }
        if (re.lastIndex > searchText.length) break
      }
      return { matches, error: null, searchText, regex: re }
    }

    const hay = transformText(text, core.ignoreDiacritics, !core.caseSensitive)
    const needle = transformText(query, core.ignoreDiacritics, !core.caseSensitive).text
    if (!needle) return emptyResult(text)
    const matches: TextMatch[] = []
    let idx = hay.text.indexOf(needle)
    while (idx >= 0) {
      const endT = idx + needle.length
      if (!core.wholeWord || (!isWordCharAt(hay.text, idx - 1) && !isWordCharAt(hay.text, endT))) {
        const start = hay.map[idx]
        const end = hay.endMap[endT - 1]
        matches.push({ start, end, text: text.slice(start, end), startT: idx, endT })
      }
      idx = hay.text.indexOf(needle, idx + Math.max(1, needle.length))
    }
    return { matches, error: null, searchText: hay.text, regex: null }
  } catch (err) {
    return { matches: [], error: err instanceof Error ? err.message : String(err), searchText: text, regex: null }
  }
}

/** Adapta a caixa da substituição à caixa do texto encontrado (Casa->Novo, CASA->NOVO, casa->novo). */
export function applyCasePattern(matched: string, replacement: string): string {
  const letters = matched.replace(/[^\p{L}]/gu, '')
  if (!letters || !replacement) return replacement
  if (letters === letters.toUpperCase() && letters !== letters.toLowerCase()) return replacement.toUpperCase()
  if (letters === letters.toLowerCase()) return replacement.toLowerCase()
  const first = letters[0]
  const rest = letters.slice(1)
  if (first === first.toUpperCase() && first !== first.toLowerCase() && rest === rest.toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1)
  }
  return replacement
}

/**
 * Expande $1, $&, $$, $<nome> etc. (só com regex, via String.replace — MDN).
 * Com "ignorar acentos" + regex, os grupos capturados vêm do texto sem acentos.
 */
export function expandReplacement(
  result: MatchResult,
  match: TextMatch,
  replacement: string,
  useRegex: boolean,
  preserveCase: boolean,
): string {
  let out: string
  if (useRegex && result.regex) {
    const single = new RegExp(result.regex.source, result.regex.flags.replace('g', ''))
    out = result.searchText.slice(match.startT, match.endT).replace(single, replacement)
  } else {
    out = replacement
  }
  return preserveCase ? applyCasePattern(match.text, out) : out
}

/* ---------- Documento ProseMirror (aba ativa) ---------- */

export interface DocTextMap {
  text: string
  /** índice no texto -> posição no documento (-1 = separador entre blocos) */
  posMap: number[]
}

export function buildDocText(doc: PMNode): DocTextMap {
  let text = ''
  const posMap: number[] = []
  doc.descendants((node, pos) => {
    if (node.isText && node.text != null) {
      const t = node.text
      for (let k = 0; k < t.length; k++) {
        text += t[k]
        posMap.push(pos + k)
      }
    } else if (node.isBlock && pos > 0) {
      text += '\n'
      posMap.push(-1)
    } else if (node.type.name === 'hardBreak') {
      text += '\n'
      posMap.push(-1)
    }
    return true
  })
  return { text, posMap }
}

export type DocMatch = TextMatch & { from: number; to: number }

export function findMatchesInDoc(
  doc: PMNode,
  query: string,
  core: SearchCoreOptions,
): { result: MatchResult; docMatches: DocMatch[]; text: string } {
  const { text, posMap } = buildDocText(doc)
  const result = findMatches(text, query, core)
  const docMatches: DocMatch[] = []
  for (const m of result.matches) {
    let ok = m.end > m.start
    let from = -1
    let to = -1
    for (let k = m.start; k < m.end; k++) {
      const p = posMap[k]
      if (p == null || p < 0) { ok = false; break }
      if (from < 0) from = p
      to = p + 1
    }
    if (ok) docMatches.push({ ...m, from, to })
  }
  return { result, docMatches, text }
}

/* ---------- JSON de outras abas ---------- */

export interface JsonNode {
  type?: string
  text?: string
  content?: JsonNode[]
  [key: string]: unknown
}

export type JsonRef = { node: JsonNode; offset: number }

export interface JsonTextMap {
  text: string
  map: (JsonRef | null)[]
}

export function buildJsonText(content: JSONContent): JsonTextMap {
  const root = content as unknown as JsonNode
  let text = ''
  const map: (JsonRef | null)[] = []
  const walk = (node: JsonNode) => {
    if (typeof node.text === 'string') {
      for (let k = 0; k < node.text.length; k++) {
        text += node.text[k]
        map.push({ node, offset: k })
      }
    }
    if (Array.isArray(node.content)) {
      node.content.forEach((child, ci) => {
        if (ci > 0 && child.type && child.type !== 'doc' && text.length > 0) {
          text += '\n'
          map.push(null)
        }
        walk(child)
      })
    }
  }
  walk(root)
  return { text, map }
}

/** Um match é válido no JSON se nenhum caractere cai em separador de bloco. */
export function jsonMatchValid(mapData: JsonTextMap, m: TextMatch): boolean {
  if (m.end <= m.start) return false
  for (let k = m.start; k < m.end; k++) if (!mapData.map[k]) return false
  return true
}

/**
 * Aplica substituições (de trás para frente) mutando os nós de texto do JSON clonado.
 * Chamador deve clonar o conteúdo antes. Retorna quantas foram aplicadas.
 */
export function applyReplacementsToJsonMap(
  mapData: JsonTextMap,
  matches: TextMatch[],
  getReplacement: (m: TextMatch) => string,
): number {
  let applied = 0
  for (let mi = matches.length - 1; mi >= 0; mi--) {
    const m = matches[mi]
    const segs: { node: JsonNode; from: number; to: number }[] = []
    let ok = m.end > m.start
    for (let k = m.start; k < m.end; k++) {
      const r = mapData.map[k]
      if (!r) { ok = false; break }
      const last = segs[segs.length - 1]
      if (last && last.node === r.node && r.offset === last.to) last.to = r.offset + 1
      else segs.push({ node: r.node, from: r.offset, to: r.offset + 1 })
    }
    if (!ok || !segs.length) continue
    const replacement = getReplacement(m)
    for (let si = segs.length - 1; si >= 0; si--) {
      const seg = segs[si]
      const t = seg.node.text ?? ''
      seg.node.text = t.slice(0, seg.from) + (si === 0 ? replacement : '') + t.slice(seg.to)
    }
    applied++
  }
  return applied
}
