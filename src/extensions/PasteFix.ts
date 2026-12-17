import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Fragment, Slice } from '@tiptap/pm/model'
import type { Node as PMNode, Schema } from '@tiptap/pm/model'

/**
 * Colagem fiel: parágrafos nunca se fundem.
 *
 * Causas clássicas da perda de quebra ao colar:
 * 1) Texto plano colado (várias linhas) virava um bloco só.
 *    -> clipboardTextParser divide em parágrafos (\n\n) e quebras (\n simples).
 * 2) HTML de editores que embrulham cada linha em <div> (sem <p>):
 *    o parser do ProseMirror descartava a estrutura e juntava tudo.
 *    -> transformPastedHTML converte <div> de bloco em <p>.
 */

export function plainTextToFragment(schema: Schema, text: string): Fragment {
  const para = schema.nodes.paragraph
  const hardBreak = schema.nodes.hardBreak
  const normalized = text.replace(/\r\n?/g, '\n')
  const blocks = normalized.split(/\n[ \t]*\n+/)
  const nodes: PMNode[] = []
  for (const block of blocks) {
    const trimmed = block.replace(/^\n+/, '').replace(/\n+$/, '')
    if (!trimmed && blocks.length > 1) continue
    const lines = trimmed.split('\n')
    const inline: PMNode[] = []
    lines.forEach((line, i) => {
      if (i > 0 && hardBreak) inline.push(hardBreak.create())
      if (line) inline.push(schema.text(line))
    })
    nodes.push(para.create(null, inline.length ? inline : undefined))
  }
  if (!nodes.length) nodes.push(para.create())
  return Fragment.from(nodes)
}

export const PasteFix = Extension.create({
  name: 'pasteFix',

  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        props: {
          clipboardTextParser(text: string) {
            return new Slice(plainTextToFragment(editor.schema, text), 0, 0)
          },
          transformPastedHTML(html: string) {
            // <div> de bloco vira <p>; divs aninhados vazios viram parágrafos
            // vazios que o parser descarta sem fundir os vizinhos.
            return html
              .replace(/<div\b[^>]*>/gi, '<p>')
              .replace(/<\/div>/gi, '</p>')
              .replace(/(<p>\s*<br\s*\/?>\s*<\/p>\s*)+/gi, '')
          },
          transformPasted(slice: Slice) {
            // Rede de segurança: fatia com um único parágrafo cheio de
            // hardBreaks seguidos (quebras-duplas viraram \n\n) é redividida.
            const doc = slice.content
            const single = doc.childCount === 1 ? doc.firstChild : null
            if (!single || single.type.name !== 'paragraph' || !single.content.size) return slice
            const text = single.textContent
            if (!/\n\n/.test(text)) return slice
            const frag = plainTextToFragment(editor.schema, text)
            return new Slice(frag, 0, 0)
          },
        },
      }),
    ]
  },
})
