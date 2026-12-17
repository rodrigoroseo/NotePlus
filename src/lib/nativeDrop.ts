import type { Editor } from '@tiptap/core'
import { processImageFile } from '../extensions/ImageBlock'
import { isTauri } from './tauriWindow'

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif',
}

/** Insere um arquivo de imagem (bytes lidos via comando file_read_bytes). */
export async function insertDroppedImage(editor: Editor, path: string): Promise<void> {
  const view = editor.view
  const schema = view.state.schema
  let bytes: ArrayBuffer
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    const raw = await invoke<number[]>('file_read_bytes', { path })
    bytes = new Uint8Array(raw).buffer
  } catch { return }
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  const file = new File([bytes], path.split(/[\\/]/).pop() ?? 'imagem', { type: MIME[ext] ?? 'image/png' })
  const src = await processImageFile(file).catch(() => '')
  if (!src) return
  const tr = view.state.tr.insert(view.state.selection.from, [
    schema.nodes.imageBlock.create({ src, width: 85, layout: 'block', sourcePath: path }),
    schema.nodes.paragraph.create(),
  ])
  view.dispatch(tr)
  view.focus()
}

/** Insere o caminho de um arquivo comum como texto (vira pílula na hora). */
export async function insertDroppedPathText(editor: Editor, path: string, point?: DropPosition): Promise<void> {
  const pos = point ? editor.view.posAtCoords({ left: point.x, top: point.y })?.pos : undefined
  const content = { type: 'text', text: `${path} ` }
  const chain = editor.chain().focus()
  if (pos === undefined) chain.insertContent(content)
  else chain.insertContentAt(pos, content)
  chain.scrollIntoView().run()
}

type DropPosition = { x: number; y: number }

export function subscribeNativeDrop(cb: (paths: string[], position: DropPosition) => void): () => void {
  if (!isTauri) return () => { /* web: sem drop nativo */ }
  let unlisten: (() => void) | undefined
  let cancelled = false
  void (async () => {
    try {
      const { getCurrentWebview } = await import('@tauri-apps/api/webview')
      const un = await getCurrentWebview().onDragDropEvent((ev) => {
        if (ev.payload.type === 'drop') {
          // O Tauri entrega pixels físicos; o DOM usa pixels CSS.
          const dpr = window.devicePixelRatio || 1
          cb(ev.payload.paths, { x: ev.payload.position.x / dpr, y: ev.payload.position.y / dpr })
        }
      })
      if (cancelled) un()
      else unlisten = un
    } catch { /* webview sem suporte */ }
  })()
  return () => {
    cancelled = true
    unlisten?.()
  }
}
