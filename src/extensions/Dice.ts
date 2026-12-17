import { Extension, Node, type Editor } from '@tiptap/core'

/** `!dado`, `!moeda`, `!escolher A, B, C` e `!cor`, seguidos de Enter. */
function draw(options: string): string {
  const rolls = options.match(/^(\d{1,3})d(\d{1,4})$/i)
  if (rolls) {
    const [count, faces] = [Math.max(1, Number(rolls[1])), Math.max(2, Number(rolls[2]))]
    const values = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * faces))
    return count === 1 ? String(values[0]) : `${values.join(' + ')} = ${values.reduce((a, b) => a + b, 0)}`
  }
  const list = options === 'dado' ? ['1', '2', '3', '4', '5', '6']
    : options === 'moeda' ? ['Cara', 'Coroa']
    : options.split(',').map((s) => s.trim()).filter(Boolean)
  return list[Math.floor(Math.random() * list.length)] ?? ''
}

const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)]
const digit = () => Math.floor(Math.random() * 10)
const person = () => `${pick(['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Felipe', 'Gabriela', 'Heitor'])} ${pick(['Silva', 'Souza', 'Oliveira', 'Santos', 'Lima', 'Pereira', 'Costa', 'Almeida'])}`
const email = (name = person()) => `${name.toLowerCase().replace(' ', '.')}${digit()}${digit()}@example.com`

/** CPF fictício com dígitos verificadores válidos, só para testes. */
function cpf() {
  const n = Array.from({ length: 9 }, digit)
  for (let k = 0; k < 2; k++) {
    const rest = (n.reduce((sum, d, i) => sum + d * (n.length + 1 - i), 0) * 10) % 11
    n.push(rest % 10)
  }
  return n.join('').replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
}

const INSERTS: Record<string, () => string> = {
  agora: () => {
    const d = new Date()
    const two = (v: number) => String(v).padStart(2, '0')
    return `[${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}]`
  },
  cpf,
  nome: person,
  email: () => email(),
  json: () => { const name = person(); return JSON.stringify({ id: 1 + digit(), nome: name, email: email(name), cpf: cpf(), ativo: true }) },
}

function insertMock(editor: Editor) {
  const { $from, empty } = editor.state.selection
  const m = empty && $from.parent.textBetween(0, $from.parentOffset, '\n', '\n').match(/!(agora|cpf|nome|email|json)$/i)
  if (!m) return false
  const value = INSERTS[m[1].toLowerCase()]()
  return editor.commands.command(({ tr }) => { tr.insertText(`${value} `, $from.pos - m[0].length, $from.pos); return true })
}

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> }

export const Dice = Node.create({
  name: 'dice',
  group: 'inline',
  inline: true,
  atom: true,
  priority: 1000,
  addAttributes() {
    return {
      options: { default: 'dado', parseHTML: (e) => e.getAttribute('data-np-dice'), renderHTML: (a) => ({ 'data-np-dice': a.options }) },
      result: { default: '', parseHTML: (e) => e.textContent, renderHTML: () => ({}) },
    }
  },
  parseHTML: () => [{ tag: 'span[data-np-dice]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', HTMLAttributes, node.attrs.result],
  renderText: ({ node }) => node.attrs.result,
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let current = node
      const dom = document.createElement('button')
      dom.type = 'button'
      dom.contentEditable = 'false'
      dom.className = 'mx-0.5 rounded-full border border-blue-500/40 px-2 text-[0.9em] hover:bg-blue-500/15'
      const paint = () => { dom.textContent = `🎲 ${current.attrs.result}`; dom.title = `${current.attrs.options} · clique para sortear de novo` }
      dom.onclick = () => {
        const pos = getPos()
        if (typeof pos !== 'number') return
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, result: draw(current.attrs.options) }))
      }
      paint()
      return {
        dom,
        update: (next) => { if (next.type !== current.type) return false; current = next; paint(); return true },
        stopEvent: () => true,
        ignoreMutation: () => true,
      }
    }
  },
  addExtensions() {
    return [Extension.create({
      name: 'bangCommands',
      priority: 1000,
      addKeyboardShortcuts() {
        return {
          Tab: () => insertMock(this.editor),
          Enter: () => {
            if (insertMock(this.editor)) return true
            const { $from, empty } = this.editor.state.selection
            if (!empty || $from.parent.type.spec.code) return false
            const text = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n')
            const m = text.match(/!(dado|moeda|cor|\d{1,3}d\d{1,4}|escolher\s+([^!\n]+))$/i)
            if (!m) return false
            const range = { from: $from.pos - m[0].length, to: $from.pos }
            const editor = this.editor
            if (m[1].toLowerCase() === 'cor') {
              const Picker = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper
              if (!Picker) return false
              editor.commands.deleteRange(range)
              void new Picker().open()
                .then(({ sRGBHex }) => { editor.chain().focus().insertContent(`${sRGBHex.toUpperCase()} `).run() })
                .catch(() => { /* Esc cancela */ })
              return true
            }
            const options = m[2]?.trim() ?? m[1].toLowerCase()
            return editor.chain().deleteRange(range).insertContent({ type: 'dice', attrs: { options, result: draw(options) } }).run()
          },
        }
      },
    })]
  },
})
