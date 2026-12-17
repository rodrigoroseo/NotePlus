import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'

/** Ctrl/Cmd + clique num link abre no navegador (clique normal continua editando). */
export const LinkOpener = Extension.create({
  name: 'linkOpener',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('linkOpener'),
        props: {
          handleClick(_view, _pos, event) {
            if (!event.ctrlKey && !event.metaKey) return false
            const target = event.target as HTMLElement | null
            const a = target?.closest?.('a') as HTMLAnchorElement | null
            if (!a?.href) return false
            event.preventDefault()
            window.open(a.href, '_blank', 'noopener,noreferrer')
            return true
          },
        },
      }),
    ]
  },
})
