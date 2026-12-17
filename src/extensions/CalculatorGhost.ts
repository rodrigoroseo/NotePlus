import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, Selection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { EditorState } from '@tiptap/pm/state'

/**
 * Calculadora embutida: digite uma expressão (2+3*4, = (10+5)/3, 15%) e um
 * resultado fantasma aparece depois do cursor. Tab ou Enter aceita e troca
 * a expressão pelo número. Sem eval: parser recursivo próprio.
 */

type CalcInfo = { from: number; to: number; result: number; raw: string }
type CalcState = { calc: CalcInfo | null; deco: DecorationSet }

const CALC_CHARS = /[0-9+\-*/().,%x×÷\s]/

export function formatCalcResult(value: number): string {
  if (!Number.isFinite(value)) return ''
  const rounded = Math.abs(value) >= 1e15 ? value : Math.round(value * 1e10) / 1e10
  let s = String(rounded)
  if (s.includes('e') || s.includes('E')) s = rounded.toFixed(10).replace(/\.?0+$/, '')
  return s
}

/** Parser recursivo: + - * / % (módulo e % final), parênteses, x/×/÷, vírgula decimal. */
export function evalExpression(input: string): number | null {
  const src = input
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/(\d)x(\d)/g, '$1*$2')
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
  if (!src || !/^[0-9.+\-*/%()]+$/.test(src)) return null
  let i = 0
  const peek = () => src[i]
  const parseExpr = (): number | null => {
    let v = parseTerm()
    if (v === null) return null
    while (peek() === '+' || peek() === '-') {
      const op = src[i++]
      const rhs = parseTerm()
      if (rhs === null) return null
      v = op === '+' ? v + rhs : v - rhs
    }
    return v
  }
  const parseTerm = (): number | null => {
    let v = parseFactor()
    if (v === null) return null
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = src[i++]
      // % no fim da expressão = porcentagem; no meio = módulo.
      if (op === '%' && i >= src.length) return v / 100
      const rhs = parseFactor()
      if (rhs === null) return null
      if (op === '*') v = v * rhs
      else if (op === '/') { if (rhs === 0) return null; v = v / rhs }
      else { if (rhs === 0) return null; v = v % rhs }
    }
    return v
  }
  const parseFactor = (): number | null => {
    let v = parsePrimary()
    if (v === null) return null
    while (peek() === '%') { i++; v = v / 100 }
    return v
  }
  const parsePrimary = (): number | null => {
    if (peek() === '-') { i++; const v = parsePrimary(); return v === null ? null : -v }
    if (peek() === '+') { i++; return parsePrimary() }
    if (peek() === '(') {
      i++
      const v = parseExpr()
      if (v === null || peek() !== ')') return null
      i++
      return v
    }
    const m = /^\d+(?:\.\d*)?|^\.\d+/.exec(src.slice(i))
    if (!m) return null
    i += m[0].length
    return Number(m[0])
  }
  const value = parseExpr()
  if (value === null || i !== src.length || !Number.isFinite(value)) return null
  return value
}

/** Detecta expressão colada no cursor dentro do bloco atual. */
export function detectCalc(state: EditorState): CalcInfo | null {
  const { selection } = state
  if (!selection.empty) return null
  const $from = selection.$from
  const parentName = $from.parent.type.name
  if (parentName === 'codeBlock' || parentName === 'code') return null
  const before = $from.parent.textBetween(0, $from.parentOffset, '\n')
  const lineStart = before.lastIndexOf('\n') + 1
  const line = before.slice(lineStart)
  // Maior sufixo só com caracteres de cálculo.
  let start = line.length
  while (start > 0 && CALC_CHARS.test(line[start - 1])) start--
  let suffix = line.slice(start)
  let suffixStartInLine = start
  const prefixTrimmed = line.slice(0, start).trim()
  if (suffixStartInLine > 0 && prefixTrimmed !== '' && prefixTrimmed !== '=' && prefixTrimmed !== ':') {
    // Fronteira alternativa: último '=' ou ':' da linha.
    const boundary = Math.max(line.slice(0, start).lastIndexOf('='), line.slice(0, start).lastIndexOf(':'))
    if (boundary < 0) return null
    suffixStartInLine = boundary + 1
    suffix = line.slice(suffixStartInLine)
    if (!/^[0-9+\-*/().,%x×÷\s]*$/.test(suffix)) return null
  }
  const raw = suffix.trim()
  if (raw.length < 3) return null
  if (!/[+\-*/x×÷%]/.test(raw)) return null
  if (!/[0-9)%]$/.test(raw)) return null
  if (!/\d/.test(raw)) return null
  const value = evalExpression(raw)
  if (value === null) return null
  const lineStartPos = $from.pos - $from.parentOffset + lineStart
  const from = lineStartPos + suffixStartInLine + (suffix.length - suffix.trimStart().length)
  const to = selection.from
  if (to - from < 3) return null
  return { from, to, result: value, raw }
}

function buildState(state: EditorState): CalcState {
  const calc = detectCalc(state)
  if (!calc) return { calc: null, deco: DecorationSet.empty }
  const formatted = formatCalcResult(calc.result)
  if (!formatted) return { calc: null, deco: DecorationSet.empty }
  const span = document.createElement('span')
  span.className = 'np-calc-ghost'
  span.textContent = ` = ${formatted}`
  span.setAttribute('aria-hidden', 'true')
  const widget = Decoration.widget(state.selection.from, span, { side: -1, ignoreMutation: true, key: `calc-${calc.from}-${formatted}` })
  return { calc, deco: DecorationSet.create(state.doc, [widget]) }
}

const pluginKey = new PluginKey<CalcState>('calculatorGhost')

export const CalculatorGhost = Extension.create({
  name: 'calculatorGhost',

  addProseMirrorPlugins() {
    return [
      new Plugin<CalcState>({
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
            const calc = pluginKey.getState(view.state)?.calc
            if (!calc) return false
            const formatted = formatCalcResult(calc.result)
            if (!formatted) return false
            event.preventDefault()
            const tr = view.state.tr.replaceWith(calc.from, calc.to, view.state.schema.text(formatted))
            try {
              tr.setSelection(Selection.near(tr.doc.resolve(calc.from + formatted.length)))
            } catch { /* cursor fica onde der */ }
            view.dispatch(tr)
            return true
          },
        },
      }),
    ]
  },
})
