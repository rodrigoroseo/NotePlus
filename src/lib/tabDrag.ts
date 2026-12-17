import type { NoteTab, TabGroup } from './store'
import { GROUP_COLORS, uid } from './store'

/**
 * Máquina de estados do arraste de abas.
 *
 * Fases: idle → dragging (com intent recalculado a cada pointermove) → idle (drop/cancel).
 * O intent é visualmente distinto por tipo para o usuário saber onde soltar:
 *  - reorder: linha vertical brilhante antes/depois da aba alvo (bordas da aba)
 *  - group:   aba alvo inteira ganha aura/borda do grupo (centro da aba)
 *  - split:   overlay esquerda/direita na área de conteúdo (fora da barra)
 *  - context: número do contexto na barra lateral esquerda acende
 *  - ungroup: soltar na área vazia da barra tira a aba do grupo
 */
export type DropIntent =
  | { kind: 'reorder'; targetId: string; before: boolean }
  | { kind: 'group'; targetId: string }
  | { kind: 'split'; side: 'left' | 'right' }
  | { kind: 'context'; contextId: number }
  | { kind: 'ungroup' }
  | null

export type TabDragState =
  | { phase: 'idle' }
  | { phase: 'dragging'; tabId: string; startX: number; startY: number; x: number; y: number; intent: DropIntent }

export const idleDrag: TabDragState = { phase: 'idle' }

export type TabDragEvent =
  | { type: 'pointerdown'; tabId: string; x: number; y: number }
  | { type: 'pointermove'; x: number; y: number; intent: DropIntent }
  | { type: 'drop' }
  | { type: 'cancel' }
  | { type: 'reset' }

export function tabDragReducer(state: TabDragState, ev: TabDragEvent): TabDragState {
  switch (ev.type) {
    case 'pointerdown':
      return { phase: 'dragging', tabId: ev.tabId, startX: ev.x, startY: ev.y, x: ev.x, y: ev.y, intent: null }
    case 'pointermove':
      if (state.phase !== 'dragging') return state
      return { ...state, x: ev.x, y: ev.y, intent: ev.intent }
    case 'drop':
    case 'cancel':
    case 'reset':
      return idleDrag
    default:
      return state
  }
}

export const DRAG_THRESHOLD = 6

/** Move `sourceId` para antes/depois de `targetId` dentro da ordem visível do contexto. */
export function reorderTabs(tabs: NoteTab[], sourceId: string, targetId: string, before: boolean, contextId: number): NoteTab[] {
  const visible = tabs.filter((t) => (t.contextId ?? 1) === contextId)
  const src = visible.find((t) => t.id === sourceId)
  if (!src || sourceId === targetId) return tabs
  const rest = visible.filter((t) => t.id !== sourceId)
  const idx = rest.findIndex((t) => t.id === targetId)
  if (idx < 0) return tabs
  rest.splice(before ? idx : idx + 1, 0, src)
  let vi = 0
  return tabs.map((t) => ((t.contextId ?? 1) === contextId ? rest[vi++] : t))
}

/** Agrupa source com target: reutiliza o grupo do alvo ou cria um novo. Retorna [tabs, groups]. */
export function groupTabs(
  tabs: NoteTab[],
  groups: TabGroup[],
  sourceId: string,
  targetId: string,
): { tabs: NoteTab[]; groups: TabGroup[]; groupId: string | null } {
  const target = tabs.find((t) => t.id === targetId)
  const source = tabs.find((t) => t.id === sourceId)
  if (!target || !source || sourceId === targetId) return { tabs, groups, groupId: null }
  if (source.groupId && source.groupId === target.groupId) return { tabs, groups, groupId: source.groupId }
  let gid = target.groupId
  let nextGroups = groups
  if (!gid || !groups.some((g) => g.id === gid)) {
    gid = uid()
    const color = GROUP_COLORS[groups.length % GROUP_COLORS.length]
    nextGroups = [...groups, { id: gid, name: `Grupo ${groups.length + 1}`, color }]
  }
  const nextTabs = tabs.map((t) => (t.id === sourceId || t.id === targetId ? { ...t, groupId: gid } : t))
  return { tabs: nextTabs, groups: nextGroups, groupId: gid }
}

/** Remove groupId de uma aba. */
export function ungroupTab(tabs: NoteTab[], tabId: string): NoteTab[] {
  return tabs.map((t) => (t.id === tabId ? { ...t, groupId: null } : t))
}

/** Libera todas as abas do grupo (e remove o grupo da lista). */
export function dissolveGroup(tabs: NoteTab[], groups: TabGroup[], groupId: string): { tabs: NoteTab[]; groups: TabGroup[] } {
  return {
    tabs: tabs.map((t) => (t.groupId === groupId ? { ...t, groupId: null } : t)),
    groups: groups.filter((g) => g.id !== groupId),
  }
}

/** Remove grupos que ficaram com menos de 2 abas. */
export function cleanupGroups(tabs: NoteTab[], groups: TabGroup[]): { tabs: NoteTab[]; groups: TabGroup[] } {
  const counts = new Map<string, number>()
  for (const t of tabs) if (t.groupId) counts.set(t.groupId, (counts.get(t.groupId) ?? 0) + 1)
  const valid = new Set([...counts.entries()].filter(([, n]) => n >= 2).map(([id]) => id))
  const nextGroups = groups.filter((g) => valid.has(g.id))
  const nextTabs = tabs.map((t) => (t.groupId && !valid.has(t.groupId) ? { ...t, groupId: null } : t))
  return { tabs: nextTabs, groups: nextGroups }
}

export function intentHint(intent: DropIntent): string | null {
  if (!intent) return null
  switch (intent.kind) {
    case 'reorder': return intent.before ? 'Solte para colocar antes desta aba' : 'Solte para colocar depois desta aba'
    case 'group': return 'Solte no centro para criar / entrar no grupo'
    case 'split': return intent.side === 'left' ? 'Solte para dividir: esta aba na metade esquerda' : 'Solte para dividir: esta aba na metade direita'
    case 'context': return `Solte para mover para o contexto ${intent.contextId}`
    case 'ungroup': return 'Solte na área vazia para tirar a aba do grupo'
  }
}
