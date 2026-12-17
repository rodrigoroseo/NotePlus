import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { EditorState } from '@tiptap/pm/state'

/**
 * Decoradores inline (nada muda no texto salvo — só a camada visual):
 * - [[Ctrl+K]]  → visual de tecla física (kbd), colchetes escondidos
 * - ||segredo|| → texto borrado; passar o mouse / pressionar revela
 * E plugin separado de símbolos inteligentes ao digitar espaço:
 * -> →  <- ←  != ≠  >= ≥  <= ≤  (c) ©  (ok) ✔
 */

const KBD_RE = /\[\[([^[\]\n]{1,48})\]\]/g
const SPOILER_RE = /\|\|([^|\n]+)\|\|/g

function buildDeco(state: EditorState): DecorationSet {
  const decorations: Decoration[] = []
  state.doc.descendants((node, pos, parent) => {
    if (!node.isText || node.text == null) return true
    if (parent?.type.name === 'codeBlock') return true
    const text = node.text

    KBD_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = KBD_RE.exec(text)) !== null) {
      const from = pos + m.index
      const to = from + m[0].length
      decorations.push(Decoration.inline(from, to, { class: 'np-kbd' }, { key: `kbd-${from}` }))
      decorations.push(Decoration.inline(from, from + 2, { class: 'np-kbd-brackets' }, { key: `kbdb1-${from}` }))
      decorations.push(Decoration.inline(to - 2, to, { class: 'np-kbd-brackets' }, { key: `kbdb2-${to}` }))
    }

    SPOILER_RE.lastIndex = 0
    while ((m = SPOILER_RE.exec(text)) !== null) {
      const from = pos + m.index
      const to = from + m[0].length
      decorations.push(Decoration.inline(from + 2, to - 2, { class: 'np-spoiler' }, { key: `spoiler-${from}` }))
      decorations.push(Decoration.inline(from, from + 2, { class: 'np-spoiler-pipes' }, { key: `sp1-${from}` }))
      decorations.push(Decoration.inline(to - 2, to, { class: 'np-spoiler-pipes' }, { key: `sp2-${to}` }))
    }
    return true
  })
  return decorations.length ? DecorationSet.create(state.doc, decorations) : DecorationSet.empty
}

const decoKey = new PluginKey<DecorationSet>('inlineDecorators')

const SYMBOLS: [string, string][] = [
  ['(ok)', '✔'],
  ['(c)', '©'],
  ['->', '→'],
  ['<-', '←'],
  ['!=', '≠'],
  ['>=', '≥'],
  ['<=', '≤'],
]

export const InlineDecorators = Extension.create({
  name: 'inlineDecorators',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: decoKey,
        state: {
          init: (_config, state) => buildDeco(state),
          apply(tr, old, _oldState, newState) {
            return tr.docChanged ? buildDeco(newState) : old
          },
        },
        props: {
          decorations(state) {
            return decoKey.getState(state) ?? DecorationSet.empty
          },
        },
      }),
      new Plugin({
        key: new PluginKey('smartSymbols'),
        props: {
          handleTextInput(view, from, to, text) {
            if (text !== ' ') return false
            const $from = view.state.doc.resolve(from)
            if ($from.parent.type.name === 'codeBlock') return false
            const before = $from.parent.textBetween(0, $from.parentOffset).toLowerCase()
            for (const [pat, sym] of SYMBOLS) {
              if (!before.endsWith(pat)) continue
              const start = from - pat.length
              if (start < $from.start()) return false
              const tr = view.state.tr.replaceWith(start, to, view.state.schema.text(sym))
              view.dispatch(tr)
              return true
            }
            return false
          },
        },
      }),
    ]
  },
})
