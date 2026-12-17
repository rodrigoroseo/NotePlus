import type { JSONContent } from '@tiptap/core'

export type NoteTab = { id: string; title: string; content: JSONContent; contextId?: number; groupId?: string | null; pinned?: boolean; isTemplate?: boolean; filePath?: string }
export type TabGroup = { id: string; name: string; color: string }
export type TrashItem = { id: string; title: string; content: JSONContent; deletedAt: number; reason: string }

export const TABS_KEY = 'noteplus:tabs:v2'
export const TRASH_KEY = 'noteplus:trash:v1'
export const GROUPS_KEY = 'noteplus:groups:v1'
export const CONTEXTS_KEY = 'noteplus:contexts:v1'
export const CONTEXT_COLORS_KEY = 'noteplus:contextColors:v1'
export const DEFAULT_CONTEXTS = [1, 2, 3, 4]
export const GROUP_COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4']
export const CONTEXT_COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#ef4444', '#84cc16']
export const defaultContextColor = (ctx: number): string => CONTEXT_COLORS[Math.abs(ctx - 1) % CONTEXT_COLORS.length]

export function loadContextColors(): Record<number, string> {
  try {
    const raw = localStorage.getItem(CONTEXT_COLORS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, string>
    const out: Record<number, string> = {}
    for (const [k, v] of Object.entries(parsed ?? {})) {
      const n = Number(k)
      if (Number.isFinite(n) && typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) out[n] = v
    }
    return out
  } catch { return {} }
}

export function saveContextColors(colors: Record<number, string>) {
  try { localStorage.setItem(CONTEXT_COLORS_KEY, JSON.stringify(colors)) } catch { /* quota */ }
}

/** Progresso 0–100 da aba: checklists marcadas; sem elas, média das barras manuais. */
export function tabProgress(content: JSONContent | undefined): number | null {
  if (!content) return null
  let total = 0
  let checked = 0
  let manualSum = 0
  let manualCount = 0
  const walk = (n: JSONContent, parent?: JSONContent, idx = -1): void => {
    if (n.type === 'taskItem') {
      total++
      if (n.attrs?.checked) checked++
    }
    if (n.type === 'progress') {
      // Barra vinculada (taskList logo abaixo): não conta como manual.
      let linked = false
      if (parent?.content) {
        for (let j = idx + 1; j < parent.content.length; j++) {
          if (parent.content[j].type !== 'taskList') break
          linked = true
          break
        }
      }
      if (!linked) { manualSum += Math.min(100, Math.max(0, Number(n.attrs?.value ?? 0))); manualCount++ }
    }
    const kids = n.content ?? []
    kids.forEach((c, i) => walk(c, n, i))
  }
  walk(content)
  if (total > 0) return Math.round((checked / total) * 100)
  if (manualCount > 0) return Math.round(manualSum / manualCount)
  return null
}
const LEGACY_CONTENT = 'noteplus:content:v1'
const LEGACY_TITLE = 'noteplus:title'

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

export const emptyDoc = (): JSONContent => ({ type: 'doc', content: [{ type: 'paragraph' }] })

const p = (text: string): JSONContent => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : undefined })
const task = (text: string, checked: boolean): JSONContent => ({
  type: 'taskItem',
  attrs: { checked },
  content: [p(text)],
})

export const DEFAULT_DOC: JSONContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2, collapsed: false }, content: [{ type: 'text', text: 'Ideias soltas' }] },
    { type: 'progress', attrs: { label: 'Tarefas do projeto', value: 0 } },
    {
      type: 'taskList',
      content: [
        task('Experimentar janela estreita', true),
        task('Digitar / para inserir um bloco', false),
        task('Arrastar a janela pelo topo', false),
        task('Colocar título em modo fantasma', false),
      ],
    },
    p('Arraste o slider ou edite o rótulo. Atalhos: # título, [] checklist, --- divisor.'),
    {
      type: 'callout',
      attrs: { kind: 'idea', title: 'Ideia' },
      content: [p('Passe o cursor sobre este destaque e use os pontos coloridos para virar aviso ou bug.')],
    },
    {
      type: 'codeBlock',
      attrs: { language: null },
      content: [{ type: 'text', text: '// destaque automático de sintaxe\nconst fica = "colorido";\nfunction copiar() { return fica; }' }],
    },
    {
      type: 'columns',
      attrs: { leftWidth: 50 },
      content: [
        { type: 'column', content: [p('Esquerda: arraste a divisão central')] },
        { type: 'column', content: [p('Direita: o texto quebra sozinho')] },
      ],
    },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            { type: 'tableHeader', content: [p('Item')] },
            { type: 'tableHeader', content: [p('Nota')] },
          ],
        },
        {
          type: 'tableRow',
          content: [
            { type: 'tableCell', content: [p('Exemplo')] },
            { type: 'tableCell', content: [p('Passe o mouse aqui')] },
          ],
        },
      ],
    },
  ],
}

export function loadTabs(): { tabs: NoteTab[]; activeId: string; groups: TabGroup[]; contexts: number[]; activeContextId: number } {
  let groups: TabGroup[] = []
  let contexts: number[] = [...DEFAULT_CONTEXTS]
  let activeContextId = 1
  try {
    const g = localStorage.getItem(GROUPS_KEY)
    if (g) { const p = JSON.parse(g) as TabGroup[]; if (Array.isArray(p)) groups = p }
    const c = localStorage.getItem(CONTEXTS_KEY)
    if (c) {
      const p = JSON.parse(c) as { contexts?: number[]; activeContextId?: number }
      if (Array.isArray(p.contexts) && p.contexts.length) contexts = p.contexts
      if (typeof p.activeContextId === 'number') activeContextId = p.activeContextId
    }
  } catch { /* defaults */ }
  if (!contexts.includes(activeContextId)) activeContextId = contexts[0]
  const groupIds = new Set(groups.map((g) => g.id))
  const normalize = (t: NoteTab): NoteTab => ({
    ...t,
    contextId: typeof t.contextId === 'number' && contexts.includes(t.contextId) ? t.contextId : contexts[0],
    groupId: t.groupId && groupIds.has(t.groupId) ? t.groupId : null,
    pinned: t.pinned === true,
    isTemplate: t.isTemplate === true,
    filePath: typeof t.filePath === 'string' && t.filePath ? t.filePath : undefined,
  })
  try {
    const raw = localStorage.getItem(TABS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { tabs?: NoteTab[]; activeId?: string }
      if (Array.isArray(parsed.tabs) && parsed.tabs.length) {
        const normalizedTabs = parsed.tabs.map(normalize)
        // Ao abrir: contextos do usuário (5º+) sem texto são apagados (com suas abas vazias).
        const pruned = collectEmptyCustomPrune(contexts, normalizedTabs)
        const tabs = pruned.tabs
        const activeId = tabs.some((t) => t.id === parsed.activeId) ? parsed.activeId! : tabs[0].id
        activeContextId = tabs.find((t) => t.id === activeId)?.contextId ?? pruned.contexts[0]
        return { tabs, activeId, groups, contexts: pruned.contexts, activeContextId }
      }
    }
  } catch { /* segue para migração */ }

  // Migração das chaves antigas (nota única)
  let content: JSONContent = DEFAULT_DOC
  try {
    const raw = localStorage.getItem(LEGACY_CONTENT)
    if (raw) content = JSON.parse(raw) as JSONContent
  } catch { /* usa padrão */ }
  const title = localStorage.getItem(LEGACY_TITLE) || 'Sem título'
  const tab: NoteTab = { id: uid(), title, content, contextId: contexts[0], groupId: null }
  return { tabs: [tab], activeId: tab.id, groups, contexts: pruneEmptyCustomContexts(contexts, [tab]), activeContextId: contexts[0] }
}

/** false = não gravou (normalmente armazenamento cheio); a interface precisa avisar. */
export function saveTabs(tabs: NoteTab[], activeId: string): boolean {
  try { localStorage.setItem(TABS_KEY, JSON.stringify({ tabs, activeId })); return true } catch { return false }
}

export function saveGroups(groups: TabGroup[]) {
  try { localStorage.setItem(GROUPS_KEY, JSON.stringify(groups)) } catch { /* quota */ }
}

export function saveContexts(contexts: number[], activeContextId: number) {
  try { localStorage.setItem(CONTEXTS_KEY, JSON.stringify({ contexts, activeContextId })) } catch { /* quota */ }
}

/** Os 4 primeiros contextos são fixos (não removíveis); do 5º em diante são do usuário. */
export const PROTECTED_CONTEXT_COUNT = 4

export function isDeletableContext(contexts: number[], ctx: number): boolean {
  return contexts.indexOf(ctx) >= PROTECTED_CONTEXT_COUNT
}

/**
 * Contextos do usuário (5º+) sem NENHUM texto escrito são apagados no
 * abrir/fechar — abas vazias (esqueleto) deles vão junto. Os 4 primeiros
 * nunca saem, nem suas abas.
 */
export function pruneEmptyCustomContexts(contexts: number[], tabs: NoteTab[]): number[] {
  const used = new Set(tabs.filter((t) => !isEphemeralEmptyTab(t)).map((t) => t.contextId ?? 1))
  return contexts.filter((c, i) => i < PROTECTED_CONTEXT_COUNT || used.has(c))
}

export function collectEmptyCustomPrune(contexts: number[], tabs: NoteTab[]): { contexts: number[]; tabs: NoteTab[] } {
  const prunedContexts = pruneEmptyCustomContexts(contexts, tabs)
  if (prunedContexts.length === contexts.length) return { contexts, tabs }
  const removed = new Set(contexts.filter((c) => !prunedContexts.includes(c)))
  const kept = tabs.filter((t) => !removed.has(t.contextId ?? 1))
  if (!kept.length) return { contexts, tabs }
  return { contexts: prunedContexts, tabs: kept }
}

export function loadTrash(): TrashItem[] {
  try {
    const raw = localStorage.getItem(TRASH_KEY)
    const parsed = raw ? (JSON.parse(raw) as TrashItem[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveTrash(items: TrashItem[]) {
  try { localStorage.setItem(TRASH_KEY, JSON.stringify(items.slice(0, 5))) } catch { /* quota */ }
}

export function pushTrash(items: TrashItem[], item: Omit<TrashItem, 'id' | 'deletedAt'>): TrashItem[] {
  return [{ ...item, id: uid(), deletedAt: Date.now() }, ...items].slice(0, 5)
}

export const hasText = (content: JSONContent | undefined): boolean => {
  if (!content) return false
  if (content.type === 'text') return Boolean(content.text?.trim())
  return (content.content ?? []).some(hasText)
}

const CONTAINER_TYPES = new Set(['doc', 'paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem', 'blockquote', 'columns', 'column', 'callout', 'hardBreak'])

/** Há algo dentro (texto ou nó de conteúdo como imagem/tabela/widget)? */
export function contentHasSomething(content: JSONContent | undefined): boolean {
  if (!content) return false
  if (content.type === 'text') return Boolean(content.text?.trim())
  if (content.type && !CONTAINER_TYPES.has(content.type)) return true
  return (content.content ?? []).some(contentHasSomething)
}

/**
 * Aba vazia "praticamente não existe": sem nada dentro (nem texto, nem
 * imagem/widget) e sem título próprio. Não gera backup, histórico nem lixeira.
 */
export function isEmptyTab(tab: Pick<NoteTab, 'content' | 'title'>): boolean {
  const title = (tab.title ?? '').trim()
  return !contentHasSomething(tab.content) && (title === '' || title === 'Sem título')
}

/** Vazia e sem nenhum vínculo/valorização que justifique preservá-la (fixada, modelo ou arquivo). */
export function isEphemeralEmptyTab(tab: NoteTab): boolean {
  return isEmptyTab(tab) && !tab.pinned && !tab.isTemplate && !tab.filePath
}

const BLOCK_TYPES = new Set(['paragraph', 'heading', 'taskItem', 'listItem', 'codeBlock', 'tableCell', 'tableHeader', 'blockquote'])

/** Linhas de texto plano do documento (para peek e contagens). */
export function docTextLines(content: JSONContent | undefined): string[] {
  if (!content) return []
  const lines: string[] = []
  let cur = ''
  const flush = () => { const t = cur.trim(); if (t) lines.push(t); cur = '' }
  const walkNode = (n: JSONContent): void => {
    if (n.type === 'text') { cur += n.text ?? ''; return }
    if (n.type === 'hardBreak') { flush(); return }
    const isBlock = BLOCK_TYPES.has(n.type ?? '')
    for (const c of n.content ?? []) walkNode(c)
    if (isBlock) flush()
  }
  walkNode(content)
  flush()
  return lines
}

export function docPlainText(content: JSONContent | undefined): string {
  return docTextLines(content).join('\n')
}
