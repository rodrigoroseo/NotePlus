import { Node, type Editor } from '@tiptap/core'
import { convertFileSrc, invoke } from '@tauri-apps/api/core'

/** Player de áudio/vídeo. A nota guarda só o caminho do arquivo, nunca o conteúdo. */
export const AUDIO_RE = /\.(mp3|ogg|oga|aac|m4a|opus|weba|flac|alac|wav|aiff?|wma)$/i
export const VIDEO_RE = /\.(mp4|m4v|mkv|mov|avi|wmv|webm|ogv)$/i
export const isMediaPath = (p: string) => AUDIO_RE.test(p) || VIDEO_RE.test(p)

export function insertMedia(editor: Editor, path: string, point?: { x: number; y: number }) {
  const pos = point ? editor.view.posAtCoords({ left: point.x, top: point.y })?.pos : undefined
  const content = { type: 'mediaBlock', attrs: { path } }
  const chain = editor.chain().focus()
  if (pos === undefined) chain.insertContent(content)
  else chain.insertContentAt(pos, content)
  chain.scrollIntoView().run()
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') {
  const e = document.createElement(tag)
  e.className = className
  e.textContent = text
  return e
}

export const MediaBlock = Node.create({
  name: 'mediaBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { path: { default: '', parseHTML: (e) => e.getAttribute('data-np-media'), renderHTML: (a) => ({ 'data-np-media': a.path }) } }
  },
  parseHTML: () => [{ tag: 'div[data-np-media]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', HTMLAttributes, node.attrs.path],
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const path: string = node.attrs.path
      const dom = el('div', 'my-2 rounded-lg border border-blue-500/30 p-2')
      dom.contentEditable = 'false'
      const bar = el('div', 'mb-1 flex items-center gap-2 text-xs')
      const name = el('span', 'min-w-0 flex-1 truncate font-medium', path.split(/[\\/]/).pop())
      name.title = path
      name.dataset.dragHandle = ''

      const media = document.createElement(VIDEO_RE.test(path) ? 'video' : 'audio')
      media.controls = true // play/pause, tempo, duração, barra de progresso e volume nativos
      media.preload = 'metadata'
      media.className = 'w-full rounded-md' + (VIDEO_RE.test(path) ? ' max-h-80 bg-black' : '')
      media.src = convertFileSrc(path)

      const button = (label: string, title: string, run: (b: HTMLButtonElement) => void) => {
        const b = el('button', 'shrink-0 rounded px-1 hover:bg-blue-500/15', label)
        b.type = 'button'
        b.title = title
        b.onclick = () => run(b)
        return b
      }
      const speeds = [1, 1.25, 1.5, 2, 0.75]
      bar.append(
        name,
        button('-10s', 'Voltar 10 segundos', () => { media.currentTime -= 10 }),
        button('+10s', 'Avançar 10 segundos', () => { media.currentTime += 10 }),
        button('1x', 'Velocidade', (b) => {
          media.playbackRate = speeds[(speeds.indexOf(media.playbackRate) + 1) % speeds.length]
          b.textContent = `${media.playbackRate}x`
        }),
        button('⟳', 'Repetir', (b) => { media.loop = !media.loop; b.classList.toggle('bg-blue-500/30', media.loop) }),
        button('↗', 'Abrir no player do Windows', () => void invoke('open_path', { path })),
        button('✕', 'Remover da nota', () => {
          const pos = getPos()
          if (typeof pos === 'number') editor.commands.deleteRange({ from: pos, to: pos + node.nodeSize })
        }),
      )
      const error = el('div', 'mt-1 hidden text-xs text-red-500', 'Não foi possível tocar (arquivo movido ou formato não suportado). Use ↗.')
      media.onerror = () => error.classList.remove('hidden')
      dom.append(bar, media, error)
      return {
        dom,
        stopEvent: (e) => !(e.type.startsWith('drag') || e.target === name),
        ignoreMutation: () => true,
        destroy: () => { media.pause(); media.removeAttribute('src'); media.load() },
      }
    }
  },
})
