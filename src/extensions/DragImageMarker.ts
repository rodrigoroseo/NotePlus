import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { EditorView } from '@tiptap/pm/view'
import type { Node as PMNode } from '@tiptap/pm/model'

const pluginKey = new PluginKey('dragImageMarker')

type MarkerState = { pos: number | null; deco: DecorationSet }

function clampPos(doc: PMNode, pos: number): number {
  return Math.max(0, Math.min(doc.content.size, pos))
}

function buildDeco(doc: PMNode, pos: number | null): DecorationSet {
  if (pos == null) return DecorationSet.empty
  const p = clampPos(doc, pos)
  return DecorationSet.create(doc, [
    Decoration.widget(p, () => {
      const span = document.createElement('span')
      span.className = 'np-drop-marker'
      span.setAttribute('aria-hidden', 'true')
      return span
    }, { key: `drop-${p}`, side: -1 }),
  ])
}

function isImageDrag(event: DragEvent): boolean {
  const types = event.dataTransfer ? [...event.dataTransfer.types] : []
  return types.includes('Files') || types.includes('text/uri-list') || types.includes('text/html')
}

function clearMarker(view: EditorView) {
  const state = pluginKey.getState(view.state) as MarkerState | undefined
  if (state?.pos != null) view.dispatch(view.state.tr.setMeta(pluginKey, { pos: null }))
}

function updateMarker(view: EditorView, event: DragEvent): boolean {
  if (!isImageDrag(event)) return false
  event.preventDefault()
  const coords = view.posAtCoords({ left: event.clientX, top: event.clientY })
  if (!coords) return false
  const pos = clampPos(view.state.doc, coords.pos)
  const cur = pluginKey.getState(view.state) as MarkerState | undefined
  if (cur?.pos === pos) return false
  view.dispatch(view.state.tr.setMeta(pluginKey, { pos }))
  return false
}

/**
 * Enquanto algo (imagem do PC ou do navegador) é arrastado sobre a nota,
 * mostra uma barra-mira no ponto exato onde o item será solto.
 * O drop em si continua no ImageBlock (arquivos) e no fallback de URL lá.
 */
export const DragImageMarker = Extension.create({
  name: 'dragImageMarker',
  addProseMirrorPlugins() {
    return [
      new Plugin<MarkerState>({
        key: pluginKey,
        state: {
          init: () => ({ pos: null, deco: DecorationSet.empty }),
          apply(tr, prev) {
            const meta = tr.getMeta(pluginKey) as { pos: number | null } | undefined
            if (meta !== undefined) return { pos: meta.pos, deco: buildDeco(tr.doc, meta.pos) }
            if (!tr.docChanged) return prev
            return { pos: prev.pos, deco: buildDeco(tr.doc, prev.pos) }
          },
        },
        props: {
          decorations(state) {
            return (pluginKey.getState(state) as MarkerState | undefined)?.deco
          },
          handleDOMEvents: {
            dragenter(view, event) { return updateMarker(view, event) },
            dragover(view, event) { return updateMarker(view, event) },
            dragleave(view, event) {
              const rt = event.relatedTarget
              if (rt instanceof Node && view.dom.contains(rt)) return false
              clearMarker(view)
              return false
            },
            drop(view) {
              clearMarker(view)
              return false
            },
          },
        },
        view(editorView) {
          const onDragEnd = () => clearMarker(editorView)
          editorView.dom.addEventListener('dragend', onDragEnd)
          return {
            destroy() { editorView.dom.removeEventListener('dragend', onDragEnd) },
          }
        },
      }),
    ]
  },
})
