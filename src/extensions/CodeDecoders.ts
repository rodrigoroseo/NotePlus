import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, Selection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/**
 * Detectores e conversores inline de código (mesma filosofia do quadradinho de
 * cor Hex e da calculadora fantasma):
 * - Binário (2+ blocos de 8 bits), Morse (2+ grupos válidos), Base64
 *   (`b64:...` ou token com padding) e códigos de caractere (`0x41`, `\u2764`,
 *   `&#65;`) ganham um badge `→ "texto"` via Decoration.widget — o documento
 *   fica puro; clicar no badge substitui a sequência pelo texto decodificado.
 * - Inspetor de bases: hover (300ms) sobre número mostra DEC/HEX/BIN.
 * - Gatilhos com Tab convertem texto→código: `bin:`, `morse:`, `hex:`, `b64:`,
 *   `rot13:`; `!uuid` + Espaço insere um UUID na hora.
 */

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

function isReadableText(s: string): boolean {
  if (!s.trim()) return false
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0
    if ((c < 32 && c !== 9 && c !== 10 && c !== 13) || (c >= 127 && c <= 159)) return false
  }
  return true
}

function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    const s = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return isReadableText(s) ? s : null
  } catch {
    const s = Array.from(bytes, (b) => String.fromCharCode(b)).join('')
    return isReadableText(s) ? s : null
  }
}

/* ---------- Binário ---------- */

function binaryToText(groups: string[]): string | null {
  const bytes = new Uint8Array(groups.length)
  groups.forEach((g, i) => { bytes[i] = parseInt(g, 2) })
  const s = decodeUtf8(bytes)
  return s && s.length >= 2 ? s : null
}

export function textToBinary(text: string): string {
  return Array.from(new TextEncoder().encode(text), (b) => b.toString(2).padStart(8, '0')).join(' ')
}

/* ---------- Morse ---------- */

const MORSE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---',
  K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-',
  U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-', '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.',
  ')': '-.--.-', ':': '---...', ';': '-.-.-.', '=': '-...-', '-': '-....-', '+': '.-.-.', '"': '.-..-.', '@': '.--.-.',
}
const MORSE_REVERSE: Record<string, string> = {}
for (const [ch, code] of Object.entries(MORSE)) MORSE_REVERSE[code] = ch

function decodeMorse(text: string): string | null {
  const tokens = text.trim().split(/\s+/)
  let out = ''
  let letters = 0
  for (const tok of tokens) {
    if (tok === '/') { out += ' '; continue }
    const ch = MORSE_REVERSE[tok]
    if (!ch) return null
    out += ch
    letters++
  }
  out = out.replace(/ {2,}/g, ' ').trim()
  return letters >= 2 && out ? out : null
}

export function textToMorse(text: string): string {
  const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  const words = normalized.split(/\s+/).filter(Boolean)
  const encoded = words
    .map((w) => Array.from(w).map((c) => MORSE[c]).filter(Boolean).join(' '))
    .filter(Boolean)
  return encoded.join(' / ')
}

/* ---------- Hex / Base64 / ROT13 ---------- */

export function textToHex(text: string): string {
  return Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, '0')).join(' ')
}

export function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(bin)
}

export function decodeBase64(token: string): string | null {
  const t = token.replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(t) || t.length < 4) return null
  const unpadded = t.replace(/=+$/, '')
  if (unpadded.length % 4 === 1) return null
  const padded = unpadded + '='.repeat((4 - (unpadded.length % 4)) % 4)
  let bin: string
  try { bin = atob(padded) } catch { return null }
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return decodeUtf8(bytes)
}

export function rot13(text: string): string {
  return text.replace(/[a-zA-Z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base)
  })
}

function isValidB64Token(s: string): boolean {
  return s.length >= 4 && s.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(s) && decodeBase64(s) !== null
}

/* ---------- Detecção dos badges ---------- */

type DecodeHit = { from: number; to: number; text: string }

const BIN_RE = /((?:[01]{8} ){1,}[01]{8})/g
const MORSE_SEQ_RE = /[.-]+(?:[ ]+\/[ ]+[.-]+|[ ]+[.-]+)+/g
const B64_PREFIX_RE = /\bb64:([A-Za-z0-9+/]{4,}={0,2})/g
const B64_BARE_RE = /[A-Za-z0-9+/]{12,}={1,2}(?![A-Za-z0-9+/=])/g
const U_RE = /\\u([0-9a-fA-F]{4})(?![0-9a-fA-F])/g
const HTML_ENT_RE = /&#(\d{1,7});/g
const HEX_CHAR_RE = /(?<![0-9A-Za-z])0x([0-9A-Fa-f]{1,4})(?![0-9A-Fa-f])/g

function printableChar(cp: number): string | null {
  if (!Number.isFinite(cp) || cp < 32 || cp === 127 || (cp >= 128 && cp <= 159) || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return null
  try { return String.fromCodePoint(cp) } catch { return null }
}

export function collectHits(text: string, base: number): DecodeHit[] {
  const hits: DecodeHit[] = []
  const push = (index: number, len: number, decoded: string) => {
    hits.push({ from: base + index, to: base + index + len, text: decoded })
  }
  let m: RegExpExecArray | null

  BIN_RE.lastIndex = 0
  while ((m = BIN_RE.exec(text)) !== null) {
    const before = text[m.index - 1]
    const after = text[m.index + m[0].length]
    if (before === '0' || before === '1' || after === '0' || after === '1') continue
    const decoded = binaryToText(m[1].split(' '))
    if (decoded) push(m.index, m[0].length, decoded)
  }

  MORSE_SEQ_RE.lastIndex = 0
  while ((m = MORSE_SEQ_RE.exec(text)) !== null) {
    const before = text[m.index - 1]
    const after = text[m.index + m[0].length]
    if (before !== undefined && !/[\s"'([{]/.test(before)) continue
    if (after !== undefined && !/[\s.,!?;:)"'\]}]/.test(after)) continue
    const tokens = m[0].split(/\s+/).filter((t) => t !== '/')
    if (tokens.length < 2) continue
    if (tokens.some((t) => t.length === 0 || t.length > 6)) continue
    if (tokens.every((t) => t === '...')) continue // reticências, não Morse
    if (!tokens.some((t) => t.length >= 2)) continue
    const decoded = decodeMorse(m[0])
    if (decoded) push(m.index, m[0].length, decoded)
  }

  B64_PREFIX_RE.lastIndex = 0
  while ((m = B64_PREFIX_RE.exec(text)) !== null) {
    const decoded = decodeBase64(m[1])
    if (decoded && decoded.length >= 2) push(m.index, m[0].length, decoded)
  }

  B64_BARE_RE.lastIndex = 0
  while ((m = B64_BARE_RE.exec(text)) !== null) {
    if (!/[A-Za-z]/.test(m[0]) || !/\d/.test(m[0])) continue
    const decoded = decodeBase64(m[0])
    if (decoded && decoded.length >= 4) push(m.index, m[0].length, decoded)
  }

  U_RE.lastIndex = 0
  while ((m = U_RE.exec(text)) !== null) {
    const ch = printableChar(parseInt(m[1], 16))
    if (ch) push(m.index, m[0].length, ch)
  }

  HTML_ENT_RE.lastIndex = 0
  while ((m = HTML_ENT_RE.exec(text)) !== null) {
    const ch = printableChar(parseInt(m[1], 10))
    if (ch) push(m.index, m[0].length, ch)
  }

  HEX_CHAR_RE.lastIndex = 0
  while ((m = HEX_CHAR_RE.exec(text)) !== null) {
    const ch = printableChar(parseInt(m[1], 16))
    if (ch) push(m.index, m[0].length, ch)
  }

  // Sem sobreposição: o que começa antes vence; empate → o mais longo.
  hits.sort((a, b) => a.from - b.from || (b.to - b.from) - (a.to - a.from))
  const accepted: DecodeHit[] = []
  let lastEnd = -1
  for (const h of hits) {
    if (h.from < lastEnd) continue
    accepted.push(h)
    lastEnd = h.to
  }
  return accepted
}

type BadgeState = { deco: DecorationSet; decodes: DecodeHit[] }

function buildBadgeState(state: EditorState): BadgeState {
  const decodes: DecodeHit[] = []
  state.doc.descendants((node, pos) => {
    if (!node.isText || node.text == null) return true
    decodes.push(...collectHits(node.text, pos))
    return true
  })
  decodes.sort((a, b) => a.from - b.from)
  const decorations: Decoration[] = decodes.map((hit, idx) => {
    const span = document.createElement('span')
    span.className = 'np-code-badge'
    span.dataset.idx = String(idx)
    span.title = `"${hit.text}" — clique para substituir; ⧉ copia`
    const txt = document.createElement('span')
    txt.className = 'np-code-badge-text'
    txt.textContent = `→ "${hit.text}"`
    const cp = document.createElement('span')
    cp.className = 'np-code-badge-copy'
    cp.dataset.copy = '1'
    cp.textContent = '⧉'
    cp.title = 'Copiar o texto'
    span.append(txt, cp)
    return Decoration.widget(hit.to, span, { side: 1, ignoreMutation: true, key: `code-${hit.from}-${hit.to}-${hit.text}` })
  })
  return { decodes, deco: decorations.length ? DecorationSet.create(state.doc, decorations) : DecorationSet.empty }
}

const badgeKey = new PluginKey<BadgeState>('codeBadges')

export const CodeBadges = Extension.create({
  name: 'codeBadges',
  addProseMirrorPlugins() {
    return [
      new Plugin<BadgeState>({
        key: badgeKey,
        state: {
          init: (_config, state) => buildBadgeState(state),
          apply(tr, old, _oldState, newState) {
            if (!tr.docChanged) return old
            return buildBadgeState(newState)
          },
        },
        props: {
          decorations(state) {
            return badgeKey.getState(state)?.deco ?? DecorationSet.empty
          },
          handleDOMEvents: {
            mousedown(view, event) {
              const target = event.target as HTMLElement | null
              const badge = target?.closest?.('.np-code-badge') as HTMLElement | null
              if (!badge) return false
              const idx = Number(badge.dataset.idx)
              const hit = badgeKey.getState(view.state)?.decodes[idx]
              if (!hit) return false
              event.preventDefault()
              if (target?.closest?.('.np-code-badge-copy')) {
                void copyText(hit.text).then((ok) => {
                  if (ok) window.dispatchEvent(new CustomEvent('noteplus:copied'))
                })
                return true
              }
              const tr = view.state.tr.replaceWith(hit.from, hit.to, view.state.schema.text(hit.text))
              try {
                tr.setSelection(Selection.near(tr.doc.resolve(hit.from + hit.text.length)))
              } catch { /* cursor fica onde der */ }
              view.dispatch(tr.scrollIntoView())
              view.focus()
              return true
            },
          },
        },
      }),
    ]
  },
})

/* ---------- Inspetor de bases numéricas (hover) ---------- */

const NUM_TOKEN_RE = /(0[xX][0-9A-Fa-f]+|0[bB][01]+|\d[\d_]*)/g

function basesOf(token: string): { dec: string; hex: string; bin: string } | null {
  try {
    const clean = token.replace(/_/g, '')
    const v = BigInt(clean)
    if (v < 0n) return null
    const dec = v.toString(10)
    if (dec.length > 31) return null
    return { dec, hex: `0x${v.toString(16).toUpperCase()}`, bin: v.toString(2) }
  } catch { return null }
}

function isTimestampLike(token: string): boolean {
  if (!/^\d+$/.test(token)) return false
  if (token.length !== 10 && token.length !== 13) return false
  const ms = token.length === 13 ? Number(token) : Number(token) * 1000
  const year = new Date(ms).getFullYear()
  return year >= 2001 && year <= 2100
}

function numberAt(view: EditorView, clientX: number, clientY: number): { token: string; bases: { dec: string; hex: string; bin: string } } | null {
  const coords = view.posAtCoords({ left: clientX, top: clientY })
  if (!coords) return null
  const $pos = view.state.doc.resolve(coords.pos)
  const parent = $pos.parent
  const text = parent.textContent
  const off = $pos.parentOffset
  const inCode = parent.type.name === 'codeBlock' || $pos.marks().some((mk) => mk.type.name === 'code')
  NUM_TOKEN_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = NUM_TOKEN_RE.exec(text)) !== null) {
    if (off < m.index || off > m.index + m[0].length) continue
    const token = m[0]
    const prefixed = /^0[xXbB]/.test(token)
    if (!prefixed && !inCode) return null
    if (!prefixed && isTimestampLike(token)) return null // timestamp tem dono próprio
    const bases = basesOf(token)
    return bases ? { token, bases } : null
  }
  return null
}

export const NumberInspector = Extension.create({
  name: 'numberInspector',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('numberInspector'),
        view(editorView) {
          const tip = document.createElement('div')
          tip.className = 'np-num-tooltip'
          tip.style.display = 'none'
          document.body.appendChild(tip)

          let timer: number | undefined
          let currentKey: string | null = null
          let lastX = 0
          let lastY = 0
          let shownBases: { dec: string; hex: string; bin: string } | null = null

          const hide = () => {
            tip.style.display = 'none'
            currentKey = null
            shownBases = null
            window.clearTimeout(timer)
          }
          const place = () => {
            const w = tip.offsetWidth || 240
            const left = Math.max(8, Math.min(lastX, window.innerWidth - w - 8))
            tip.style.left = `${left}px`
            tip.style.top = `${Math.min(lastY + 16, window.innerHeight - 40)}px`
          }
          const show = (bases: { dec: string; hex: string; bin: string }) => {
            shownBases = bases
            tip.textContent = ''
            const entries: [string, string][] = [['DEC', bases.dec], ['HEX', bases.hex], ['BIN', bases.bin]]
            entries.forEach(([label, value], i) => {
              if (i > 0) {
                const sep = document.createElement('span')
                sep.className = 'np-num-sep'
                sep.textContent = '|'
                tip.appendChild(sep)
              }
              const lab = document.createElement('span')
              lab.className = 'np-num-label'
              lab.textContent = `${label}: `
              const val = document.createElement('span')
              val.className = 'np-num-val'
              val.dataset.copy = value
              val.textContent = value
              val.title = 'Clique para copiar'
              tip.append(lab, val)
            })
            tip.style.display = 'block'
            place()
          }
          const onMove = (e: MouseEvent) => {
            lastX = e.clientX
            lastY = e.clientY
            const hit = numberAt(editorView, e.clientX, e.clientY)
            if (!hit) { if (!tip.contains(e.target as Node)) hide(); return }
            const key = hit.token
            if (key === currentKey) {
              if (shownBases) place()
              return
            }
            currentKey = key
            window.clearTimeout(timer)
            timer = window.setTimeout(() => show(hit.bases), 300)
          }
          const onLeave = () => hide()
          const onScroll = () => hide()
          tip.addEventListener('mousedown', (e) => {
            const el = (e.target as HTMLElement | null)?.closest?.('.np-num-val') as HTMLElement | null
            if (!el?.dataset.copy) return
            e.preventDefault()
            void copyText(el.dataset.copy).then((ok) => {
              if (ok) window.dispatchEvent(new CustomEvent('noteplus:copied'))
            })
          })
          editorView.dom.addEventListener('mousemove', onMove)
          editorView.dom.addEventListener('mouseleave', onLeave)
          window.addEventListener('scroll', onScroll, true)
          return {
            destroy() {
              editorView.dom.removeEventListener('mousemove', onMove)
              editorView.dom.removeEventListener('mouseleave', onLeave)
              window.removeEventListener('scroll', onScroll, true)
              window.clearTimeout(timer)
              tip.remove()
            },
          }
        },
      }),
    ]
  },
})

/* ---------- Gatilhos rápidos (Tab) e !uuid ---------- */

const TRIGGER_RE = /(?:^|\s)(bin|morse|hex|b64|rot13):[ \t]+(\S(?:.*\S)?)[ \t]*$/

function encodeTrigger(kind: string, payload: string): string {
  switch (kind) {
    case 'bin': return textToBinary(payload)
    case 'morse': return textToMorse(payload)
    case 'hex': return textToHex(payload)
    case 'b64': return encodeBase64(payload)
    case 'rot13': return rot13(payload)
    default: return ''
  }
}

function randomUuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto
  if (c && 'randomUUID' in c) {
    try { return c.randomUUID() } catch { /* cai pro manual */ }
  }
  const bytes = new Uint8Array(16)
  const src = (globalThis as { crypto?: Crypto }).crypto
  if (src) src.getRandomValues(bytes)
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const triggerKey = new PluginKey('codeTriggers')

export const CodeTriggers = Extension.create({
  name: 'codeTriggers',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: triggerKey,
        props: {
          handleKeyDown(view, event) {
            if (event.key !== 'Tab') return false
            const { selection } = view.state
            if (!selection.empty) return false
            const $from = selection.$from
            const before = $from.parent.textBetween(0, $from.parentOffset, '\n')
            const lineStart = before.lastIndexOf('\n') + 1
            const line = before.slice(lineStart)
            const m = TRIGGER_RE.exec(line)
            if (!m) return false
            const kind = m[1]
            const payload = m[2].trim()
            if (!payload) return false
            // `b64:TOKEN` válido é a forma de decodificar (badge) — Tab não codifica.
            if (kind === 'b64' && isValidB64Token(payload)) return false
            const encoded = encodeTrigger(kind, payload)
            if (!encoded) return false
            event.preventDefault()
            const kindOffset = m.index + m[0].indexOf(kind)
            const from = $from.pos - $from.parentOffset + lineStart + kindOffset
            const to = selection.from
            if (to <= from) return false
            const tr = view.state.tr.replaceWith(from, to, view.state.schema.text(encoded))
            try {
              tr.setSelection(Selection.near(tr.doc.resolve(from + encoded.length)))
            } catch { /* cursor fica onde der */ }
            view.dispatch(tr)
            return true
          },
          handleTextInput(view, from, _to, text) {
            if (text !== ' ') return false
            const $pos = view.state.doc.resolve(from)
            const before = $pos.parent.textBetween(0, $pos.parentOffset, '\n')
            const lineStart = before.lastIndexOf('\n') + 1
            const line = before.slice(lineStart)
            const m = /(?:^|\s)(!uuid)$/.exec(line)
            if (!m) return false
            const uuid = randomUuid()
            const wordFrom = from - m[1].length
            const tr = view.state.tr.replaceWith(wordFrom, from, view.state.schema.text(uuid))
            try {
              tr.setSelection(Selection.near(tr.doc.resolve(wordFrom + uuid.length)))
            } catch { /* cursor fica onde der */ }
            view.dispatch(tr)
            return true
          },
        },
      }),
    ]
  },
})
