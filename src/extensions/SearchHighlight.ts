import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

export const searchPluginKey = new PluginKey('noteplusSearch')

export interface SearchDecoRange {
  from: number
  to: number
  current?: boolean
}

function rangesToSet(doc: Parameters<typeof DecorationSet.create>[0], ranges: SearchDecoRange[]): DecorationSet {
  const decos: Decoration[] = []
  for (const r of ranges) {
    if (r.from >= 0 && r.to > r.from && r.to <= doc.content.size) {
      decos.push(Decoration.inline(r.from, r.to, { class: r.current ? 'np-search-current' : 'np-search-match' }))
    }
  }
  return DecorationSet.create(doc, decos)
}

/** Destaque de todas as ocorrências da busca; a meta viaja na transação e some ao fechar o painel. */
export const SearchHighlight = Extension.create({
  name: 'searchHighlight',
  addProseMirrorPlugins() {
    let plugin!: Plugin<DecorationSet>
    plugin = new Plugin<DecorationSet>({
      key: searchPluginKey,
      state: {
        init: () => DecorationSet.empty,
        apply(tr: Transaction, set: DecorationSet) {
          const meta = tr.getMeta(searchPluginKey) as SearchDecoRange[] | undefined
          if (meta) return rangesToSet(tr.doc, meta)
          return set.map(tr.mapping, tr.doc)
        },
      },
      props: {
        decorations(state) {
          return plugin.getState(state) ?? DecorationSet.empty
        },
      },
    })
    return [plugin]
  },
})

export function setSearchDecorations(view: EditorView, ranges: SearchDecoRange[]): void {
  view.dispatch(view.state.tr.setMeta(searchPluginKey, ranges))
}
