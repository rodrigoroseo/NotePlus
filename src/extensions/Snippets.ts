import { Extension, Node, type Editor } from '@tiptap/core'
import { invoke } from '@tauri-apps/api/core'

/**
 * Snippets: `;;nome` + espaço/Tab expande.
 * `;;add nome=texto` + Enter cria (use \n para quebrar linha), `;;del nome` apaga, `;;list` + Enter lista.
 * `/watch C:\caminho\app.log` + Enter cria o monitor de arquivo.
 */
const KEY = 'noteplus.snippets'
const DEFAULTS: Record<string, string> = {
  try: 'try {\n  \n} catch (error) {\n  console.error(error)\n}',
  fetch: "const res = await fetch(url)\nif (!res.ok) throw new Error(`HTTP ${res.status}`)\nconst data = await res.json()",
  lorem: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
}

function load(): Record<string, string> {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return { ...DEFAULTS } }
}
function store(all: Record<string, string>) {
  try { localStorage.setItem(KEY, JSON.stringify(all)) } catch { alert('Sem espaço para salvar o snippet.') }
}

/** Texto do bloco atual até o cursor. */
function before(editor: Editor) {
  const { $from, empty } = editor.state.selection
  if (!empty) return null
  return { text: $from.parent.textBetween(0, $from.parentOffset, '\n', '\n'), end: $from.pos, inCode: !!$from.parent.type.spec.code }
}

function replace(editor: Editor, from: number, to: number, value: string, inCode: boolean) {
  if (inCode) return editor.commands.command(({ tr }) => { tr.insertText(value, from, to); return true })
  const content = value.split('\n').flatMap((line, i) => [
    ...(i ? [{ type: 'hardBreak' }] : []),
    ...(line ? [{ type: 'text', text: line }] : []),
  ])
  return editor.chain().deleteRange({ from, to }).insertContent(content).run()
}

function expand(editor: Editor) {
  const ctx = before(editor)
  const m = ctx?.text.match(/;;([\w-]+)$/)
  if (!ctx || !m) return false
  const value = load()[m[1]]
  return value !== undefined && replace(editor, ctx.end - m[0].length, ctx.end, value, ctx.inCode)
}

function command(editor: Editor) {
  const ctx = before(editor)
  if (!ctx) return false
  const line = ctx.text.split('\n').pop()!
  const from = ctx.end - line.length
  let m: RegExpMatchArray | null
  if ((m = line.match(/^;;add ([\w-]+)=(.+)$/))) {
    store({ ...load(), [m[1]]: m[2].replace(/\\n/g, '\n') })
    return replace(editor, from, ctx.end, `Snippet ;;${m[1]} salvo.`, ctx.inCode)
  }
  if ((m = line.match(/^;;del ([\w-]+)$/))) {
    const all = load()
    delete all[m[1]]
    store(all)
    return replace(editor, from, ctx.end, `Snippet ;;${m[1]} apagado.`, ctx.inCode)
  }
  if (line === ';;list') {
    return replace(editor, from, ctx.end, Object.keys(load()).map((k) => `;;${k}`).join('\n'), ctx.inCode)
  }
  if (!ctx.inCode && (m = line.match(/^\/watch\s+"?(.+?)"?$/))) {
    return editor.chain().deleteRange({ from, to: ctx.end }).insertContent({ type: 'watchBlock', attrs: { path: m[1] } }).run()
  }
  return false
}

export const Snippets = Extension.create({
  name: 'snippets',
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Space: () => { if (expand(this.editor)) this.editor.commands.insertContent(' '); else return false; return true },
      Tab: () => expand(this.editor),
      Enter: () => command(this.editor),
    }
  },
})

/** Tab indenta, Shift+Tab desfaz. Prioridade baixa: listas, tabelas e snippets tratam o Tab antes. */
export const Indent = Extension.create({
  name: 'indent',
  priority: 20,
  addKeyboardShortcuts() {
    // Fora de código usa espaços largos: um tab no início viraria bloco de código ao reabrir o .md.
    const unit = () => (this.editor.state.selection.$from.parent.type.spec.code ? '  ' : '\u2003\u2003')
    /** Inícios das linhas tocadas pela seleção. */
    const lineStarts = () => {
      const { from, to } = this.editor.state.selection
      const starts: number[] = []
      this.editor.state.doc.nodesBetween(from, to, (node, pos) => {
        if (!node.isTextblock) return true
        let start = pos + 1
        const lines = node.textBetween(0, node.content.size, '\n', '\n').split('\n')
        for (const line of lines) {
          const end = start + line.length
          if (end >= from && start <= to) starts.push(start)
          start = end + 1
        }
        return false
      })
      return starts
    }
    return {
      Tab: () => {
        if (this.editor.isActive('listItem') || this.editor.isActive('taskItem')) return true
        const text = unit()
        return this.editor.commands.command(({ tr, state }) => {
          if (state.selection.empty) tr.insertText(text)
          else lineStarts().reverse().forEach((p) => tr.insertText(text, p))
          return true
        })
      },
      'Shift-Tab': () => {
        const text = unit()
        return this.editor.commands.command(({ tr }) => {
          lineStarts().reverse().forEach((p) => {
            if (tr.doc.textBetween(p, Math.min(p + text.length, tr.doc.content.size)) === text) tr.delete(p, p + text.length)
          })
          return true
        })
      },
    }
  },
})

/** Últimas linhas de um .log/.txt, relidas a cada segundo. */
export const WatchBlock = Node.create({
  name: 'watchBlock',
  group: 'block',
  atom: true,
  addAttributes() {
    return { path: { default: '', parseHTML: (e) => e.getAttribute('data-np-watch'), renderHTML: (a) => ({ 'data-np-watch': a.path }) } }
  },
  parseHTML: () => [{ tag: 'div[data-np-watch]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', HTMLAttributes, node.attrs.path],
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const path: string = node.attrs.path
      const dom = document.createElement('div')
      dom.contentEditable = 'false'
      dom.className = 'my-2 rounded-lg border border-blue-500/30 p-2 text-xs'
      const head = document.createElement('div')
      head.className = 'flex items-center gap-2'
      const title = document.createElement('span')
      title.className = 'min-w-0 flex-1 truncate font-medium'
      title.title = path
      title.textContent = `👁 ${path.split(/[\\/]/).pop()}`
      const close = document.createElement('button')
      close.type = 'button'
      close.textContent = '✕'
      close.onclick = () => {
        const pos = getPos()
        if (typeof pos === 'number') editor.commands.deleteRange({ from: pos, to: pos + node.nodeSize })
      }
      const out = document.createElement('pre')
      out.style.cssText = 'max-height:12rem;overflow:auto;white-space:pre-wrap;word-break:break-all;margin:4px 0 0'
      head.append(title, close)
      dom.append(head, out)

      let busy = false
      const tick = async () => {
        if (busy || document.hidden) return
        busy = true
        let text: string
        try {
          text = (await invoke<string>('file_read', { path })).trimEnd().split('\n').slice(-12).join('\n') || '(vazio)'
        } catch (e) {
          text = `Não foi possível ler: ${String(e)}`
        }
        if (out.textContent !== text) { out.textContent = text; out.scrollTop = out.scrollHeight }
        busy = false
      }
      void tick()
      const timer = window.setInterval(() => void tick(), 1000)
      return { dom, stopEvent: () => true, ignoreMutation: () => true, destroy: () => window.clearInterval(timer) }
    }
  },
})
