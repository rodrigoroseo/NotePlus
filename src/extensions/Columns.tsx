import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper, NodeViewContent, type ReactNodeViewProps } from '@tiptap/react'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    columns: {
      insertColumns: () => ReturnType
    }
  }
}

// Coluna com nodeview vanilla (sem React): o ProseMirror anexa o dom dela
// DIRETAMENTE no contentDOM do pai (`columns`). Com ReactNodeViewRenderer
// aninhado, o TipTap envolve os filhos num único <div> intermediário e o
// grid/flex do pai só enxerga esse div — as colunas empilhavam em vez de
// ficarem lado a lado.
export const Column = Node.create({
  name: 'column',
  group: 'block',
  content: 'block+',
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-column]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-column': '', ...HTMLAttributes }, 0]
  },

  addNodeView() {
    return () => {
      const dom = document.createElement('div')
      dom.className = 'np-column'
      dom.setAttribute('data-column', '')
      const contentDOM = document.createElement('div')
      contentDOM.className = 'np-column-content'
      dom.appendChild(contentDOM)
      return { dom, contentDOM }
    }
  },
})

function ColumnsView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const left = Math.min(85, Math.max(15, Number(node.attrs.leftWidth ?? 50)))

  const onHandleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    const wrap = (e.currentTarget.parentElement as HTMLElement | null)?.closest('.np-columns') as HTMLElement | null
    if (!wrap) return
    const rect = wrap.getBoundingClientRect()
    const move = (ev: MouseEvent) => {
      const pct = Math.min(85, Math.max(15, ((ev.clientX - rect.left) / rect.width) * 100))
      updateAttributes({ leftWidth: Math.round(pct) })
    }
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  return (
    <NodeViewWrapper
      data-columns=""
      className={`np-columns ${selected ? 'is-selected' : ''}`}
      style={{ '--split': `${left}%` } as React.CSSProperties}
    >
      <NodeViewContent className="np-columns-inner" />
      <div
        className="np-columns-handle"
        contentEditable={false}
        title="Divisória vertical: arraste para empurrar o texto dos dois lados · Ctrl+Enter sai das colunas"
        onMouseDown={onHandleMouseDown}
      >
        <span className="np-columns-line" />
        <span className="np-columns-grip" aria-hidden><i /><i /><i /></span>
      </div>
    </NodeViewWrapper>
  )
}

const col = (text: string) => ({
  type: 'column',
  content: [{ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) }],
})

export const Columns = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column column',
  defining: true,

  addAttributes() {
    return {
      leftWidth: {
        default: 50,
        parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-left-width') ?? 50),
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-left-width': String(attrs.leftWidth ?? 50) }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-columns]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-columns': '', ...HTMLAttributes }, 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ColumnsView)
  },

  addCommands() {
    return {
      insertColumns:
        () =>
        ({ editor, state }) => {
          const { from, to, empty } = state.selection
          if (!empty) {
            // Texto já escrito vira a coluna esquerda; cursor livre na direita.
            const text = state.doc.textBetween(from, to, '\n').trim()
            return editor
              .chain()
              .deleteRange({ from, to })
              .insertContent({
                type: this.name,
                attrs: { leftWidth: 50 },
                content: [col(text), col('')],
              })
              .run()
          }
          return editor.commands.insertContent({
            type: this.name,
            attrs: { leftWidth: 50 },
            content: [col('Esquerda'), col('Direita')],
          })
        },
    }
  },

  addKeyboardShortcuts() {
    return {
      // Ctrl+Enter dentro das colunas: cria parágrafo em largura total logo abaixo e move o cursor para ele.
      'Mod-Enter': ({ editor }) => {
        const { state } = editor
        const $from = state.selection.$from
        for (let d = $from.depth; d >= 0; d--) {
          if ($from.node(d).type.name === 'columns') {
            const end = $from.before(d) + $from.node(d).nodeSize
            editor.chain().focus().insertContentAt(end, { type: 'paragraph' }).setTextSelection(end + 1).run()
            return true
          }
        }
        return false
      },
    }
  },
})
