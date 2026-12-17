import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, Selection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { EditorState } from '@tiptap/pm/state'

/**
 * Conversor de unidades fantasma (irmão da calculadora embutida):
 * digite `24px -> rem`, `500mb = gb` ou `100usd = brl` e o valor convertido
 * aparece em cinza depois do cursor. Tab ou Enter aceita e substitui a
 * expressão pelo resultado. Taxa fixa USD→BRL: 5,40.
 */

const USD_BRL = 5.4
const LENGTH_TO_PX: Record<string, number> = {
  px: 1, rem: 16, em: 16, cm: 96 / 2.54, mm: 96 / 25.4, m: 96 / 0.0254, km: 96 / 0.0000254,
}
const DATA_TO_KB: Record<string, number> = {
  kb: 1, mb: 1024, gb: 1024 ** 2, tb: 1024 ** 3,
}
type UnitKind = 'length' | 'data' | 'currency'
const UNIT_KIND: Record<string, UnitKind> = {}
for (const u of Object.keys(LENGTH_TO_PX)) UNIT_KIND[u] = 'length'
for (const u of Object.keys(DATA_TO_KB)) UNIT_KIND[u] = 'data'
UNIT_KIND.usd = 'currency'
UNIT_KIND.brl = 'currency'

const UNIT_RE = /(-?\d+(?:[.,]\d+)?)\s*(px|rem|em|cm|mm|km|mb|gb|kb|tb|usd|brl|m)\s*(?:->|=>|=|→|para)\s*(px|rem|em|cm|mm|km|mb|gb|kb|tb|usd|brl|m)\s*$/i

type ConvInfo = { from: number; to: number; formatted: string }
type ConvState = { conv: ConvInfo | null; deco: DecorationSet }

function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return ''
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 }).format(v)
}

export function convertUnits(value: number, fromU: string, toU: string): string | null {
  const f = fromU.toLowerCase()
  const t = toU.toLowerCase()
  const kind = UNIT_KIND[f]
  if (!kind || UNIT_KIND[t] !== kind || f === t) return null
  if (kind === 'length') {
    const v = (value * LENGTH_TO_PX[f]) / LENGTH_TO_PX[t]
    return `${fmtNum(v)}${t}`
  }
  if (kind === 'data') {
    const v = (value * DATA_TO_KB[f]) / DATA_TO_KB[t]
    return `${fmtNum(v)}${t}`
  }
  // currency
  const v = f === 'usd' ? value * USD_BRL : value / USD_BRL
  const money = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)
  return t === 'brl' ? `R$ ${money}` : `US$ ${money}`
}

function detect(state: EditorState): ConvInfo | null {
  const { selection } = state
  if (!selection.empty) return null
  const $from = selection.$from
  if ($from.parent.type.name === 'codeBlock' || $from.parent.type.name === 'code') return null
  const before = $from.parent.textBetween(0, $from.parentOffset, '\n')
  const lineStart = before.lastIndexOf('\n') + 1
  const line = before.slice(lineStart)
  const m = UNIT_RE.exec(line)
  if (!m) return null
  const value = parseFloat(m[1].replace(',', '.'))
  if (!Number.isFinite(value)) return null
  const formatted = convertUnits(value, m[2], m[3])
  if (!formatted) return null
  const exprStartInLine = line.length - m[0].length
  const from = $from.pos - $from.parentOffset + lineStart + exprStartInLine
  return { from, to: selection.from, formatted }
}

function buildState(state: EditorState): ConvState {
  const conv = detect(state)
  if (!conv) return { conv: null, deco: DecorationSet.empty }
  const span = document.createElement('span')
  span.className = 'np-calc-ghost'
  span.textContent = ` = ${conv.formatted}`
  span.setAttribute('aria-hidden', 'true')
  const widget = Decoration.widget(state.selection.from, span, { side: -1, ignoreMutation: true, key: `unit-${conv.from}-${conv.formatted}` })
  return { conv, deco: DecorationSet.create(state.doc, [widget]) }
}

const pluginKey = new PluginKey<ConvState>('unitGhost')

export const UnitGhost = Extension.create({
  name: 'unitGhost',
  addProseMirrorPlugins() {
    return [
      new Plugin<ConvState>({
        key: pluginKey,
        state: {
          init: (_config, state) => buildState(state),
          apply(tr, old, _oldState, newState) {
            if (!tr.docChanged && !tr.selection) return old
            return buildState(newState)
          },
        },
        props: {
          decorations(state) {
            return pluginKey.getState(state)?.deco ?? DecorationSet.empty
          },
          handleKeyDown(view, event) {
            if (event.key !== 'Tab' && event.key !== 'Enter') return false
            const conv = pluginKey.getState(view.state)?.conv
            if (!conv) return false
            event.preventDefault()
            const tr = view.state.tr.replaceWith(conv.from, conv.to, view.state.schema.text(conv.formatted))
            try {
              tr.setSelection(Selection.near(tr.doc.resolve(conv.from + conv.formatted.length)))
            } catch { /* cursor fica onde der */ }
            view.dispatch(tr)
            return true
          },
        },
      }),
    ]
  },
})
