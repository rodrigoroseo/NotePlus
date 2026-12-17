import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import type { Editor } from '@tiptap/core'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    progress: {
      insertProgress: (attrs?: { label?: string; value?: number }) => ReturnType
    }
  }
}

/**
 * Conta as checklists nos taskList irmãos logo abaixo deste progresso.
 * Para no primeiro elemento que não seja taskList. Retorna null se não houver itens.
 */
export function computeLinked(editor: Editor, pos: number | undefined) {
  if (pos == null) return null
  try {
    const $pos = editor.state.doc.resolve(pos)
    const parent = $pos.parent
    const idx = $pos.index()
    let total = 0
    let checked = 0
    for (let i = idx + 1; i < parent.childCount; i++) {
      const child = parent.child(i)
      if (child.type.name !== 'taskList') break
      child.forEach((item) => {
        if (item.type.name === 'taskItem') {
          total++
          if (item.attrs.checked) checked++
        }
      })
    }
    return total > 0 ? { total, checked, value: Math.round((checked / total) * 100) } : null
  } catch {
    return null
  }
}

function ProgressView({ node, updateAttributes, selected, deleteNode, editor, getPos }: ReactNodeViewProps) {
  const manual = Math.min(100, Math.max(0, Number(node.attrs.value ?? 0)))
  const label = String(node.attrs.label ?? 'Progresso')
  const [draft, setDraft] = useState<string | null>(null)
  const [, setTick] = useState(0)

  useEffect(() => {
    const bump = () => setTick((t) => t + 1)
    editor.on('transaction', bump)
    return () => { editor.off('transaction', bump) }
  }, [editor])

  const linked = computeLinked(editor, getPos?.())
  const value = linked ? linked.value : manual
  const fill = { '--fill': `${value}%` } as React.CSSProperties

  return (
    <NodeViewWrapper
      data-progress=""
      className={`progress-node group flex items-center gap-2 py-1 pr-1 ${selected ? 'is-selected' : ''}`}
      contentEditable={false}
    >
      <input
        value={draft ?? label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => { updateAttributes({ label: e.target.value || 'Progresso' }); setDraft(null) }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        }}
        onMouseDown={(e) => e.stopPropagation()}
        aria-label="Rótulo da tarefa"
        className="min-w-0 flex-1 bg-transparent text-[13.5px] font-medium outline-none placeholder:opacity-40"
        placeholder="Progresso"
      />
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        disabled={Boolean(linked)}
        aria-label="Progresso"
        title={linked ? `Vinculado às checklists abaixo: ${linked.checked} de ${linked.total} marcadas` : 'Arraste para ajustar'}
        className={`progress-range w-[92px] shrink-0 sm:w-[128px] ${linked ? 'cursor-not-allowed opacity-80' : ''}`}
        style={fill}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onChange={(e) => updateAttributes({ value: Number(e.target.value) })}
      />
      <span
        className="w-[54px] shrink-0 text-right font-mono text-[11.5px] tabular-nums opacity-70"
        title={linked ? `${linked.checked}/${linked.total} tarefas` : undefined}
      >
        {linked ? `${linked.checked}/${linked.total} ` : ''}{value}%
      </span>
      {editor.isEditable && (
        <button
          type="button"
          title="Remover progresso"
          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); deleteNode() }}
          className="shrink-0 rounded p-0.5 opacity-0 transition-opacity hover:bg-black/10 group-hover:opacity-60 dark:hover:bg-white/10"
        >
          <X size={13} />
        </button>
      )}
    </NodeViewWrapper>
  )
}

export const ProgressSlider = Node.create({
  name: 'progress',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      label: { default: 'Progresso' },
      value: { default: 0 },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-progress]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-progress': '', ...HTMLAttributes }]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ProgressView)
  },

  addCommands() {
    return {
      insertProgress:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { label: attrs?.label ?? 'Progresso', value: attrs?.value ?? 0 },
          }),
    }
  },
})
