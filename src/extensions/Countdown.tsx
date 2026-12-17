import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { countdownTextFor, daysBetween } from '../lib/serialize'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    countdown: {
      insertCountdown: (attrs?: { label?: string; date?: string }) => ReturnType
    }
  }
}

function todayPlus(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

function CountdownView({ node, updateAttributes, selected, deleteNode, editor }: ReactNodeViewProps) {
  const label = String(node.attrs.label ?? 'Prazo')
  const date = String(node.attrs.date ?? '')
  const [draft, setDraft] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())

  // A etiqueta se atualiza sozinha quando o dia vira.
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(t)
  }, [])

  const days = daysBetween(date, now)
  const text = countdownTextFor(date, now)
  const overdue = days !== null && days < 0
  const dueToday = days === 0
  const badgeCls = overdue
    ? 'bg-red-500/12 text-red-600 dark:bg-red-500/20 dark:text-red-400'
    : dueToday
      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
      : 'bg-black/[0.06] text-zinc-600 dark:bg-white/10 dark:text-zinc-300'

  return (
    <NodeViewWrapper
      data-countdown=""
      className={`countdown-node group flex flex-wrap items-center gap-2 py-1 pr-1 ${selected ? 'is-selected' : ''}`}
      contentEditable={false}
    >
      <span aria-hidden className="shrink-0 text-[13px]">⏳</span>
      <input
        value={draft ?? label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => { updateAttributes({ label: e.target.value || 'Prazo' }); setDraft(null) }}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
        onMouseDown={(e) => e.stopPropagation()}
        aria-label="Rótulo do prazo"
        className="min-w-[90px] flex-1 bg-transparent text-[13.5px] font-medium outline-none placeholder:opacity-40"
        placeholder="Prazo"
      />
      <input
        type="date"
        value={date}
        onChange={(e) => updateAttributes({ date: e.target.value })}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        aria-label="Data do prazo"
        title="Data do prazo"
        className="shrink-0 rounded-md border border-black/10 bg-transparent px-1.5 py-0.5 text-[12px] outline-none dark:border-white/15 [color-scheme:light] dark:[color-scheme:dark]"
      />
      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeCls}`}>{text}</span>
      {editor.isEditable && (
        <button
          type="button"
          title="Remover contagem regressiva"
          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); deleteNode() }}
          className="shrink-0 rounded p-0.5 opacity-0 transition-opacity hover:bg-black/10 group-hover:opacity-60 dark:hover:bg-white/10"
        >
          <X size={13} />
        </button>
      )}
    </NodeViewWrapper>
  )
}

export const Countdown = Node.create({
  name: 'countdown',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      label: { default: 'Prazo' },
      date: { default: '' },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-countdown]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-countdown': '', ...HTMLAttributes }]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CountdownView)
  },

  addCommands() {
    return {
      insertCountdown:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { label: attrs?.label ?? 'Prazo', date: attrs?.date ?? todayPlus(7) },
          }),
    }
  },
})
