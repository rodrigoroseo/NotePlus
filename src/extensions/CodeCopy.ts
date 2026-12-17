import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/**
 * Ctrl+clique num trecho em código inline (`comando`) copia só aquele
 * trecho para a área de transferência — pronto para o terminal.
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

function codeRangeAt(view: EditorView, clientX: number, clientY: number): string | null {
  const coords = view.posAtCoords({ left: clientX, top: clientY })
  if (!coords) return null
  const $pos = view.state.doc.resolve(coords.pos)
  if (!$pos.marks().some((mk) => mk.type.name === 'code')) return null
  const parent = $pos.parent
  const contentStart = $pos.start($pos.depth)
  let off = 0
  let found: [number, number] | null = null
  for (let i = 0; i < parent.childCount; i++) {
    const child = parent.child(i)
    const size = child.nodeSize
    if (child.isText && child.marks.some((mk) => mk.type.name === 'code')) {
      const from = contentStart + off
      const to = from + (child.text?.length ?? 0)
      if (coords.pos >= from && coords.pos <= to) found = [from, to]
    }
    off += size
  }
  if (!found) return null
  return view.state.doc.textBetween(found[0], found[1], '')
}

export const CodeCopy = Extension.create({
  name: 'codeCopy',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('codeCopy'),
        props: {
          handleDOMEvents: {
            click(view, event) {
              if (!event.ctrlKey && !event.metaKey) return false
              const text = codeRangeAt(view, event.clientX, event.clientY)
              if (!text) return false
              event.preventDefault()
              void copyText(text).then((ok) => {
                if (ok) window.dispatchEvent(new CustomEvent('noteplus:copied'))
              })
              return true
            },
          },
        },
      }),
    ]
  },
})
