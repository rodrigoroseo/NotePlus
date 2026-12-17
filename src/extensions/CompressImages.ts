import { Extension, type Editor } from '@tiptap/core'

/** Imagens embutidas grandes viram WebP (máx. 1920 px), só quando isso de fato reduz o tamanho. */
const done = new Set<string>()
const MIN = 150_000

async function shrink(src: string): Promise<string> {
  const img = new Image()
  img.src = src
  await img.decode()
  const scale = Math.min(1, 1920 / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  const out = canvas.toDataURL('image/webp', 0.85)
  return out.length < src.length * 0.9 ? out : src
}

function scan(editor: Editor) {
  editor.state.doc.descendants((node) => {
    const src = node.type.name === 'imageBlock' ? String(node.attrs.src ?? '') : ''
    // GIF (animação) e SVG ficam como estão.
    if (src.length < MIN || !/^data:image\/(png|jpe?g|bmp);/.test(src) || done.has(src)) return
    done.add(src)
    void shrink(src).then((small) => {
      if (small === src || editor.isDestroyed) return
      editor.commands.command(({ tr, state }) => {
        state.doc.descendants((n, pos) => {
          if (n.type.name === 'imageBlock' && n.attrs.src === src) tr.setNodeMarkup(pos, undefined, { ...n.attrs, src: small })
        })
        tr.setMeta('addToHistory', false)
        return true
      })
    }).catch(() => { /* imagem ilegível: mantém a original */ })
  })
}

export const CompressImages = Extension.create({
  name: 'compressImages',
  onCreate() { scan(this.editor) },
  onUpdate() { scan(this.editor) },
})
