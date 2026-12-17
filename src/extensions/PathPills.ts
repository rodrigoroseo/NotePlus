import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Node as PmNode } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'
import { openPathNative, pathsExist } from '../lib/paths'

/**
 * Pílulas de caminho local no texto: clique copia o caminho inteiro,
 * Ctrl+clique abre no Explorer/programa padrão. Caminhos absolutos são
 * conferidos em segundo plano: os que não existem ganham contorno tracejado.
 * Caminhos longos (> 44 caracteres) mostram cabeça + meio escondido + cauda.
 */

type Hit = {
  from: number
  to: number
  path: string
  folder: boolean
  absolute: boolean
  exists: boolean | null
}

const WIN_ABS_RE = /[A-Za-z]:\\(?:[^\s\\:*?"<>|]+(?: [^\s\\:*?"<>|]+)*\\)*[^\s\\:*?"<>|]*/g
const UNC_RE = /\\\\[^\s\\:*?"<>|]+(?:\\[^\s\\:*?"<>|]+)+/g
const POSIX_RE = /\/(?:home|Users|var|etc|opt|tmp|usr|mnt|Volumes|srv|root)(?:\/[^\s\/:*?"<>|]+)+\/?/g
const HOME_RE = /~(?:\/[^\s\/:*?"<>|]+)+\/?/g
const REL_DOT_RE = /\.{1,2}[\\\/](?:[^\s\\\/:*?"<>|]+[\\\/])*[^\s\\\/:*?"<>|]+/g
const BARE_RE = /[\p{L}\p{N}._\-~%]+(?:\/[\p{L}\p{N}._\-~%]+)+\//gu

const BEFORE_OK_RE = /[\s"'([{`,;\-—–<]/
const AFTER_OK_RE = /[\s.,;:!?)\]}"'`>]/

function isAbsolutePath(p: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\') || p.startsWith('/') || p.startsWith('~/') || p.startsWith('~\\')
}

function trimMatch(p: string): string {
  let s = p
  while (s.length && /[.,;:!?'"]$/.test(s)) s = s.slice(0, -1)
  while (s.endsWith(')') && (s.match(/\)/g)?.length ?? 0) > (s.match(/\(/g)?.length ?? 0)) s = s.slice(0, -1)
  return s
}

function bareValid(p: string): boolean {
  const segs = p.replace(/\/$/, '').split('/')
  if (segs.length < 2) return false
  const joined = segs.join('')
  if (joined.length < 8) return false
  if (segs.some((s) => /^\d+$/.test(s))) return false
  return true
}

function collectHits(doc: PmNode): Hit[] {
  const candidates: (Hit & { prio: number })[] = []
  const scan = (text: string, offset: number, re: RegExp, prio: number, kind: string) => {
    re.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(text)) !== null) {
      const raw = m[0]
      if (!raw) continue
      const idx = m.index
      const before = idx === 0 ? null : text[idx - 1]
      if (before !== null && !BEFORE_OK_RE.test(before)) continue
      const afterIdx = idx + raw.length
      const after = afterIdx >= text.length ? null : text[afterIdx]
      if (after !== null && !AFTER_OK_RE.test(after)) continue
      const path = trimMatch(raw)
      if (path.length < 3) continue
      if (kind === 'bare' && !bareValid(path)) continue
      const last = path.split(/[\\/]/).pop() ?? ''
      candidates.push({
        from: offset + idx,
        to: offset + idx + path.length,
        path,
        folder: /[\\/]$/.test(path) || !last.includes('.'),
        absolute: isAbsolutePath(path),
        exists: null,
        prio,
      })
    }
  }
  doc.descendants((node, pos, parent) => {
    if (!node.isText || !node.text) return
    if (parent && parent.type.name === 'codeBlock') return
    if (node.marks.some((mk) => mk.type.name === 'link')) return
    scan(node.text, pos, WIN_ABS_RE, 0, 'win')
    scan(node.text, pos, UNC_RE, 1, 'unc')
    scan(node.text, pos, POSIX_RE, 2, 'posix')
    scan(node.text, pos, HOME_RE, 3, 'home')
    scan(node.text, pos, REL_DOT_RE, 4, 'rel')
    scan(node.text, pos, BARE_RE, 5, 'bare')
  })
  candidates.sort((a, b) => a.from - b.from || a.prio - b.prio)
  const hits: Hit[] = []
  let occupiedUntil = -1
  for (const c of candidates) {
    if (c.from < occupiedUntil) continue
    occupiedUntil = c.to
    hits.push(c)
  }
  return hits
}

const FOLDER_SVG = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>'
const FILE_SVG = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>'

function buildDecos(doc: PmNode, hits: Hit[]): DecorationSet {
  const decos: Decoration[] = []
  hits.forEach((hit, idx) => {
    const stateCls = hit.exists === false ? ' np-path-missing' : hit.exists === true ? ' np-path-ok' : ''
    const title = hit.exists === false
      ? `${hit.path} (não encontrado) — clique copia · Ctrl+clique abre`
      : `${hit.path} — clique copia · Ctrl+clique abre`
    decos.push(Decoration.inline(hit.from, hit.to, {
      class: `np-path-pill${stateCls}`,
      'data-idx': String(idx),
      title,
    }))
    const icon = document.createElement('span')
    icon.className = `np-path-icon${hit.exists === false ? ' np-path-missing' : ''}`
    icon.dataset.idx = String(idx)
    icon.innerHTML = hit.folder ? FOLDER_SVG : FILE_SVG
    decos.push(Decoration.widget(hit.from, icon, { side: -1, key: `picon-${hit.from}-${hit.path}`, ignoreSelection: true }))
    if (hit.path.length > 44) {
      const headLen = 14
      const tailLen = 18
      const midFrom = hit.from + headLen
      const midTo = hit.to - tailLen
      if (midTo > midFrom) {
        const dots = document.createElement('span')
        dots.className = 'np-path-ellipsis'
        dots.dataset.idx = String(idx)
        dots.textContent = '…'
        decos.push(Decoration.widget(midFrom, dots, { side: -1, key: `pdots-${hit.from}`, ignoreSelection: true }))
        decos.push(Decoration.inline(midFrom, midTo, { class: 'np-path-hide' }))
      }
    }
  })
  return DecorationSet.create(doc, decos)
}

const known = new Map<string, boolean>()
const pending = new Set<string>()
let viewRef: EditorView | null = null
const pluginKey = new PluginKey('pathPills')

function verify(hits: Hit[]) {
  const need = [...new Set(hits.filter((h) => h.absolute && h.exists === null).map((h) => h.path))]
    .filter((p) => !known.has(p) && !pending.has(p))
  if (!need.length) return
  need.forEach((p) => pending.add(p))
  void pathsExist(need).then((res) => {
    need.forEach((p) => {
      pending.delete(p)
      if (p in res) known.set(p, res[p])
    })
    const v = viewRef
    if (v) {
      try { v.dispatch(v.state.tr.setMeta(pluginKey, { resolved: true })) } catch { /* view destruída */ }
    }
  })
}

function withExists(hits: Hit[]): Hit[] {
  return hits.map((h) => (h.absolute && known.has(h.path) ? { ...h, exists: known.get(h.path) ?? null } : h))
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.focus()
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch { return false }
  }
}

export const PathPills = Extension.create({
  name: 'pathPills',

  addProseMirrorPlugins() {
    let lastHits: Hit[] = []
    const build = (doc: PmNode) => {
      const hits = withExists(collectHits(doc))
      lastHits = hits
      verify(hits)
      return buildDecos(doc, hits)
    }
    const plugin: Plugin = new Plugin({
      key: pluginKey,
      state: {
        init: (_config, state) => build(state.doc),
        apply(tr, value, _oldState, newState) {
          if (tr.docChanged || tr.getMeta(pluginKey)?.resolved) return build(newState.doc)
          return value
        },
      },
      props: {
        decorations(state) {
          return plugin.getState(state)
        },
        handleDOMEvents: {
          mousedown(_view, event) {
            const target = event.target as HTMLElement | null
            const el = target?.closest?.('[data-idx].np-path-pill, [data-idx].np-path-icon, [data-idx].np-path-ellipsis') as HTMLElement | null
            if (!el) return false
            const hit = lastHits[Number(el.dataset.idx)]
            if (!hit) return false
            event.preventDefault()
            if (event.ctrlKey || event.metaKey) {
              void openPathNative(hit.path)
            } else {
              void copyText(hit.path).then((ok) => {
                if (ok) window.dispatchEvent(new CustomEvent('noteplus:copied'))
              })
            }
            return true
          },
        },
      },
      view(editorView) {
        viewRef = editorView
        return {
          destroy() {
            if (viewRef === editorView) viewRef = null
          },
        }
      },
    })
    return [plugin]
  },
})
