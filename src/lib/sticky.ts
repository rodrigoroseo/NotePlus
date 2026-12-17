import { useEffect, useState } from 'react'

/** localStorage que nunca lança: estado de interface é conveniência, não pode quebrar o app. */
export function readUi<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`noteplus:ui:${key}`)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

export function writeUi(key: string, value: unknown) {
  try { localStorage.setItem(`noteplus:ui:${key}`, JSON.stringify(value)) } catch { /* sem espaço: só não lembra */ }
}

/** useState que sobrevive a fechar e abrir o app. */
export function useSticky<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => readUi(key, initial))
  useEffect(() => writeUi(key, value), [key, value])
  return [value, setValue] as const
}
