import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { Plugin, PluginKey, Selection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { AlignCenter, AlignRight, Check, Copy, Maximize2, Trash2, WrapText } from 'lucide-react'
import { useRef, useState } from 'react'
import { isTauri } from '../lib/tauriWindow'

export type ImageLayout = 'block' | 'float' | 'float-right' | 'full'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    imageBlock: {
      insertImageBlock: (attrs: { src: string; width?: number; layout?: ImageLayout; sourcePath?: string }) => ReturnType
    }
  }
}

/** Caminho real do arquivo quando o WebView2/Tauri o expõe no File (drop/picker). */
export function fileSourcePath(file: File): string {
  const p = (file as unknown as { path?: unknown }).path
  return typeof p === 'string' && p ? p : ''
}

/** Redimensiona para no máx. 1280px e devolve dataURL (JPEG p/ fotos, PNG se transparente). */
export async function processImageFile(file: File): Promise<string> {
  try {
    const bmp = await createImageBitmap(file)
    const max = 1280
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bmp.width * scale))
    canvas.height = Math.max(1, Math.round(bmp.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas indisponível')
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close?.()
    return canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.82)
  } catch {
    return new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = reject
      r.readAsDataURL(file)
    })
  }
}

function insertImageAt(view: EditorView, pos: number, file: File) {
  void processImageFile(file).then((src) => {
    const { schema } = view.state
    const node = schema.nodes.imageBlock.create({ src, width: 85, layout: 'block', sourcePath: fileSourcePath(file) })
    const para = schema.nodes.paragraph.create()
    const tr = view.state.tr.insert(pos, [node, para])
    tr.setSelection(Selection.near(tr.doc.resolve(pos + node.nodeSize + 1)))
    view.dispatch(tr)
    view.focus()
  })
}

/** Insere vários arquivos em sequência (ordem do arraste preservada). */
async function insertFilesAt(view: EditorView, pos: number, files: File[]) {
  let at = pos
  for (const file of files) {
    const src = await processImageFile(file).catch(() => '')
    if (!src) continue
    const { schema } = view.state
    at = Math.min(at, view.state.doc.content.size)
    const node = schema.nodes.imageBlock.create({ src, width: 85, layout: 'block', sourcePath: fileSourcePath(file) })
    const para = schema.nodes.paragraph.create()
    const tr = view.state.tr.insert(at, [node, para])
    tr.setSelection(Selection.near(tr.doc.resolve(at + node.nodeSize + 1)))
    view.dispatch(tr)
    at += node.nodeSize + 1
  }
  view.focus()
}

function insertImageSrcAt(view: EditorView, pos: number, src: string) {
  const { schema } = view.state
  const node = schema.nodes.imageBlock.create({ src, width: 85, layout: 'block', sourcePath: /^https?:\/\//i.test(src) ? src : '' })
  const para = schema.nodes.paragraph.create()
  const tr = view.state.tr.insert(pos, [node, para])
  tr.setSelection(Selection.near(tr.doc.resolve(pos + node.nodeSize + 1)))
  view.dispatch(tr)
  view.focus()
}

function ImageView({ node, updateAttributes, deleteNode, selected }: ReactNodeViewProps) {
  const imgRef = useRef<HTMLImageElement>(null)
  const [copied, setCopied] = useState(false)
  const src = String(node.attrs.src ?? '')
  const width = Math.min(100, Math.max(12, Number(node.attrs.width ?? 85)))
  const layout = (String(node.attrs.layout ?? 'block') as ImageLayout) || 'block'

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const img = imgRef.current
    if (!img) return
    const rect = img.getBoundingClientRect()
    const container = img.closest('.tiptap') as HTMLElement | null
    const containerW = container?.clientWidth ?? window.innerWidth
    const startX = e.clientX
    const startW = rect.width
    const move = (ev: MouseEvent) => {
      // Por delta a partir do tamanho inicial: funciona igual em qualquer
      // layout (inclusive float-right, onde a borda esquerda é a móvel).
      const pct = Math.min(100, Math.max(12, ((startW + (ev.clientX - startX)) / containerW) * 100))
      updateAttributes({ width: Math.round(pct) })
    }
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  const copyToClipboard = async (ev: React.MouseEvent) => {
    ev.preventDefault()
    ev.stopPropagation()
    try {
      const blob = await (await fetch(src)).blob()
      await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })])
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch { /* clipboard indisponível (permissão) */ }
  }

  const barBtn = 'flex h-[22px] w-[22px] items-center justify-center rounded-md text-white/85 transition hover:bg-white/20'
  const barActive = layout !== undefined

  return (
    <NodeViewWrapper
      className={`image-node group layout-${layout} ${selected ? 'is-selected' : ''}`}
      data-layout={layout}
      style={layout === 'float' || layout === 'float-right' ? { width: `${width}%` } : undefined}
    >
      <div className="image-inner">
        <img
          ref={imgRef}
          src={src}
          alt="Imagem da nota"
          draggable={false}
          style={{ width: layout === 'float' || layout === 'float-right' || layout === 'full' ? '100%' : `${width}%` }}
        />
        <div className="image-toolbar" contentEditable={false} onMouseDown={(e) => e.stopPropagation()}>
          <button type="button" title="Linha própria (centrada)" aria-pressed={layout === 'block'} onClick={() => updateAttributes({ layout: 'block' })} className={`${barBtn} ${layout === 'block' ? 'bg-white/25 text-white' : ''}`}><AlignCenter size={12} /></button>
          <button type="button" title="Texto ao redor à direita (imagem à esquerda)" aria-pressed={layout === 'float'} onClick={() => updateAttributes({ layout: 'float' })} className={`${barBtn} ${layout === 'float' ? 'bg-white/25 text-white' : ''}`}><WrapText size={12} /></button>
          <button type="button" title="Texto ao redor à esquerda (imagem à direita)" aria-pressed={layout === 'float-right'} onClick={() => updateAttributes({ layout: 'float-right' })} className={`${barBtn} ${layout === 'float-right' ? 'bg-white/25 text-white' : ''}`}><AlignRight size={12} /></button>
          <button type="button" title="Linha toda (100%)" aria-pressed={layout === 'full'} onClick={() => updateAttributes({ layout: 'full' })} className={`${barBtn} ${layout === 'full' ? 'bg-white/25 text-white' : ''}`}><Maximize2 size={12} /></button>
          <span className="mx-0.5 h-4 w-px bg-white/25" />
          <button type="button" title="Copiar imagem" onMouseDown={copyToClipboard} className={barBtn}>{copied ? <Check size={12} /> : <Copy size={12} />}</button>
          <a title="Baixar imagem" href={node.attrs.src} download={`${node.attrs.label || 'imagem'}.${/^data:image\/(\w+)/.exec(node.attrs.src)?.[1] ?? 'png'}`} className={barBtn}>⤓</a>
          <button type="button" title="Remover imagem" onClick={() => deleteNode()} className={`${barBtn} hover:bg-red-500/70`}><Trash2 size={12} /></button>
          {barActive && <span className="hidden">{width}%</span>}
        </div>
        <div className="image-resize-se" contentEditable={false} title="Arraste para redimensionar" onMouseDown={startResize} />
      </div>
    </NodeViewWrapper>
  )
}

export const ImageBlock = Node.create({
  name: 'imageBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: '' },
      width: { default: 85 },
      layout: { default: 'block' },
      // Endereço de origem (caminho no PC ou link): é o que o backup guarda
      // no lugar da imagem, para recuperar pelo endereço ao restaurar.
      sourcePath: { default: '' },
    }
  },

  parseHTML() {
    return [{
      tag: 'div[data-note-image]',
      getAttrs: (el: HTMLElement) => ({
        src: el.querySelector('img')?.getAttribute('src') ?? '',
        width: Number(el.getAttribute('data-width') ?? 85),
        layout: el.getAttribute('data-layout') ?? 'block',
        sourcePath: el.getAttribute('data-source-path') ?? '',
      }),
    }, {
      // <img> solto (colado/arrastado da web ou de outro editor) vira bloco
      // em vez de sumir: a imagem nunca é descartada silenciosamente.
      tag: 'img',
      getAttrs: (el: HTMLElement) => {
        const src = el.getAttribute('src') ?? ''
        return {
          src,
          width: 85,
          layout: 'block',
          sourcePath: /^https?:\/\//i.test(src) ? src : '',
        }
      },
    }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['div', { 'data-note-image': '', 'data-width': String(node.attrs.width ?? 85), 'data-layout': String(node.attrs.layout ?? 'block'), ...(node.attrs.sourcePath ? { 'data-source-path': String(node.attrs.sourcePath) } : {}), ...HTMLAttributes },
      ['img', { src: node.attrs.src ?? '', alt: 'Imagem da nota' }]]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageView)
  },

  addCommands() {
    return {
      insertImageBlock:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { width: 85, layout: 'block', ...attrs } }),
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('imagePasteDrop'),
        props: {
          handlePaste(view, event) {
            const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
            if (!files.length) return false
            files.forEach((f, i) => insertImageAt(view, view.state.selection.from + i, f))
            return true
          },
          handleDrop(view, event) {
            const files = [...(event.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'))
            if (files.length) {
              // No Tauri, arquivos do SO chegam pelo drop nativo (nativeDrop.ts) — engole o
              // evento HTML5 aqui para não inserir a imagem duas vezes. Na web, insere direto.
              if (isTauri) return true
              const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.selection.from
              void insertFilesAt(view, pos, files)
              return true
            }
            // Arquivos/pastas do Windows chegam pelo evento nativo do Tauri (src/lib/nativeDrop.ts);
            // o drop HTML5 não expõe o caminho real (File.path undefined no WebView2).
            // Arraste de imagem vindo do navegador (sem arquivo): usa a URL.
            const dt = event.dataTransfer
            if (!dt) return false
            const uriLine = [dt.getData('text/uri-list'), dt.getData('text/plain')]
              .join('\n').split(/\r?\n/).map((s) => s.trim()).find((s) => /^https?:\/\//i.test(s))
            const htmlSrc = dt.getData('text/html').match(/<img[^>]+src=["']([^"']+)["']/i)?.[1]
            const src = uriLine ?? (htmlSrc && /^https?:\/\//i.test(htmlSrc) ? htmlSrc : undefined)
            if (!src) return false
            const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.selection.from
            insertImageSrcAt(view, pos, src)
            return true
          },
        },
      }),
    ]
  },
})
