import { isTauri } from './tauriWindow'

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: inv } = await import('@tauri-apps/api/core')
  return args ? inv<T>(cmd, args) : inv<T>(cmd)
}

/** Abre o caminho no Explorer/programa padrão (Windows). False se não existe ou fora do Tauri. */
export async function openPathNative(path: string): Promise<boolean> {
  if (!isTauri) return false
  try {
    return await invoke<boolean>('open_path', { path })
  } catch { return false }
}

/** Confere existência de vários caminhos de uma vez (chave = caminho como escrito). */
export async function pathsExist(paths: string[]): Promise<Record<string, boolean>> {
  if (!isTauri || !paths.length) return {}
  try {
    const r = await invoke<[string, boolean][]>('paths_exist', { paths })
    return Object.fromEntries(r)
  } catch { return {} }
}

export type NativeTreeEntry = {
  name: string
  is_dir: boolean
  children: NativeTreeEntry[]
  size: number
  files: number
}

/** Lista a pasta (raiz incluída) ignorando node_modules/.git/target etc. */
export async function listTreeNative(path: string): Promise<NativeTreeEntry[] | null> {
  if (!isTauri) return null
  try {
    return await invoke<NativeTreeEntry[]>('list_tree', { path })
  } catch { return null }
}

/** Arquivo de texto recebido na abertura pelo Windows (associação), se houver. */
export async function takePendingOpenFile(): Promise<string | null> {
  if (!isTauri) return null
  try {
    return await invoke<string | null>('take_pending_open')
  } catch { return null }
}

/** Escuta aberturas subsequentes (segunda instância via associação do Windows). */
export async function onOpenFileEvent(cb: (path: string) => void): Promise<() => void> {
  if (!isTauri) return () => { /* noop */ }
  try {
    const { listen } = await import('@tauri-apps/api/event')
    const un = await listen<string>('noteplus:open-file', (e) => cb(e.payload))
    return un
  } catch { return () => { /* noop */ } }
}
