import { availableMonitors, cursorPosition, currentMonitor, getCurrentWindow, PhysicalPosition } from '@tauri-apps/api/window'
import { readUi } from './sticky'

/** Gaveta na borda: empurre a janela para fora da tela; sobra uma aba de 6 px que abre ao encostar o mouse. */
type Side = 'left' | 'right' | 'top' | 'bottom'
const TAB = 6

export function installEdgeDock(): () => void {
  const win = getCurrentWindow()
  let side: Side | null = null
  let shown = true
  let moving = false // ignora os eventos gerados pela própria animação
  let wasOnTop = false
  let away = 0
  let settle = 0
  let stopped = false
  const glow = document.createElement('div')

  async function geometry() {
    const [monitor, pos, size, minimized] = await Promise.all([currentMonitor(), win.outerPosition(), win.outerSize(), win.isMinimized()])
    // O Windows "estaciona" janelas minimizadas em -32000: isso não é um arraste.
    if (!monitor || minimized || pos.x <= -30000 || pos.y <= -30000) return null
    const m = monitor.position
    return { pos, size, left: m.x, top: m.y, right: m.x + monitor.size.width, bottom: m.y + monitor.size.height }
  }

  async function slide(open: boolean, instant = false) {
    const g = await geometry()
    if (!g || !side) return
    const tab = Math.round(TAB * window.devicePixelRatio)
    let { x, y } = g.pos
    if (side === 'left') x = open ? g.left : g.left - g.size.width + tab
    if (side === 'right') x = open ? g.right - g.size.width : g.right - tab
    if (side === 'top') y = open ? g.top : g.top - g.size.height + tab
    if (side === 'bottom') y = open ? g.bottom - g.size.height : g.bottom - tab
    moving = true
    shown = open
    glow.style.display = open ? 'none' : 'block'
    const from = g.pos
    for (let i = instant ? 8 : 1; i <= 8; i++) {
      const t = 1 - (1 - i / 8) ** 3
      await win.setPosition(new PhysicalPosition(Math.round(from.x + (x - from.x) * t), Math.round(from.y + (y - from.y) * t)))
      await new Promise((r) => setTimeout(r, 16))
    }
    window.setTimeout(() => { moving = false }, 150)
  }

  async function onSettled() {
    const g = await geometry()
    if (!g || (await win.isMaximized())) return
    // Encaixa só quando metade da janela atravessa a borda.
    const cx = g.pos.x + g.size.width / 2
    const cy = g.pos.y + g.size.height / 2
    const next: Side | null = !readUi('dock', true) ? null
      : cx <= g.left ? 'left'
      : cx >= g.right ? 'right'
      : cy <= g.top ? 'top'
      : cy >= g.bottom ? 'bottom'
      : null
    if (next) {
      if (!side) wasOnTop = await win.isAlwaysOnTop()
      side = next
      await win.setAlwaysOnTop(true)
      // A aba luminosa fica no lado da janela que continua visível.
      const edge = { left: 'right:0;top:0;bottom:0;width', right: 'left:0;top:0;bottom:0;width', top: 'bottom:0;left:0;right:0;height', bottom: 'top:0;left:0;right:0;height' }[next]
      glow.style.cssText = `position:fixed;z-index:9999;${edge}:${TAB}px;background:#3b82f6;box-shadow:0 0 8px #60a5fa;display:none`
      await slide(false)
    } else if (side) {
      side = null
      glow.style.display = 'none'
      await win.setAlwaysOnTop(wasOnTop)
    }
  }

  /** Resgate: se quase nada da janela está em algum monitor (ex.: fechada com a gaveta recolhida), centraliza. */
  async function rescue() {
    if (side || (await win.isMinimized())) return
    const [monitors, p, s] = await Promise.all([availableMonitors(), win.outerPosition(), win.outerSize()])
    const visible = monitors.some(({ position: m, size: d }) =>
      Math.min(p.x + s.width, m.x + d.width) - Math.max(p.x, m.x) >= 100 &&
      Math.min(p.y + s.height, m.y + d.height) - Math.max(p.y, m.y) >= 100)
    if (!visible) await win.center()
  }
  const rescueTimers = [1500, 4000].map((ms) => window.setTimeout(() => void rescue(), ms))

  const unlisten = win.onMoved(() => {
    if (moving) return
    window.clearTimeout(settle)
    settle = window.setTimeout(() => void onSettled(), 400)
  })

  // Clicou fora: recolhe na hora.
  const unfocus = win.onFocusChanged(({ payload: focused }) => {
    if (!focused && side && shown) void slide(false, true)
  })

  const poll = window.setInterval(() => {
    if (!side || moving || stopped) return
    void Promise.all([cursorPosition(), geometry()]).then(([c, g]) => {
      if (!g || !side || moving) return
      const inside = c.x >= g.pos.x - 2 && c.x <= g.pos.x + g.size.width + 2 && c.y >= g.pos.y - 2 && c.y <= g.pos.y + g.size.height + 2
      if (inside) { away = 0; if (!shown) void slide(true) }
      else if (shown && ++away >= 5) { away = 0; void slide(false) }
    })
  }, 120)

  document.body.append(glow)
  return () => {
    stopped = true
    window.clearInterval(poll)
    window.clearTimeout(settle)
    rescueTimers.forEach((t) => window.clearTimeout(t))
    glow.remove()
    void unlisten.then((f) => f())
    void unfocus.then((f) => f())
  }
}
