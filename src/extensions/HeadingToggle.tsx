import { Heading } from '@tiptap/extension-heading'
import { ReactNodeViewRenderer, NodeViewWrapper, NodeViewContent, type ReactNodeViewProps } from '@tiptap/react'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { ChevronRight } from 'lucide-react'

function HeadingView({ node, updateAttributes, selected }: ReactNodeViewProps) {
  const level = Number(node.attrs.level ?? 2)
  const collapsed = Boolean(node.attrs.collapsed)
  return (
    <NodeViewWrapper data-level={level} className={`heading-row ${selected ? 'is-selected' : ''}`}>
      <button
        type="button"
        contentEditable={false}
        title={collapsed ? 'Expandir seção' : 'Recolher seção (esconde o que está abaixo)'}
        onMouseDown={(e) => { e.preventDefault(); e.stopPropagation() }}
        onClick={() => updateAttributes({ collapsed: !collapsed })}
        className="heading-chevron"
      >
        <ChevronRight size={15} className="transition-transform duration-150" style={{ transform: collapsed ? 'none' : 'rotate(90deg)' }} />
      </button>
      <NodeViewContent className="heading-content" />
    </NodeViewWrapper>
  )
}

const collapsePluginKey = new PluginKey('headingCollapse')

export const HeadingToggle = Heading.extend({
  addAttributes() {
    const parent = ((this as any).parent?.() ?? {}) as Record<string, unknown>
    return {
      ...parent,
      collapsed: {
        default: false,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-collapsed') === 'true',
        renderHTML: (attrs: Record<string, unknown>) => ({ 'data-collapsed': String(Boolean(attrs.collapsed)) }),
      },
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(HeadingView)
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: collapsePluginKey,
        props: {
          decorations(state) {
            const decos: Decoration[] = []
            let hiddenLevel = 0
            state.doc.forEach((node, pos) => {
              if (node.type.name === 'heading') {
                const lvl = Number(node.attrs.level ?? 2)
                if (hiddenLevel && lvl <= hiddenLevel) hiddenLevel = 0
                if (node.attrs.collapsed) hiddenLevel = lvl
              } else if (hiddenLevel) {
                decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'collapsed-hidden' }))
              }
            })
            return DecorationSet.create(state.doc, decos)
          },
        },
      }),
    ]
  },
})
