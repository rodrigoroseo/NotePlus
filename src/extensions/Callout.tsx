import { useState } from 'react'
import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper, NodeViewContent, type ReactNodeViewProps } from '@tiptap/react'
import { InputRule } from '@tiptap/core'
import { Bug, Lightbulb, TriangleAlert } from 'lucide-react'

export type CalloutKind = 'idea' | 'warn' | 'bug'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      insertCallout: (kind?: CalloutKind, text?: string) => ReturnType
    }
  }
}

const KINDS: { id: CalloutKind; label: string; Icon: typeof Lightbulb }[] = [
  { id: 'idea', label: 'Ideia', Icon: Lightbulb },
  { id: 'warn', label: 'Aviso', Icon: TriangleAlert },
  { id: 'bug', label: 'Bug', Icon: Bug },
]

const KIND_LABEL: Record<string, string> = { idea: 'Ideia', warn: 'Aviso', bug: 'Bug' }

function CalloutTitleInput({ value, placeholder, onCommit }: { value: string; placeholder: string; onCommit: (v: string) => void }) {
  const [local, setLocal] = useState(value)
  const [focused, setFocused] = useState(false)
  if (!focused && local !== value) setLocal(value)
  return (
    <input
      type="text"
      value={local}
      placeholder={placeholder}
      aria-label="Título do destaque"
      title="Clique para editar o título do destaque"
      className="callout-title-input"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(e) => { setLocal(e.target.value); onCommit(e.target.value) }}
    />
  )
}

function CalloutView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const kind = (String(node.attrs.kind ?? 'idea') as CalloutKind) in KIND_LABEL ? String(node.attrs.kind) : 'idea'
  const title = String(node.attrs.title ?? '')
  const defaultLabel = KIND_LABEL[kind]
  return (
    <NodeViewWrapper data-callout="" data-kind={kind} className={`callout callout-${kind} ${selected ? 'is-selected' : ''}`}>
      <div className="callout-kindbar" contentEditable={false}>
        {KINDS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            title={`Destaque: ${label}`}
            aria-pressed={kind === id}
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation() }}
            onClick={() => {
              const prevLabel = KIND_LABEL[kind]
              const nextTitle = !title.trim() || title === prevLabel ? label : title
              updateAttributes({ kind: id, title: nextTitle })
            }}
            className={`callout-dot dot-${id} ${kind === id ? 'is-active' : ''}`}
          >
            <Icon size={10} strokeWidth={2.6} />
          </button>
        ))}
      </div>
      <span className="callout-label" contentEditable={false}>
        <CalloutTitleInput
          value={title}
          placeholder={defaultLabel}
          onCommit={(v) => updateAttributes({ title: v })}
        />
      </span>
      <NodeViewContent className="callout-content" />
    </NodeViewWrapper>
  )
}

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      kind: {
        default: 'idea',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-kind') ?? 'idea',
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-kind': String(attrs.kind ?? 'idea') }),
      },
      title: {
        default: '',
        parseHTML: (el: HTMLElement) => el.getAttribute('data-title') ?? '',
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-title': String(attrs.title ?? '') }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-callout': '', ...HTMLAttributes }, 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView)
  },

  addCommands() {
    return {
      insertCallout:
        (kind = 'idea', text) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { kind, title: KIND_LABEL[kind] ?? 'Ideia' },
            content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : undefined }],
          }),
    }
  },

  addInputRules() {
    const map: Record<string, CalloutKind> = { aviso: 'warn', warn: 'warn', ideia: 'idea', idea: 'idea', bug: 'bug' }
    return [
      new InputRule({
        find: /^>(aviso|warn|ideia|idea|bug)\s$/,
        handler: ({ state, range, match, chain }) => {
          const kind = map[match[1]] ?? 'idea'
          chain().deleteRange(range).insertCallout(kind).run()
          void state
        },
      }),
    ]
  },
})
