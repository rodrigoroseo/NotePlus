import { Extension } from '@tiptap/core'
import { Plugin, Selection, TextSelection } from '@tiptap/pm/state'
import type { Node as PMNode } from '@tiptap/pm/model'

const LIST_TYPES = new Set(['bulletList', 'orderedList'])

/**
 * Quando duas listas do mesmo tipo (bulletList/bulletList ou
 * orderedList/orderedList) ficam encostadas, funde-as numa só.
 * A fusão usa tr.join() na fronteira entre as listas: remove só os tokens
 * </lista><lista> (2 posições), preservando intacto o conteúdo dos itens —
 * e remapeamos a seleção pelo mapping resultante, então o cursor fica
 * exatamente no mesmo texto, nunca pula para o fim do documento.
 */
export const ListUnify = Extension.create({
  name: 'listUnify',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null

          const boundaries: number[] = []
          const visit = (parent: PMNode, parentPos: number, isDoc: boolean) => {
            let prevType: string | null = null
            parent.forEach((child, offset) => {
              const childPos = isDoc ? offset : parentPos + 1 + offset
              const isList = LIST_TYPES.has(child.type.name)
              if (isList && prevType === child.type.name) boundaries.push(childPos)
              prevType = isList ? child.type.name : null
              visit(child, childPos, false)
            })
          }
          visit(newState.doc, 0, true)

          if (!boundaries.length) return null
          const tr = newState.tr
          try {
            // De trás para frente: cada join encolhe o doc em 2 posições na
            // fronteira, sem deslocar as fronteiras anteriores.
            boundaries.sort((a, b) => b - a).forEach((pos) => { tr.join(pos) })
          } catch {
            return null
          }

          // Reaplica a seleção remapeada (bias -1/+1 nas pontas) sobre o doc novo.
          const sel = newState.selection
          const size = tr.doc.content.size
          const clampPos = (p: number) => Math.max(0, Math.min(size, p))
          const from = clampPos(tr.mapping.map(sel.from, -1))
          const to = clampPos(tr.mapping.map(sel.to, 1))
          try {
            tr.setSelection(
              sel.empty || from === to
                ? Selection.near(tr.doc.resolve(from))
                : TextSelection.create(tr.doc, Math.min(from, to), Math.max(from, to)),
            )
          } catch {
            tr.setSelection(Selection.near(tr.doc.resolve(clampPos(tr.mapping.map(sel.from, -1)))))
          }
          return tr
        },
      }),
    ]
  },
})
