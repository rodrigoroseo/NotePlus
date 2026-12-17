import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { EditorState } from '@tiptap/pm/state'

/**
 * Prévia de cor para hexadecimais: após #RGB / #RGBA / #RRGGBB / #RRGGBBAA
 * aparece um quadradinho com a cor equivalente. O efeito é persistente —
 * fica enquanto o código existir no texto e some ao apagá-lo.
 */

const HEX_RE = /(?<![0-9A-Za-z#])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-fA-F])/g
const RGB_RE = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(0(?:\.\d+)?|1(?:\.0+)?)\s*)?\)/gi

export function rgbMatchToCss(r: string, g: string, b: string, a?: string): string | null {
  const R = Number(r); const G = Number(g); const B = Number(b)
  if (R > 255 || G > 255 || B > 255) return null
  return a === undefined ? `rgb(${R}, ${G}, ${B})` : `rgba(${R}, ${G}, ${B}, ${Number(a)})`
}

export function hexToCss(hex: string): string | null {
  const h = hex.toLowerCase()
  if (h.length === 3 || h.length === 4) {
    const [r, g, b] = h.slice(0, 3).split('').map((c) => parseInt(c + c, 16))
    if (h.length === 3) return `rgb(${r}, ${g}, ${b})`
    const a = parseInt(h[3] + h[3], 16) / 255
    return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 100) / 100})`
  }
  if (h.length === 6) {
    const n = parseInt(h, 16)
    return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
  }
  if (h.length === 8) {
    const n = parseInt(h.slice(0, 6), 16)
    const a = parseInt(h.slice(6), 16) / 255
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.round(a * 100) / 100})`
  }
  return null
}

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> }

/** Botão conta-gotas: captura um pixel da tela e insere o novo #HEX depois deste. */
function eyedropper(view: EditorView, getPos: () => number | undefined): HTMLElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'np-eyedrop'
  button.textContent = '💧'
  button.title = 'Conta-gotas: pegar uma cor da tela'
  button.contentEditable = 'false'
  button.onmousedown = (e) => e.preventDefault()
  button.onclick = () => {
    const Picker = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper
    const at = getPos()
    if (!Picker || at === undefined) return
    void new Picker().open()
      .then(({ sRGBHex }) => view.dispatch(view.state.tr.insertText(` ${sRGBHex.toUpperCase()}`, at)))
      .catch(() => { /* Esc cancela */ })
  }
  return button
}

function buildDeco(state: EditorState): DecorationSet {
  const decorations: Decoration[] = []
  state.doc.descendants((node, pos) => {
    if (!node.isText || node.text == null) return true
    // Tokens dentro de links também são cor (ex.: URL com fragmento) — mantemos
    // simples e previsível: todo #hex válido ganha quadradinho.
    HEX_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = HEX_RE.exec(node.text)) !== null) {
      const css = hexToCss(m[1])
      if (!css) continue
      const at = pos + m.index + m[0].length
      const span = document.createElement('span')
      span.className = 'np-color-swatch'
      span.style.background = css
      span.title = `#${m[1]}`
      span.setAttribute('aria-hidden', 'true')
      decorations.push(Decoration.widget(at, span, { side: 1, ignoreMutation: true, key: `hex-${at}-${m[1].toLowerCase()}` }))
      decorations.push(Decoration.widget(at, eyedropper, { side: 2, ignoreMutation: true, stopEvent: () => true, key: `drop-${at}` }))
    }
    RGB_RE.lastIndex = 0
    while ((m = RGB_RE.exec(node.text)) !== null) {
      const css = rgbMatchToCss(m[1], m[2], m[3], m[4])
      if (!css) continue
      const at = pos + m.index + m[0].length
      const span = document.createElement('span')
      span.className = 'np-color-swatch'
      span.style.background = css
      span.title = m[0]
      span.setAttribute('aria-hidden', 'true')
      decorations.push(Decoration.widget(at, span, { side: 1, ignoreMutation: true, key: `rgb-${at}-${css}` }))
    }
    return true
  })
  return decorations.length ? DecorationSet.create(state.doc, decorations) : DecorationSet.empty
}

const pluginKey = new PluginKey<DecorationSet>('colorSwatch')

export const ColorSwatch = Extension.create({
  name: 'colorSwatch',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: pluginKey,
        state: {
          init: (_config, state) => buildDeco(state),
          apply(tr, old, _oldState, newState) {
            return tr.docChanged ? buildDeco(newState) : old
          },
        },
        props: {
          decorations(state) {
            return pluginKey.getState(state) ?? DecorationSet.empty
          },
        },
      }),
    ]
  },
})
