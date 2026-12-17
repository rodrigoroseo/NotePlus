/** Alt + mouse sobre uma palavra: liga com curvas todas as menções visíveis dela nas notas. */
const WORD = /[\p{L}\p{N}_#-]/u

function wordAt(x: number, y: number): string {
  const range = document.caretRangeFromPoint(x, y)
  const node = range?.startContainer
  if (!range || node?.nodeType !== Node.TEXT_NODE || !node.parentElement?.closest('.ProseMirror')) return ''
  const text = node.textContent ?? ''
  let a = range.startOffset
  let b = a
  while (a > 0 && WORD.test(text[a - 1])) a--
  while (b < text.length && WORD.test(text[b])) b++
  return text.slice(a, b)
}

function mentions(word: string): DOMRect[] {
  const found: DOMRect[] = []
  const target = word.toLocaleLowerCase()
  for (const root of document.querySelectorAll('.ProseMirror')) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node && found.length < 40; node = walker.nextNode()) {
      const text = (node.textContent ?? '').toLocaleLowerCase()
      for (let i = text.indexOf(target); i >= 0; i = text.indexOf(target, i + target.length)) {
        if (WORD.test(text[i - 1] ?? '') || WORD.test(text[i + target.length] ?? '')) continue
        const range = document.createRange()
        range.setStart(node, i)
        range.setEnd(node, i + target.length)
        const r = range.getBoundingClientRect()
        if (r.width && r.bottom > 0 && r.top < innerHeight) found.push(r)
      }
    }
  }
  return found
}

export function installAltLinks(): () => void {
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9998'
  let x = 0
  let y = 0
  let last = ''
  const clear = () => { svg.remove(); svg.replaceChildren(); last = '' }
  const add = (tag: string, attrs: Record<string, string | number>) => {
    const e = document.createElementNS(NS, tag)
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
    svg.append(e)
  }
  const draw = () => {
    const word = wordAt(x, y)
    if (word === last) return
    clear()
    last = word
    if (word.length < 2) return
    const rects = mentions(word)
    rects.forEach((r, i) => {
      add('rect', { x: r.left - 2, y: r.top, width: r.width + 4, height: r.height, rx: 4, fill: 'rgba(59,130,246,.18)' })
      const p = rects[i - 1]
      if (!p) return
      const [x1, y1, x2, y2] = [p.left + p.width / 2, p.bottom, r.left + r.width / 2, r.top]
      const bend = Math.max(24, Math.abs(y2 - y1) / 2)
      add('path', { d: `M${x1} ${y1} C${x1 + bend} ${y1 + bend / 2}, ${x2 + bend} ${y2 - bend / 2}, ${x2} ${y2}`, fill: 'none', stroke: '#3b82f6', 'stroke-width': 1.5, opacity: 0.7 })
    })
    document.body.append(svg)
  }
  const move = (e: MouseEvent) => {
    x = e.clientX
    y = e.clientY
    if (e.altKey && !e.ctrlKey) draw()
    else if (last) clear()
  }
  const down = (e: KeyboardEvent) => { if (e.key === 'Alt') draw() }
  const up = (e: KeyboardEvent) => { if (e.key === 'Alt') { e.preventDefault(); clear() } }
  addEventListener('mousemove', move)
  addEventListener('keydown', down)
  addEventListener('keyup', up)
  addEventListener('blur', clear)
  addEventListener('scroll', clear, true)
  return () => {
    clear()
    removeEventListener('mousemove', move)
    removeEventListener('keydown', down)
    removeEventListener('keyup', up)
    removeEventListener('blur', clear)
    removeEventListener('scroll', clear, true)
  }
}
