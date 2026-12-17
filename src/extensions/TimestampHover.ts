import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/**
 * Timestamp Unix: passar o mouse sobre um número de 10 (segundos) ou 13
 * (milissegundos) dígitos mostra um mini balão com a data legível.
 * Funciona também com prefixo, ex.: `unix: 1734300000`.
 */

const TS_RE = /\b(1\d{12}|1\d{9})\b/g

function timestampAt(view: EditorView, clientX: number, clientY: number): Date | null {
  const coords = view.posAtCoords({ left: clientX, top: clientY })
  if (!coords) return null
  const $pos = view.state.doc.resolve(coords.pos)
  const text = $pos.parent.textContent
  const off = $pos.parentOffset
  TS_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TS_RE.exec(text)) !== null) {
    if (off >= m.index && off <= m.index + m[0].length) {
      const raw = m[0]
      const ms = raw.length === 13 ? Number(raw) : Number(raw) * 1000
      const d = new Date(ms)
      if (Number.isNaN(d.getTime())) return null
      const year = d.getFullYear()
      if (year < 2001 || year > 2100) return null
      return d
    }
  }
  return null
}

function fmtDate(d: Date): string {
  return d.toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
}

export const TimestampHover = Extension.create({
  name: 'timestampHover',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('timestampHover'),
        view(editorView) {
          const tip = document.createElement('div')
          tip.className = 'np-ts-tooltip'
          tip.setAttribute('aria-hidden', 'true')
          tip.style.display = 'none'
          document.body.appendChild(tip)

          const hide = () => { tip.style.display = 'none' }
          const onMove = (e: MouseEvent) => {
            const d = timestampAt(editorView, e.clientX, e.clientY)
            if (!d) { hide(); return }
            tip.textContent = fmtDate(d)
            tip.style.display = 'block'
            const left = Math.max(8, Math.min(e.clientX, window.innerWidth - 190))
            tip.style.left = `${left}px`
            tip.style.top = `${e.clientY + 16}px`
          }
          const onLeave = () => hide()
          editorView.dom.addEventListener('mousemove', onMove)
          editorView.dom.addEventListener('mouseleave', onLeave)
          return {
            destroy() {
              editorView.dom.removeEventListener('mousemove', onMove)
              editorView.dom.removeEventListener('mouseleave', onLeave)
              tip.remove()
            },
          }
        },
      }),
    ]
  },
})
