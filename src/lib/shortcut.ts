export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

const MODS = ['Ctrl', 'Alt', 'Shift', 'Meta']

/** Monta o acelerador estilo Tauri ("Ctrl+Alt+N") a partir de um evento de teclado. */
export function formatShortcut(e: KeyboardEvent): string | null {
  const modCtrl = e.ctrlKey || e.metaKey
  const parts: string[] = []
  if (modCtrl) parts.push(e.metaKey && !e.ctrlKey ? 'Meta' : 'Ctrl')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  const code = e.code
  if (['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight'].includes(code)) return null
  let key: string
  if (code.startsWith('Key')) key = code.slice(3)
  else if (code.startsWith('Digit')) key = code.slice(5)
  else if (code.startsWith('Numpad')) key = `Num${code.slice(6)}`
  else if (code === 'Space') key = 'Space'
  else if (code.startsWith('F') && /^F\d{1,2}$/.test(code)) key = code
  else if (e.key.length === 1) key = e.key.toUpperCase()
  else key = code
  if (!key) return null
  parts.push(key)
  if (!parts.some((p) => MODS.includes(p))) return null
  return parts.join('+')
}

export function matchesShortcut(e: KeyboardEvent, accel: string): boolean {
  const parts = accel.split('+').map((s) => s.trim()).filter(Boolean)
  if (!parts.length) return false
  const hasCtrl = parts.includes('Ctrl') || parts.includes('CommandOrControl')
  const hasMeta = parts.includes('Meta') || parts.includes('Super')
  if (hasCtrl && !e.ctrlKey && !e.metaKey) return false
  if (hasMeta && !e.metaKey) return false
  if (!hasCtrl && !hasMeta && (e.ctrlKey || e.metaKey)) return false
  if (parts.includes('Alt') !== e.altKey) return false
  if (parts.includes('Shift') !== e.shiftKey) return false
  const keyPart = parts.filter((p) => !MODS.includes(p) && p !== 'CommandOrControl' && p !== 'Super').pop()
  if (!keyPart) return false
  const codeKey = e.code.startsWith('Key') ? e.code.slice(3)
    : e.code.startsWith('Digit') ? e.code.slice(5)
    : e.code.startsWith('Numpad') ? `Num${e.code.slice(6)}`
    : e.code === 'Space' ? 'Space' : e.code
  return codeKey.toUpperCase() === keyPart.toUpperCase() || e.key.toUpperCase() === keyPart.toUpperCase()
}

export function normalizeUrl(url: string): string {
  const t = url.trim()
  if (!t) return ''
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return t
  return `https://${t}`
}
