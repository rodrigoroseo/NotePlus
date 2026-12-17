import { Node } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import type { Node as PMNode } from '@tiptap/pm/model'

const isEmptyParagraph = (node: PMNode | null | undefined): boolean =>
  !!node && node.type.name === 'paragraph' && node.content.size === 0

/**
 * Garante que o documento sempre termina com um parágrafo vazio:
 * clicável e alcançável pelas setas. Se o último nó já for esse parágrafo,
 * nada é criado (sem duplicar). A linha extra é desconsiderada na contagem
 * de linhas (App.tsx remove \n finais antes de contar).
 */
export const TrailingNode = Node.create({
  name: 'trailingNode',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null
          const last = newState.doc.lastChild
          if (!last || isEmptyParagraph(last)) return null
          return newState.tr.insert(
            newState.doc.content.size,
            newState.schema.nodes.paragraph.create(),
          )
        },
        view(editorView) {
          queueMicrotask(() => {
            if (editorView.isDestroyed) return
            const { state } = editorView
            const last = state.doc.lastChild
            if (last && !isEmptyParagraph(last)) {
              editorView.dispatch(
                state.tr.insert(state.doc.content.size, state.schema.nodes.paragraph.create()),
              )
            }
          })
          return {}
        },
      }),
    ]
  },
})
