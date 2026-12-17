import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { readUi, writeUi } from '../lib/sticky'

/** Chamado uma vez na abertura: o Rust começa sem saber a preferência. */
export function applyBackgroundPref() {
  void invoke('set_background', { enabled: readUi('background', false) }).catch(() => {})
}

export function BackgroundOptions() {
  const [background, setBackground] = useState(() => readUi('background', false))
  const [autostart, setAutostart] = useState(false)
  const [dock, setDock] = useState(() => readUi('dock', true))
  const [error, setError] = useState('')
  const sync = (enabled: boolean | null) =>
    invoke<boolean>('set_autostart', { enabled }).then(setAutostart).catch((e) => setError(String(e)))
  useEffect(() => { void sync(null) }, [])

  const row = (label: string, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="flex items-center justify-between gap-2 py-1">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
  return (
    <>
      {row('Fechar (×) mantém em segundo plano', background, (v) => {
        setBackground(v)
        writeUi('background', v)
        applyBackgroundPref()
      })}
      {row('Gaveta na borda da tela', dock, (v) => { setDock(v); writeUi('dock', v) })}
      {row('Iniciar com o Windows (oculto)', autostart, (v) => void sync(v))}
      {error && <p className="text-red-500">{error}</p>}
    </>
  )
}
