import type { JSONContent } from '@tiptap/core'
import { toFile } from './markdown'
import { embedRemoteImages, slug, toHTML } from './serialize'
import { isEmptyTab, type NoteTab } from './store'
import { isTauri } from './tauriWindow'

/**
 * Notas salvas em arquivo (vinculadas permanentemente a um caminho):
 * - o arquivo em disco é atualizado automaticamente a cada mudança;
 * - cada estado salvo vira uma VERSÃO própria (AppData/noteversions/<id>/),
 *   até 20 por nota — histórico separado do backup genérico;
 * - por isso essas notas ficam FORA do backup genérico (ver lib/backup.ts).
 * Na web (sem Tauri) o "arquivo" é simulado no localStorage e o diálogo de
 * salvar baixa o arquivo uma vez, na vinculação.
 */

export type FileFormat = 'md' | 'html' | 'json'
export const MAX_VERSIONS_PER_NOTE = 20

export type VersionPayload = {
  version: 1
  tabId: string
  savedAt: string
  filePath: string
  format: FileFormat
  title: string
  doc: JSONContent
  serialized: string
}

export type VersionEntry = {
  id: string
  tabId: string
  savedAt: number
  size: number
  title: string
  filePath: string
  format: FileFormat
}

const WEB_VERSIONS_PREFIX = 'noteplus:versions:'
const WEB_SIMFILE_PREFIX = 'noteplus:simfile:'

export function formatOfPath(path: string): FileFormat {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'html' || ext === 'htm') return 'html'
  if (ext === 'json') return 'json'
  return 'md'
}

export function serializeTab(tab: NoteTab, format: FileFormat): string {
  if (format === 'html') return `<!-- noteplus-id: ${tab.id} -->\n${toHTML(tab.content, tab.title)}`
  if (format === 'json') {
    return JSON.stringify({ id: tab.id, title: tab.title, doc: tab.content }, null, 2)
  }
  return toFile(tab.content, tab.title, tab.id)
}

/** A nota tem alterações que ainda não estão no arquivo vinculado? */
export async function isTabDirty(tab: NoteTab): Promise<boolean> {
  if (!tab.filePath) return false
  const disk = await readLinkedFile(tab)
  return disk !== serializeTab(tab, formatOfPath(tab.filePath))
}

export function fileDisplayName(path: string): string {
  if (path.startsWith('web:')) return path.slice(4)
  return path.split(/[\\/]/).pop() ?? path
}

export function defaultFileName(tab: NoteTab): string {
  return `${slug(tab.title) || 'nota'}.${tab.filePath ? formatOfPath(tab.filePath) : 'md'}`
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: inv } = await import('@tauri-apps/api/core')
  return inv<T>(cmd, args)
}

async function readLinkedFile(tab: NoteTab): Promise<string | null> {
  if (!tab.filePath) return null
  if (isTauri) {
    try { return await invoke<string>('file_read', { path: tab.filePath }) } catch { return null }
  }
  try { return localStorage.getItem(WEB_SIMFILE_PREFIX + tab.id) } catch { return null }
}

async function writeLinkedFile(tab: NoteTab, content: string): Promise<void> {
  if (!tab.filePath) return
  if (isTauri) {
    await invoke('file_write', { path: tab.filePath, content })
    return
  }
  try { localStorage.setItem(WEB_SIMFILE_PREFIX + tab.id, content) } catch { /* quota */ }
}

type WebVersion = { id: string; savedAt: number; payload: string }

function loadWebVersions(tabId: string): WebVersion[] {
  try {
    const raw = localStorage.getItem(WEB_VERSIONS_PREFIX + tabId)
    const parsed = raw ? (JSON.parse(raw) as WebVersion[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch { return [] }
}

function saveWebVersions(tabId: string, list: WebVersion[]) {
  const trimmed = list
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX_VERSIONS_PER_NOTE)
  try { localStorage.setItem(WEB_VERSIONS_PREFIX + tabId, JSON.stringify(trimmed)) } catch { /* quota */ }
}

/** Grava uma versão (dedup: mesmo conteúdo serializado da última versão é ignorado). */
async function saveVersion(payload: VersionPayload): Promise<boolean> {
  if (isTauri) {
    try {
      const existing = await listVersions(payload.tabId)
      if (existing.length) {
        const latest = await readVersion(payload.tabId, existing[0].id)
        if (latest && latest.serialized === payload.serialized) return false
      }
      await invoke('version_save', { tabId: payload.tabId, content: JSON.stringify(payload) })
      return true
    } catch { return false }
  }
  const list = loadWebVersions(payload.tabId)
  if (list.length) {
    try {
      const latest = JSON.parse(list[0].payload) as VersionPayload
      if (latest.serialized === payload.serialized) return false
    } catch { /* grava */ }
  }
  const now = Date.now()
  saveWebVersions(payload.tabId, [{ id: `${now}`, savedAt: now, payload: JSON.stringify(payload) }, ...list])
  return true
}

export async function listVersions(tabId: string): Promise<VersionEntry[]> {
  if (isTauri) {
    try {
      const raw = await invoke<{ name: string; modified: number; size: number }[]>('version_list', { tabId })
      const entries: VersionEntry[] = []
      for (const f of raw) {
        let title = 'Sem título'
        let filePath = ''
        let format: FileFormat = 'md'
        let savedAt = f.modified
        try {
          const p = JSON.parse(await invoke<string>('version_read', { tabId, name: f.name })) as VersionPayload
          if (p.title) title = p.title
          if (p.filePath) filePath = p.filePath
          if (p.format) format = p.format
          if (p.savedAt) {
            const t = Date.parse(p.savedAt)
            if (Number.isFinite(t)) savedAt = t
          }
        } catch { /* usa metadados */ }
        entries.push({ id: f.name, tabId, savedAt, size: f.size, title, filePath, format })
      }
      return entries.sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_VERSIONS_PER_NOTE)
    } catch { return [] }
  }
  return loadWebVersions(tabId)
    .map((v) => {
      let title = 'Sem título'
      let filePath = ''
      let format: FileFormat = 'md'
      try {
        const p = JSON.parse(v.payload) as VersionPayload
        if (p.title) title = p.title
        if (p.filePath) filePath = p.filePath
        if (p.format) format = p.format
      } catch { /* noop */ }
      return { id: v.id, tabId, savedAt: v.savedAt, size: v.payload.length, title, filePath, format }
    })
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX_VERSIONS_PER_NOTE)
}

export async function readVersion(tabId: string, id: string): Promise<VersionPayload | null> {
  try {
    let serialized: string | undefined
    if (isTauri) {
      serialized = await invoke<string>('version_read', { tabId, name: id })
    } else {
      serialized = loadWebVersions(tabId).find((v) => v.id === id)?.payload
    }
    if (!serialized) return null
    const parsed = JSON.parse(serialized) as VersionPayload
    return parsed?.doc ? parsed : null
  } catch { return null }
}

export async function deleteVersion(tabId: string, id: string): Promise<void> {
  try {
    if (isTauri) {
      await invoke('version_delete', { tabId, name: id })
      return
    }
    saveWebVersions(tabId, loadWebVersions(tabId).filter((v) => v.id !== id))
  } catch { /* noop */ }
}

/**
 * Salva a nota no arquivo vinculado: se o conteúdo mudou, registra uma nova
 * versão (estado atual completo) e atualiza o arquivo em disco.
 * Retorna true se algo foi gravado.
 */
export async function saveTabToFile(tab: NoteTab): Promise<boolean> {
  if (!tab.filePath) return false
  try {
    const format = formatOfPath(tab.filePath)
    // Salvamento manual sempre embute imagens remotas (data:) quando possível:
    // o arquivo em disco fica autossuficiente, sem arquivo separado nem descarte.
    const embeddedDoc = await embedRemoteImages(tab.content)
    const serialized = serializeTab({ ...tab, content: embeddedDoc }, format)
    const current = await readLinkedFile(tab)
    if (current === serialized) return false
    // Aba vazia "praticamente não existe": o arquivo é gravado, mas não ganha versão.
    if (!isEmptyTab(tab)) {
      await saveVersion({
        version: 1,
        tabId: tab.id,
        savedAt: new Date().toISOString(),
        filePath: tab.filePath,
        format,
        title: tab.title,
        doc: embeddedDoc,
        serialized,
      })
    }
    await writeLinkedFile(tab, serialized)
    return true
  } catch { return false }
}

/** Escolhe o caminho do arquivo (diálogo no Tauri; nome simulado na web). */
export async function pickFilePath(tab: NoteTab): Promise<string | null> {
  if (isTauri) {
    try {
      const { save } = await import('@tauri-apps/plugin-dialog')
      const path = await save({
        title: 'Salvar nota em arquivo',
        defaultPath: defaultFileName(tab),
        filters: [{ name: 'Nota (Markdown, HTML ou JSON)', extensions: ['md', 'markdown', 'html', 'json'] }],
      })
      return typeof path === 'string' && path ? path : null
    } catch { return null }
  }
  return `web:${defaultFileName(tab)}`
}
