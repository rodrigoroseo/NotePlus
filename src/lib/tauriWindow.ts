/** Wrappers seguros: no browser (vite preview) viram no-op; no Tauri usam a API v2. */

export const isTauri =
  typeof window !== 'undefined' &&
  ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)

async function win() {
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  return getCurrentWindow()
}

export async function tauriSetAlwaysOnTop(on: boolean) {
  if (!isTauri) return
  try { await (await win()).setAlwaysOnTop(on) } catch { /* permissão/versão */ }
}

export async function tauriMinimize() {
  if (!isTauri) return
  try { await (await win()).minimize() } catch { /* noop */ }
}

export async function tauriClose() {
  if (!isTauri) return
  try { await (await win()).close() } catch { /* noop */ }
}

export async function tauriStartDrag() {
  if (!isTauri) return
  try { await (await win()).startDragging() } catch { /* noop */ }
}

export async function tauriStartResize(direction: string) {
  if (!isTauri) return
  try {
    await (await win()).startResizeDragging(direction as Parameters<Awaited<ReturnType<typeof win>>['startResizeDragging']>[0])
  } catch { /* noop */ }
}

export async function tauriToggleMaximize(): Promise<boolean | null> {
  if (!isTauri) return null
  try {
    const w = await win()
    await w.toggleMaximize()
    return await w.isMaximized()
  } catch { return null }
}

export async function tauriSetMaximized(on: boolean): Promise<boolean | null> {
  if (!isTauri) return null
  try {
    const w = await win()
    if (on) await w.maximize(); else await w.unmaximize()
    return await w.isMaximized()
  } catch { return null }
}

export async function tauriIsMaximized(): Promise<boolean | null> {
  if (!isTauri) return null
  try { return await (await win()).isMaximized() } catch { return null }
}

export async function tauriOnResized(cb: () => void): Promise<() => void> {
  if (!isTauri) return () => {}
  try {
    const w = await win()
    const un = await w.onResized(() => cb())
    return () => { try { un() } catch { /* noop */ } }
  } catch { return () => {} }
}

export async function tauriSetIgnoreCursorEvents(on: boolean) {
  if (!isTauri) return
  try { await (await win()).setIgnoreCursorEvents(on) } catch { /* noop */ }
}

export async function tauriToggleVisible(): Promise<boolean | null> {
  if (!isTauri) return null
  try {
    const w = await win()
    if (await w.isVisible()) { await w.hide(); return false }
    await w.show()
    await w.setFocus()
    return true
  } catch {
    return null
  }
}

/**
 * Encaixe magnético: ao mover a janela perto das bordas do monitor,
 * alinha a posição exatamente na borda. Retorna a função de limpeza.
 */
export async function startSnapWatcher(): Promise<() => void> {
  if (!isTauri) return () => {}
  const { getCurrentWindow, currentMonitor, PhysicalPosition } = await import('@tauri-apps/api/window')
  const w = getCurrentWindow()
  let snapping = false
  let unlisten: (() => void) | undefined

  const un = await w.onMoved(async ({ payload: pos }) => {
    if (snapping) return
    try {
      // Maximizado: nunca reposicionar — setPosition numa janela maximizada
      // pode restaurá-la (o "vai e volta" do botão maximizar).
      if (await w.isMaximized().catch(() => false)) return
      const mon = await currentMonitor()
      if (!mon) return
      const scale = mon.scaleFactor || 1
      const size = await w.innerSize()
      const thr = Math.round(14 * scale) // ~14px lógicos
      let x = pos.x
      let y = pos.y
      const left = mon.position.x
      const top = mon.position.y
      const right = mon.position.x + mon.size.width
      const bottom = mon.position.y + mon.size.height
      if (Math.abs(pos.x - left) < thr) x = left
      else if (Math.abs(right - (pos.x + size.width)) < thr) x = right - size.width
      if (Math.abs(pos.y - top) < thr) y = top
      else if (Math.abs(bottom - (pos.y + size.height)) < thr) y = bottom - size.height
      if (x !== pos.x || y !== pos.y) {
        snapping = true
        await w.setPosition(new PhysicalPosition(x, y))
        window.setTimeout(() => { snapping = false }, 60)
      }
    } catch { /* monitor indisponível */ }
  })
  unlisten = un
  return () => { try { unlisten?.() } catch { /* noop */ } }
}

const WIN_STATE_KEY = 'noteplus:winState'

/** Só libera o saver depois que a restauração terminou (eventos iniciais viriam com 0,0 e sobrescreveriam o salvo). */
let winStateReady = false

type WinState = { x: number; y: number; w: number; h: number; maximized: boolean }

function readWinState(): WinState | null {
  try {
    const raw = localStorage.getItem(WIN_STATE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as Partial<WinState>
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
    const x = num(p.x)
    const y = num(p.y)
    if (x === null || y === null) return null
    return { x, y, w: num(p.w) ?? 0, h: num(p.h) ?? 0, maximized: p.maximized === true }
  } catch { return null }
}

/**
 * Restaura posição/tamanho/maximizada salvos e só então mostra a janela
 * (o config cria invisível para não piscar na posição padrão). Se o monitor
 * salvo não existir mais, volta para o canto da tela principal.
 */
export async function restoreWindowState() {
  if (!isTauri) return
  const { getCurrentWindow, PhysicalPosition, PhysicalSize, currentMonitor, primaryMonitor } = await import('@tauri-apps/api/window')
  const w = getCurrentWindow()
  try {
    const s = readWinState()
    if (s) {
      if (s.w >= 280 && s.h >= 300) await w.setSize(new PhysicalSize(Math.round(s.w), Math.round(s.h))).catch(() => undefined)
      await w.setPosition(new PhysicalPosition(Math.round(s.x), Math.round(s.y))).catch(() => undefined)
      const mon = await currentMonitor().catch(() => null)
      if (!mon) {
        const primary = await primaryMonitor().catch(() => null)
        if (primary) await w.setPosition(new PhysicalPosition(primary.position.x + 80, primary.position.y + 40)).catch(() => undefined)
      }
      if (s.maximized) await w.maximize().catch(() => undefined)
    }
  } catch { /* sem estado salvo */ }
  winStateReady = true
  try { await w.show() } catch { /* noop */ }
}

/**
 * Salva posição/tamanho a cada mover/redimensionar (com debounce). Maximizada,
 * guarda só a flag — posição/tamanho normais anteriores são preservados.
 */
export async function startWindowStateSaver(): Promise<() => void> {
  if (!isTauri) return () => {}
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  const w = getCurrentWindow()
  let timer: number | undefined
  const save = async () => {
    if (!winStateReady) return
    try {
      const maximized = await w.isMaximized().catch(() => false)
      if (maximized) {
        const prev = readWinState() ?? { x: 0, y: 0, w: 0, h: 0, maximized: false }
        localStorage.setItem(WIN_STATE_KEY, JSON.stringify({ ...prev, maximized: true }))
        return
      }
      const pos = await w.outerPosition()
      const size = await w.outerSize()
      localStorage.setItem(WIN_STATE_KEY, JSON.stringify({ x: pos.x, y: pos.y, w: size.width, h: size.height, maximized: false }))
    } catch { /* noop */ }
  }
  const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { void save() }, 250) }
  const un1 = await w.onMoved(() => schedule())
  const un2 = await w.onResized(() => schedule())
  return () => {
    window.clearTimeout(timer)
    try { un1() } catch { /* noop */ }
    try { un2() } catch { /* noop */ }
  }
}
