import type { JSONContent } from '@tiptap/core'
import { isEmptyTab, type NoteTab, type TabGroup } from './store'
import { isTauri } from './tauriWindow'

/**
 * Backup genérico POR NOTA: um arquivo por código único de aba
 * (`tab-<id>.json`). Salvar a mesma nota de novo SUBSTITUI o arquivo dela
 * (nunca acumula). Teto global de 20 backups (mais recentes) + 7 dias.
 * IMAGENS: o backup NÃO guarda a imagem em si — guarda só o ENDEREÇO dela
 * (caminho no PC ou link da web, em `sourcePath`/`src`). Ao restaurar, a
 * imagem volta pelo endereço (arquivo local é relido; link volta a carregar).
 * Exceção de confiabilidade: imagem colada sem endereço nenhum (área de
 * transferência) não tem onde ser recuperada — só nesse caso ela fica
 * embutida no backup, para nunca se perder.
 * Notas vinculadas a arquivo NÃO entram aqui — têm versões próprias
 * (ver lib/fileNotes.ts).
 */
export type TabBackupPayload = {
  version: 3
  kind: 'tab'
  tabId: string
  savedAt: string
  tab: NoteTab
  groups: TabGroup[]
  contexts: number[]
  contextColors: Record<number, string>
}

/** Compat: nome antigo usado em tipos. */
export type BackupPayload = TabBackupPayload

export type BackupEntry = { id: string; tabId: string; title: string; savedAt: number; size: number }

const WEB_KEY = 'noteplus:backups:v2'
export const BACKUP_RETENTION_MS = 7 * 24 * 60 * 60 * 1000
export const BACKUP_MAX_FILES = 20
const WEB_QUOTA_CHARS = 6_000_000

type WebBackup = { savedAt: number; payload: string }

function loadWeb(): Record<string, WebBackup> {
  try {
    const raw = localStorage.getItem(WEB_KEY)
    const parsed = raw ? (JSON.parse(raw) as Record<string, WebBackup>) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch { return {} }
}

function pruneWeb(map: Record<string, WebBackup>): Record<string, WebBackup> {
  const now = Date.now()
  const entries = Object.entries(map)
    .filter(([, b]) => now - b.savedAt <= BACKUP_RETENTION_MS)
    .sort((a, b) => b[1].savedAt - a[1].savedAt)
  let total = 0
  const kept: Record<string, WebBackup> = {}
  for (const [tabId, b] of entries) {
    if (Object.keys(kept).length >= BACKUP_MAX_FILES) break
    total += b.payload.length
    if (total > WEB_QUOTA_CHARS && Object.keys(kept).length > 0) break
    kept[tabId] = b
  }
  return kept
}

function saveWeb(map: Record<string, WebBackup>) {
  try { localStorage.setItem(WEB_KEY, JSON.stringify(pruneWeb(map))) } catch { /* quota */ }
}

type AnyNode = { type?: string; attrs?: Record<string, unknown>; content?: AnyNode[] }

function walkImages(node: AnyNode, fn: (attrs: Record<string, unknown>) => void) {
  if ((node.type === 'imageBlock' || node.type === 'image') && node.attrs) fn(node.attrs)
  for (const c of node.content ?? []) walkImages(c, fn)
}

/**
 * Modo caminho do backup: imagem com endereço (sourcePath local ou link)
 * vira só o endereço; imagem sem endereço continua embutida (fallback para
 * nunca perder imagem colada da área de transferência).
 */
export function pathOnlyImages<T>(value: T): T {
  const clone = JSON.parse(JSON.stringify(value ?? null)) as AnyNode
  walkImages(clone, (attrs) => {
    const sp = typeof attrs.sourcePath === 'string' ? attrs.sourcePath : ''
    if (sp && !sp.startsWith('data:')) attrs.src = sp
  })
  return clone as T
}

/** Compat: nome antigo; agora mantém o caminho em vez de apagar a imagem. */
export function stripImages<T>(value: T): T {
  return pathOnlyImages(value)
}

/** Monta o payload da nota com imagens reduzidas ao endereço (e sem vínculo de arquivo). */
export function buildTabBackup(
  tab: NoteTab,
  groups: TabGroup[],
  contexts: number[],
  contextColors: Record<number, string>,
): TabBackupPayload {
  const stripped = pathOnlyImages(tab)
  delete stripped.filePath
  return {
    version: 3,
    kind: 'tab',
    tabId: tab.id,
    savedAt: new Date().toISOString(),
    tab: stripped,
    groups,
    contexts,
    contextColors,
  }
}

export function payloadHash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return `${s.length}:${h}`
}

/** Hash do conteúdo relevante da nota (sem timestamp) para detectar mudança. */
export function tabBackupHash(tab: NoteTab): string {
  return payloadHash(JSON.stringify(pathOnlyImages(tab)))
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: inv } = await import('@tauri-apps/api/core')
  return inv<T>(cmd, args)
}

const tabFileName = (tabId: string) => `tab-${tabId}.json`

/**
 * Salva/substitui o backup da nota. Retorna true se gravou algo novo
 * (conteúdo diferente do backup anterior da mesma nota).
 */
export async function saveTabBackup(payload: TabBackupPayload): Promise<boolean> {
  const serialized = JSON.stringify(payload)
  if (isTauri) {
    try {
      const existing = await invoke<string>('backup_read', { name: tabFileName(payload.tabId) }).catch(() => null)
      if (existing) {
        try {
          const prev = JSON.parse(existing) as TabBackupPayload
          if (prev?.tab && tabBackupHash(prev.tab) === tabBackupHash(payload.tab)) return false
        } catch { /* reescreve */ }
      }
      await invoke('backup_save_named', { name: tabFileName(payload.tabId), content: serialized })
      return true
    } catch { return false }
  }
  const map = loadWeb()
  const prev = map[payload.tabId]
  if (prev) {
    try {
      const prevPayload = JSON.parse(prev.payload) as TabBackupPayload
      if (prevPayload?.tab && tabBackupHash(prevPayload.tab) === tabBackupHash(payload.tab)) return false
    } catch { /* reescreve */ }
  }
  map[payload.tabId] = { savedAt: Date.now(), payload: serialized }
  saveWeb(map)
  return true
}

export async function listBackups(): Promise<BackupEntry[]> {
  if (isTauri) {
    try {
      const raw = await invoke<{ name: string; modified: number; size: number }[]>('backup_list')
      const tabFiles = raw.filter((b) => b.name.startsWith('tab-') && b.name.endsWith('.json'))
      const entries: BackupEntry[] = []
      for (const f of tabFiles) {
        const tabId = f.name.slice(4, -5)
        let title = 'Sem título'
        let savedAt = f.modified
        let empty = false
        try {
          const payload = JSON.parse(await invoke<string>('backup_read', { name: f.name })) as TabBackupPayload
          if (payload?.tab?.title) title = payload.tab.title
          if (payload?.savedAt) {
            const t = Date.parse(payload.savedAt)
            if (Number.isFinite(t)) savedAt = t
          }
          // Aba vazia "praticamente não existe": backup dela é apagado (antigos do código anterior).
          if (payload?.tab && isEmptyTab(payload.tab)) empty = true
        } catch { /* usa nome/metadados */ }
        if (empty) {
          try { await invoke('backup_delete', { name: f.name }) } catch { /* noop */ }
          continue
        }
        entries.push({ id: f.name, tabId, title, savedAt, size: f.size })
      }
      return entries
        .filter((b) => Date.now() - b.savedAt <= BACKUP_RETENTION_MS)
        .sort((a, b) => b.savedAt - a.savedAt)
        .slice(0, BACKUP_MAX_FILES)
    } catch { return [] }
  }
  const map = pruneWeb(loadWeb())
  for (const [tabId, b] of Object.entries(map)) {
    try {
      const payload = JSON.parse(b.payload) as TabBackupPayload
      if (payload?.tab && isEmptyTab(payload.tab)) delete map[tabId]
    } catch { /* noop */ }
  }
  saveWeb(map)
  return Object.entries(map)
    .map(([tabId, b]) => {
      let title = 'Sem título'
      try {
        const payload = JSON.parse(b.payload) as TabBackupPayload
        if (payload?.tab?.title) title = payload.tab.title
      } catch { /* noop */ }
      return { id: tabId, tabId, title, savedAt: b.savedAt, size: b.payload.length }
    })
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, BACKUP_MAX_FILES)
}

export async function readBackup(id: string): Promise<TabBackupPayload | null> {
  try {
    let serialized: string | undefined
    if (isTauri) {
      const name = id.startsWith('tab-') ? id : tabFileName(id)
      serialized = await invoke<string>('backup_read', { name })
    } else {
      const tabId = id.startsWith('tab-') ? id.slice(4, -5) : id
      serialized = loadWeb()[tabId]?.payload
    }
    if (!serialized) return null
    const parsed = JSON.parse(serialized) as TabBackupPayload
    if (!parsed?.tab?.id) return null
    return parsed
  } catch { return null }
}

export async function deleteBackup(id: string): Promise<void> {
  try {
    if (isTauri) {
      const name = id.startsWith('tab-') ? id : tabFileName(id)
      await invoke('backup_delete', { name })
      return
    }
    const tabId = id.startsWith('tab-') ? id.slice(4, -5) : id
    const map = loadWeb()
    delete map[tabId]
    saveWeb(map)
  } catch { /* noop */ }
}

/** Caminho local (Windows/UNC/file:) a partir de um endereço; null se for link/data:. */
export function localPathOf(addr: unknown): string | null {
  if (typeof addr !== 'string' || !addr) return null
  if (/^[a-zA-Z]:[\\/]/.test(addr) || addr.startsWith('\\\\')) return addr
  if (addr.startsWith('file:///')) {
    try { return decodeURIComponent(addr.slice(8)).replace(/\//g, '\\') } catch { return null }
  }
  return null
}

function mimeFromPath(p: string): string {
  const ext = p.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'png') return 'image/png'
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg'
  if (ext === 'gif') return 'image/gif'
  if (ext === 'webp') return 'image/webp'
  if (ext === 'svg') return 'image/svg+xml'
  if (ext === 'avif') return 'image/avif'
  return 'application/octet-stream'
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = reject
    r.readAsDataURL(blob)
  })
}

/**
 * Ao restaurar um backup modo-caminho: relê cada imagem local pelo endereço
 * salvo e a recoloca como data: na nota restaurada (o `sourcePath` continua,
 * para o próximo backup voltar a ser só o caminho). Links (http) já voltam
 * sozinhos pelo src. Arquivo sumiu/mudou: mantém o caminho no src — a nota
 * não perde a referência e a imagem volta se o arquivo retornar ao lugar.
 */
export async function recoverBackupImages(tab: NoteTab): Promise<NoteTab> {
  if (!isTauri) return tab
  const clone = JSON.parse(JSON.stringify(tab)) as NoteTab & { content: AnyNode }
  const cache = new Map<string, Promise<string>>()
  const readAsData = (path: string): Promise<string> => {
    const hit = cache.get(path)
    if (hit) return hit
    const p = (async () => {
      const bytes = await invoke<number[]>('file_read_bytes', { path })
      const blob = new Blob([new Uint8Array(bytes)], { type: mimeFromPath(path) })
      return blobToDataUrl(blob)
    })()
    cache.set(path, p)
    p.catch(() => cache.delete(path))
    return p
  }
  const pending: Promise<void>[] = []
  walkImages(clone.content, (attrs) => {
    const candidate = localPathOf(attrs.src) ?? localPathOf(attrs.sourcePath)
    if (!candidate) return
    pending.push(readAsData(candidate).then((dataUrl) => { attrs.src = dataUrl }).catch(() => { /* mantém o caminho */ }))
  })
  await Promise.allSettled(pending)
  return clone
}

export const docBytes = (content: JSONContent | undefined): number =>
  content ? new TextEncoder().encode(JSON.stringify(content)).length : 0
