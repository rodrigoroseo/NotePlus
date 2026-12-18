import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import { Table } from '@tiptap/extension-table'
import { TableRow } from '@tiptap/extension-table-row'
import { TableHeader } from '@tiptap/extension-table-header'
import { TableCell } from '@tiptap/extension-table-cell'
import Placeholder from '@tiptap/extension-placeholder'
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { createLowlight, common } from 'lowlight'
import {
  Bold, Bug, Calculator, CalendarClock, CaseSensitive, Check, CheckSquare, ChevronDown, ChevronUp, Clock, Code, Code2, Columns3, Copy, CopyPlus, ExternalLink, FilePlus2, FileText, FolderInput, FolderOpen, Network,
  Gauge, Ghost, Heading1, Heading2, ImagePlus, Italic, Layers, LayoutTemplate, Lightbulb, Link2, Lock, LockOpen, Maximize, Maximize2, Minimize, Minus,
  Pin, PinOff, Plus, Quote, Regex, Replace, Rows3, Save, Search, SeparatorHorizontal, Settings2, Table2, TableOfContents, Timer, Trash2, TriangleAlert, Type, Unlink, WholeWord, X,
} from 'lucide-react'
import { HeadingToggle } from './extensions/HeadingToggle'
import { Callout, type CalloutKind } from './extensions/Callout'
import { Column, Columns } from './extensions/Columns'
import { ImageBlock, fileSourcePath, processImageFile } from './extensions/ImageBlock'
import { DragImageMarker } from './extensions/DragImageMarker'
import { Countdown } from './extensions/Countdown'
import { FolderTree } from './extensions/FolderTree'
import { PathPills } from './extensions/PathPills'
import { fromMarkdown, noteIdOf, toFile } from './lib/markdown'
import { installAltLinks } from './lib/altLinks'
import { installEdgeDock } from './lib/edgeDock'
import { Dice } from './extensions/Dice'
import { applyBackgroundPref } from './components/BackgroundOptions'
import { CompressImages } from './extensions/CompressImages'
import { readUi, useSticky, writeUi } from './lib/sticky'
import { MediaBlock, insertMedia, isMediaPath } from './extensions/MediaBlock'
import { Snippets, WatchBlock, Indent } from './extensions/Snippets'
import { insertDroppedImage, insertDroppedPathText, subscribeNativeDrop } from './lib/nativeDrop'
import { listTreeNative, onOpenFileEvent, takePendingOpenFile } from './lib/paths'
import { treeEntriesToLines, treeEntriesToSizes } from './lib/tree'
import { FocusTimer } from './extensions/FocusTimer'
import { InlineDecorators } from './extensions/InlineDecorators'
import { UnitGhost } from './extensions/UnitGhost'
import { CodeCopy } from './extensions/CodeCopy'
import { TimestampHover } from './extensions/TimestampHover'
import { ProgressSlider } from './extensions/ProgressSlider'
import { LinkOpener } from './extensions/LinkOpener'
import { TrailingNode } from './extensions/TrailingNode'
import { ListUnify } from './extensions/ListUnify'
import { PasteFix } from './extensions/PasteFix'
import { CalculatorGhost } from './extensions/CalculatorGhost'
import { ColorSwatch } from './extensions/ColorSwatch'
import { CodeBadges, CodeTriggers, NumberInspector } from './extensions/CodeDecoders'
import { SearchHighlight, setSearchDecorations } from './extensions/SearchHighlight'
import {
  applyReplacementsToJsonMap, buildJsonText, expandReplacement, findMatches, findMatchesInDoc, jsonMatchValid,
  type DocMatch, type MatchResult, type SearchCoreOptions, type SearchOptions, type TextMatch,
} from './lib/search'
import { GearMenu, SettingsModal } from './components/Panels'
import { IndexPanel } from './components/IndexPanel'
import { download, embedRemoteImages, slug, toHTML } from './lib/serialize'
import {
  docTextLines, emptyDoc, collectEmptyCustomPrune, isDeletableContext, isEmptyTab, isEphemeralEmptyTab, loadContextColors, loadTabs, loadTrash, pushTrash,
  saveContextColors, saveContexts, saveGroups, saveTabs, saveTrash, tabProgress, uid,
  CONTEXT_COLORS, defaultContextColor,
  type NoteTab, type TabGroup, type TrashItem,
} from './lib/store'
import {
  buildTabBackup, deleteBackup, listBackups, readBackup, recoverBackupImages, saveTabBackup, tabBackupHash,
  type BackupEntry, type TabBackupPayload,
} from './lib/backup'
import {
  deleteVersion, fileDisplayName, formatOfPath, isTabDirty, listVersions, pickFilePath, readVersion, saveTabToFile, serializeTab,
  type VersionEntry,
} from './lib/fileNotes'
import {
  cleanupGroups, dissolveGroup, DRAG_THRESHOLD, groupTabs, idleDrag, intentHint, reorderTabs,
  tabDragReducer, ungroupTab, type DropIntent,
} from './lib/tabDrag'
import { clamp, formatShortcut, matchesShortcut, normalizeUrl } from './lib/shortcut'
import {
  isTauri, restoreWindowState, startSnapWatcher, startWindowStateSaver, tauriClose, tauriIsMaximized, tauriMinimize, tauriOnResized, tauriSetAlwaysOnTop,
  tauriSetIgnoreCursorEvents, tauriSetMaximized, tauriStartDrag, tauriStartResize, tauriToggleVisible,
} from './lib/tauriWindow'

const lowlightAll = createLowlight(common)
const LS = {
  theme: 'noteplus:theme', opacity: 'noteplus:opacity', pinned: 'noteplus:pinned',
  snap: 'noteplus:snap', zoom: 'noteplus:zoom', shortcut: 'noteplus:shortcut', ghostTimeout: 'noteplus:ghostTimeout',
  searchOpts: 'noteplus:searchOpts', autoZoom: 'noteplus:autoZoom',
}

function autoZoomForWidth(w: number): number {
  if (w <= 340) return 0.85
  if (w <= 480) return 0.95
  if (w <= 720) return 0.95
  if (w <= 1024) return 1.05
  return 1.1
}

type SlashItem = { id: string; label: string; hint: string; keywords: string; icon: React.ReactNode; run: (e: Editor) => void }
type SlashState = { query: string; from: number; to: number; x: number; y: number; flip: boolean }

const RESIZE_DIRS: { dir: string; style: React.CSSProperties; cursor: string }[] = [
  { dir: 'NorthWest', cursor: 'nwse-resize', style: { top: 0, left: 0, width: 16, height: 16 } },
  { dir: 'North', cursor: 'ns-resize', style: { top: 0, left: 16, right: 16, height: 10 } },
  { dir: 'NorthEast', cursor: 'nesw-resize', style: { top: 0, right: 0, width: 16, height: 16 } },
  { dir: 'East', cursor: 'ew-resize', style: { right: 0, top: 16, bottom: 16, width: 10 } },
  { dir: 'SouthEast', cursor: 'nwse-resize', style: { bottom: 0, right: 0, width: 16, height: 16 } },
  { dir: 'South', cursor: 'ns-resize', style: { bottom: 0, left: 16, right: 16, height: 10 } },
  { dir: 'SouthWest', cursor: 'nesw-resize', style: { bottom: 0, left: 0, width: 16, height: 16 } },
  { dir: 'West', cursor: 'ew-resize', style: { left: 0, top: 16, bottom: 16, width: 10 } },
]

function buildExtensions() {
  return [
    StarterKit.configure({
      heading: false,
      codeBlock: false,
      link: { openOnClick: false, autolink: true, linkOnPaste: true, HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' } },
    }),
    HeadingToggle.configure({ levels: [1, 2] }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow, TableHeader, TableCell,
    Placeholder.configure({ placeholder: ({ node }) => (node.type.name === 'paragraph' ? 'Escreva…  ou digite  /  para blocos' : '') }),
    ProgressSlider,
    Callout,
    Column,
    Columns,
    ImageBlock,
    DragImageMarker,
    Countdown,
    FolderTree,
    FocusTimer,
    InlineDecorators,
    UnitGhost,
    CodeCopy,
    TimestampHover,
    LinkOpener,
    TrailingNode,
    ListUnify,
    PasteFix,
    CalculatorGhost,
    ColorSwatch,
    CodeBadges,
    NumberInspector,
    CodeTriggers,
    PathPills,
    MediaBlock,
    Snippets,
    WatchBlock,
    Indent,
    CompressImages,
    Dice,
    SearchHighlight,
    CodeBlockLowlight.configure({ lowlight: lowlightAll }),
  ]
}

/** Rola o container do editor até a posição (terço superior), compensando o zoom CSS. */
function scrollEditorToPos(ed: Editor, pos: number) {
  try {
    const view = ed.view
    let scroller: HTMLElement | null = null
    let el: HTMLElement | null = view.dom
    while (el && !scroller) {
      const oy = getComputedStyle(el).overflowY
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 4) scroller = el
      el = el.parentElement
    }
    if (!scroller) { ed.commands.scrollIntoView(); return }
    const domPos = view.domAtPos(pos)
    const nodeEl = (domPos.node.nodeType === 1 ? domPos.node : domPos.node.parentElement) as HTMLElement | null
    if (!nodeEl) return
    const range = document.createRange()
    range.selectNodeContents(nodeEl)
    const r = range.getBoundingClientRect()
    const sr = scroller.getBoundingClientRect()
    const scale = scroller.offsetHeight > 0 ? sr.height / scroller.offsetHeight : 1
    const deltaVisual = (r.top - sr.top) - sr.height * 0.35
    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
    scroller.scrollTo({ top: clamp(scroller.scrollTop + deltaVisual / Math.max(scale, 0.01), 0, maxTop), behavior: 'smooth' })
  } catch {
    try { ed.commands.scrollIntoView() } catch { /* sem view */ }
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`
}

/** Números de um trecho selecionado (pt-BR: 1.234,56; ou 123.45; ou inteiros). */
function parseSelectionNumbers(text: string): number[] {
  const out: number[] = []
  const re = /-?\d[\d.,]*\d|-?\d/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const tok = m[0]
    let v: number
    if (tok.includes(',')) v = parseFloat(tok.replace(/\./g, '').replace(',', '.'))
    else if (tok.includes('.')) {
      const neg = tok.startsWith('-') ? '-' : ''
      const body = tok.replace('-', '')
      v = /^\d{1,3}(\.\d{3})+$/.test(body) ? parseFloat(neg + body.replace(/\./g, '')) : parseFloat(tok)
    } else v = parseFloat(tok)
    if (Number.isFinite(v)) out.push(v)
  }
  return out
}

const fmtSelNum = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(v)

type SplitState = { leftId: string | null; rightId: string | null }
type UnifiedMatch = { tabId: string; localIndex: number; match: TextMatch }
type PerTabCount = { tabId: string; title: string; count: number; firstGlobal: number }
type PeekState = { title: string; items: { title: string; preview: string }[]; x: number; y: number }

/** Editor independente de um painel do split (mesmas extensões, escrita direta na aba). */
function EditorPane(p: {
  tab: NoteTab
  zoom: number
  onPersist: (id: string, json: NoteTab['content']) => void
  onEdit: (id: string) => void
  onStats: (id: string, text: string) => void
  onSelectionStats?: (ed: Editor) => void
  onFocusPane: (id: string) => void
  onRegister: (id: string, ed: Editor | null) => void
  scrollRefCb: (el: HTMLDivElement | null) => void
  onScroll: () => void
}) {
  const tabIdRef = useRef(p.tab.id)
  const persistRef = useRef(p.onPersist)
  persistRef.current = p.onPersist
  const registerRef = useRef(p.onRegister)
  registerRef.current = p.onRegister
  const selStatsRef = useRef(p.onSelectionStats)
  selStatsRef.current = p.onSelectionStats
  const timerRef = useRef<number | undefined>(undefined)
  const initialRef = useRef(p.tab.content)
  const editor = useEditor({
    immediatelyRender: false,
    extensions: buildExtensions(),
    content: initialRef.current,
    onUpdate: ({ editor: ed }) => {
      p.onStats(tabIdRef.current, ed.getText())
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => {
        persistRef.current(tabIdRef.current, ed.getJSON())
        p.onEdit(tabIdRef.current)
      }, 300)
    },
    onSelectionUpdate: ({ editor: ed }) => { selStatsRef.current?.(ed) },
    onFocus: () => p.onFocusPane(tabIdRef.current),
  })
  useEffect(() => {
    registerRef.current(tabIdRef.current, editor)
    return () => { registerRef.current(tabIdRef.current, null) }
  }, [editor])
  // Drop nativo neste painel: imagem→foto, .md/.txt→nova aba, pasta→escolha (evento p/ o App), arquivo→caminho.
  useEffect(() => {
    if (!editor) return
    return subscribeNativeDrop(async (paths, position) => {
      const IMAGE_DROP_RE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i
      const TEXT_DROP_RE = /\.(md|markdown|txt|text|log)$/i
      for (const p of paths) {
        if (isMediaPath(p)) { insertMedia(editor, p, position); continue }
        if (IMAGE_DROP_RE.test(p)) { await insertDroppedImage(editor, p); continue }
        if (TEXT_DROP_RE.test(p)) {
          window.dispatchEvent(new CustomEvent('noteplus:open-text-file', { detail: { path: p } }))
          continue
        }
        const entries = await listTreeNative(p)
        if (entries) {
          window.dispatchEvent(new CustomEvent('noteplus:folderdrop', { detail: { path: p, position, editor } }))
          break
        } else {
          void insertDroppedPathText(editor, p, position)
        }
      }
    })
  }, [editor])
  useEffect(() => () => {
    window.clearTimeout(timerRef.current)
    try { if (editor && !editor.isDestroyed) persistRef.current(tabIdRef.current, editor.getJSON()) } catch { /* editor fechando */ }
  }, [editor])
  return (
    <div ref={p.scrollRefCb} onScroll={p.onScroll} className="scroll-thin mr-[3px] min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
      <div style={{ zoom: p.zoom } as React.CSSProperties}>
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}

export default function App() {
  const initialLoad = useMemo(loadTabs, [])
  const [tabs, setTabs] = useState<NoteTab[]>(initialLoad.tabs)
  const [activeId, setActiveId] = useState(initialLoad.activeId)
  const [groups, setGroups] = useState<TabGroup[]>(initialLoad.groups)
  const [contexts, setContexts] = useState<number[]>(initialLoad.contexts)
  const [activeContextId, setActiveContextId] = useState(initialLoad.activeContextId)
  const [expandedGroupId, setExpandedGroupId] = useSticky<string | null>('expandedGroup', null)
  const [split, setSplit] = useSticky<SplitState | null>('split', null)
  const [splitRatio, setSplitRatio] = useSticky('splitRatio', 50)
  const [syncScroll, setSyncScroll] = useState(false)
  const [tabMenu, setTabMenu] = useState<{ tabId: string; x: number; y: number } | null>(null)
  const [peek, setPeek] = useState<PeekState | null>(null)
  const [railHover, setRailHover] = useState(false)
  const [winWidth, setWinWidth] = useState(() => window.innerWidth)
  const [dragState, dragDispatch] = useReducer(tabDragReducer, idleDrag)
  const [trash, setTrash] = useState<TrashItem[]>(() => loadTrash())
  const [dark, setDark] = useState(() => {
    const t = localStorage.getItem(LS.theme)
    return t ? t === 'dark' : window.matchMedia?.('(prefers-color-scheme: dark)').matches
  })
  const [opacity, setOpacity] = useState(() => clamp(Number(localStorage.getItem(LS.opacity)) || 100, 45, 100))
  const [pinned, setPinned] = useState(() => localStorage.getItem(LS.pinned) === '1')
  const [snapEnabled, setSnapEnabled] = useState(() => localStorage.getItem(LS.snap) !== '0')
  const [zoom, setZoom] = useState(() => clamp(Number(localStorage.getItem(LS.zoom)) || 1, 0.7, 1.6))
  const [shortcut, setShortcut] = useState(() => localStorage.getItem(LS.shortcut) || 'Ctrl+Alt+N')
  const [shortcutError, setShortcutError] = useState('')
  const [recording, setRecording] = useState(false)
  const [ghost, setGhost] = useState(false)
  const [ghostHover, setGhostHover] = useState(false)
  useEffect(() => { if (isTauri) applyBackgroundPref() }, [])
  useEffect(() => installAltLinks(), [])
  useEffect(() => (isTauri ? installEdgeDock() : undefined), [])
  // No modo fantasma o mouse atravessa a janela, então a posição do cursor é consultada.
  useEffect(() => {
    if (!ghost || !isTauri) return
    const timer = window.setInterval(() => {
      void import('@tauri-apps/api/window').then(async ({ cursorPosition, getCurrentWindow }) => {
        const win = getCurrentWindow()
        const [c, p, s] = await Promise.all([cursorPosition(), win.outerPosition(), win.outerSize()])
        setGhostHover(c.x >= p.x && c.x <= p.x + s.width && c.y >= p.y && c.y <= p.y + s.height)
      }).catch(() => {})
    }, 150)
    return () => { window.clearInterval(timer); setGhostHover(false) }
  }, [ghost])
  const [ghostTimeout, setGhostTimeout] = useState(() => Number(localStorage.getItem(LS.ghostTimeout)) || 0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [indexOpen, setIndexOpen] = useState(false)
  const [armClear, setArmClear] = useState(false)
  const [slash, setSlash] = useState<SlashState | null>(null)
  const [slashIndex, setSlashIndex] = useState(0)
  const [tableBar, setTableBar] = useState<{ x: number; y: number } | null>(null)
  const [codeBar, setCodeBar] = useState<{ x: number; y: number; text: string } | null>(null)
  const [codeCopied, setCodeCopied] = useState(false)
  const [savedAt, setSavedAt] = useState('')
  const [saveFailed, setSaveFailed] = useState(false)
  const [dirtyIds, setDirtyIds] = useState<string[]>([])
  const [closePrompt, setClosePrompt] = useState(false)
  const allowCloseRef = useRef(false)
  const closeRequestRef = useRef<(e: { preventDefault: () => void }) => Promise<void>>(async () => {})
  const [words, setWords] = useState(0)
  const [lines, setLines] = useState(0)
  const [closedWeb, setClosedWeb] = useState(false)
  const [minWeb, setMinWeb] = useState(false)
  const [maximized, setMaximized] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [webSize, setWebSize] = useState<{ w: number; h: number } | null>(null)
  const [linkEditing, setLinkEditing] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [replaceMode, setReplaceMode] = useState(false)
  const [srch, setSrch] = useState<SearchOptions>(() => {
    const base: SearchOptions = { query: '', replacement: '', caseSensitive: false, wholeWord: false, useRegex: false, ignoreDiacritics: false, preserveCase: false, allTabs: false }
    try {
      const raw = localStorage.getItem(LS.searchOpts)
      if (raw) return { ...base, ...(JSON.parse(raw) as Partial<SearchOptions>) }
    } catch { /* opções salvas inválidas */ }
    return base
  })
  const [currentIdx, setCurrentIdx] = useState(0)
  const [docTick, setDocTick] = useState(0)
  const [replaceFlash, setReplaceFlash] = useState('')
  const [uiTick, setUiTick] = useState(0)
  const [autoZoom, setAutoZoom] = useState(() => localStorage.getItem(LS.autoZoom) !== '0')
  const [contextColors, setContextColors] = useState<Record<number, string>>(() => loadContextColors())
  const [ctxColorMenu, setCtxColorMenu] = useState<{ ctx: number; x: number; y: number } | null>(null)
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false)
  const [scratchFlash, setScratchFlash] = useState('')
  const [folderDrop, setFolderDrop] = useState<{ path: string; position: { x: number; y: number }; editor?: Editor } | null>(null)
  /** Abrir .md/.txt como nova aba (definido após `newTab`; usado pelos efeitos de drop/associação). */
  const openTextPathRef = useRef<(path: string) => Promise<void>>(async () => { /* definido adiante */ })
  const [scratchpadError, setScratchpadError] = useState('')
  const [backups, setBackups] = useState<BackupEntry[]>([])
  const [backupMsg, setBackupMsg] = useState('')
  const [armRestoreBackup, setArmRestoreBackup] = useState<string | null>(null)
  const [versionsFor, setVersionsFor] = useState<NoteTab | null>(null)
  const [selSum, setSelSum] = useState<{ text: string; x: number; y: number } | null>(null)
  const [copyToast, setCopyToast] = useState<string | null>(null)
  const copyToastTimerRef = useRef<number | undefined>(undefined)
  const [versionEntries, setVersionEntries] = useState<VersionEntry[]>([])
  const [armVersionId, setArmVersionId] = useState<string | null>(null)

  const scrollRef = useRef<HTMLDivElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const saveTimer = useRef<number | undefined>(undefined)
  const activeIdRef = useRef(activeId)
  const tabsRef = useRef(tabs)
  const suppressClickRef = useRef(false)
  const hoverPreRef = useRef<HTMLElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pendingImagePosRef = useRef<number | null>(null)
  const ghostRef = useRef(false)
  const bossToggleRef = useRef<() => Promise<void>>(async () => {})
  const groupsRef = useRef(groups)
  const contextsRef = useRef(contexts)
  const activeContextRef = useRef(activeContextId)
  const splitRef = useRef<SplitState | null>(null)
  const contextActiveRef = useRef<Record<number, string>>({})
  const tabBarRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const splitEditorsRef = useRef<Record<string, Editor>>({})
  const paneScrollRef = useRef<Record<string, HTMLDivElement | null>>({})
  const syncScrollRef = useRef(false)
  const syncingScrollRef = useRef(false)
  const peekTimerRef = useRef<number | undefined>(undefined)
  const provisionalTimerRef = useRef<number | undefined>(undefined)
  const dragPointerRef = useRef<{ tabId: string; startX: number; startY: number; started: boolean } | null>(null)
  const suppressTabClickRef = useRef(false)
  const maxToggleLockRef = useRef(false)
  const findInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const searchPanelRef = useRef<HTMLDivElement>(null)
  const searchOpenRef = useRef(false)
  const pendingJumpRef = useRef<{ tabId: string; localIndex: number; action: 'select' | 'replace' } | null>(null)
  const lastDecoKeyRef = useRef('')
  const replaceFlashTimerRef = useRef<number | undefined>(undefined)
  const scratchpadRef = useRef<() => Promise<void>>(async () => {})
  const scratchFlashTimerRef = useRef<number | undefined>(undefined)
  const lastBackupHashRef = useRef('')
  const genericHashRef = useRef(new Map<string, string>())
  const fileSaveInFlightRef = useRef(new Set<string>())
  const contextColorsRef = useRef(contextColors)
  const autoZoomRef = useRef(autoZoom)

  const activeTab = tabs.find((t) => t.id === activeId) ?? tabs[0]
  const title = activeTab?.title ?? ''

  useEffect(() => { tabsRef.current = tabs }, [tabs])
  useEffect(() => { activeIdRef.current = activeId }, [activeId])
  useEffect(() => { groupsRef.current = groups; saveGroups(groups) }, [groups])
  useEffect(() => { contextsRef.current = contexts; saveContexts(contexts, activeContextRef.current) }, [contexts])
  useEffect(() => { activeContextRef.current = activeContextId; saveContexts(contextsRef.current, activeContextId) }, [activeContextId])
  useEffect(() => { splitRef.current = split }, [split])
  useEffect(() => { syncScrollRef.current = syncScroll }, [syncScroll])
  useEffect(() => {
    const t = tabsRef.current.find((x) => x.id === activeId)
    if (t) contextActiveRef.current[t.contextId ?? 1] = activeId
  }, [activeId, tabs])
  useEffect(() => {
    if (!expandedGroupId) return
    const at = tabsRef.current.find((x) => x.id === activeId)
    if (!at || at.groupId !== expandedGroupId) setExpandedGroupId(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId])
  useEffect(() => {
    const onResize = () => setWinWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  // Uma divisão restaurada pode apontar para uma aba que já não existe.
  useEffect(() => {
    if (split && [split.leftId, split.rightId].some((id) => id && !tabs.some((t) => t.id === id))) setSplit(null)
  }, [split, tabs, setSplit])

  // Cada aba volta na mesma posição de rolagem.
  useEffect(() => {
    let el: HTMLDivElement | null = null
    const save = () => { if (el) writeUi(`scroll:${activeId}`, el.scrollTop) }
    const timer = window.setTimeout(() => {
      el = scrollRef.current
      if (!el) return
      el.scrollTop = readUi(`scroll:${activeId}`, 0)
      el.addEventListener('scroll', save, { passive: true })
    }, 80)
    return () => { window.clearTimeout(timer); el?.removeEventListener('scroll', save) }
  }, [activeId])

  useEffect(() => { setSaveFailed(!saveTabs(tabs, activeId)); setSavedAt(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })) }, [tabs, activeId])
  useEffect(() => { saveTrash(trash) }, [trash])
  useEffect(() => {
    if (!isTauri) return
    let cancelled = false
    let unlisten: (() => void) | undefined
    void (async () => {
      const m = await tauriIsMaximized()
      if (!cancelled && m !== null) setMaximized(m)
      const un = await tauriOnResized(() => {
        void (async () => {
          const mm = await tauriIsMaximized()
          if (!cancelled && mm !== null) setMaximized(mm)
        })()
      })
      if (cancelled) un(); else unlisten = un
    })()
    return () => { cancelled = true; try { unlisten?.() } catch { /* noop */ } }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F11') { e.preventDefault(); setFocusMode((v) => !v) }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  useEffect(() => { localStorage.setItem(LS.theme, dark ? 'dark' : 'light') }, [dark])
  useEffect(() => { localStorage.setItem(LS.opacity, String(opacity)) }, [opacity])
  useEffect(() => { localStorage.setItem(LS.pinned, pinned ? '1' : '0'); void tauriSetAlwaysOnTop(pinned) }, [pinned])
  useEffect(() => { localStorage.setItem(LS.snap, snapEnabled ? '1' : '0') }, [snapEnabled])
  useEffect(() => { localStorage.setItem(LS.zoom, String(zoom)) }, [zoom])
  useEffect(() => { localStorage.setItem(LS.shortcut, shortcut) }, [shortcut])
  useEffect(() => { localStorage.setItem(LS.ghostTimeout, String(ghostTimeout)) }, [ghostTimeout])
  useEffect(() => { localStorage.setItem(LS.autoZoom, autoZoom ? '1' : '0'); autoZoomRef.current = autoZoom }, [autoZoom])
  useEffect(() => { contextColorsRef.current = contextColors; saveContextColors(contextColors) }, [contextColors])
  /* Zoom automático: reflete a largura atual; qualquer zoom manual o desliga. */
  useEffect(() => {
    if (autoZoom) setZoom(autoZoomForWidth(winWidth))
  }, [autoZoom, winWidth])
  const applyManualZoom = useCallback((z: number) => {
    setAutoZoom(false)
    setZoom(clamp(z, 0.7, 1.6))
  }, [])

  const setGhostBoth = useCallback((v: boolean) => { ghostRef.current = v; setGhost(v) }, [])

  useEffect(() => {
    void tauriSetIgnoreCursorEvents(ghost)
    if (!ghost || ghostTimeout <= 0) return
    const t = window.setTimeout(() => setGhostBoth(false), ghostTimeout * 1000)
    return () => window.clearTimeout(t)
  }, [ghost, ghostTimeout, setGhostBoth])

  /* Sai do fantasma ao voltar o foco — inclusive ao restaurar pela barra de
     tarefas (minimizado → clique no ícone → focus). Sem isso o clique-através
     prenderia o usuário sem como clicar de volta. */
  useEffect(() => {
    if (isTauri) {
      let cancelled = false
      let unlisten: (() => void) | undefined
      void (async () => {
        try {
          const { getCurrentWindow } = await import('@tauri-apps/api/window')
          const un = await getCurrentWindow().onFocusChanged(({ payload: focused }) => {
            if (focused && ghostRef.current) setGhostBoth(false)
          })
          if (cancelled) un(); else unlisten = un
        } catch { /* sem permissão/evento */ }
      })()
      return () => { cancelled = true; try { unlisten?.() } catch { /* noop */ } }
    }
    const onFocus = () => { if (ghostRef.current) setGhostBoth(false) }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [setGhostBoth])

  const toggleGhostFromMenu = useCallback(() => {
    setGhostBoth(!ghostRef.current)
    setMenuOpen(false)
  }, [setGhostBoth])

  useEffect(() => {
    if (!snapEnabled || !isTauri) return
    let cleanup: (() => void) | undefined
    let cancelled = false
    void startSnapWatcher().then((fn) => { if (cancelled) fn(); else cleanup = fn })
    return () => { cancelled = true; cleanup?.() }
  }, [snapEnabled])

  /* Volta a janela onde estava ao fechar (posição/tamanho/maximizada) */
  useEffect(() => {
    if (!isTauri) return
    void restoreWindowState()
    let cleanup: (() => void) | undefined
    let cancelled = false
    void startWindowStateSaver().then((fn) => { if (cancelled) fn(); else cleanup = fn })
    return () => { cancelled = true; cleanup?.() }
  }, [])

  /* Boss key: desliga o fantasma ou alterna visibilidade da janela */
  const bossToggle = useCallback(async () => {
    if (ghostRef.current) {
      setGhostBoth(false)
      if (isTauri) {
        try {
          const { getCurrentWindow } = await import('@tauri-apps/api/window')
          const w = getCurrentWindow()
          await w.unminimize(); await w.show(); await w.setFocus()
        } catch { /* noop */ }
      } else setMinWeb(false)
      return
    }
    if (isTauri) { await tauriToggleVisible(); return }
    setMinWeb((v) => !v)
  }, [setGhostBoth])
  bossToggleRef.current = bossToggle

  useEffect(() => {
    if (!isTauri) return
    let cancelled = false
    let unreg: (() => void) | undefined
    void (async () => {
      try {
        const gs = await import('@tauri-apps/plugin-global-shortcut')
        await gs.register(shortcut, (ev) => { if (ev.state === 'Pressed') void bossToggleRef.current() })
        if (cancelled) { try { await gs.unregister(shortcut) } catch { /* noop */ } return }
        unreg = () => { void gs.unregister(shortcut).catch(() => {}) }
        setShortcutError('')
      } catch (err) {
        if (!cancelled) setShortcutError(`Não foi possível registrar "${shortcut}" (talvez outro app já use). Tente outra combinação. ${err instanceof Error ? err.message : ''}`)
      }
    })()
    return () => { cancelled = true; unreg?.() }
  }, [shortcut])

  useEffect(() => {
    if (isTauri) return
    const onKey = (e: KeyboardEvent) => { if (matchesShortcut(e, shortcut)) { e.preventDefault(); void bossToggleRef.current() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [shortcut])

  /* Rascunho rápido (Ctrl+Shift+V global): clipboard -> bloco de citação no fim da aba ativa */
  function flashScratch(msg: string) {
    setScratchFlash(msg)
    window.clearTimeout(scratchFlashTimerRef.current)
    scratchFlashTimerRef.current = window.setTimeout(() => setScratchFlash(''), 4000)
  }

  function appendScratchpadText(raw: string): boolean {
    const text = raw.replace(/\r\n?/g, '\n')
    if (!text.trim()) { flashScratch('Área de transferência vazia — nada para guardar.'); return false }
    const ed = activeEditor()
    if (!ed) return false
    const schema = ed.schema
    const paraType = schema.nodes.paragraph
    const breakType = schema.nodes.hardBreak
    const quoteType = schema.nodes.blockquote
    if (!paraType || !quoteType) return false
    const paras = text.split(/\n[ \t]*\n+/).map((b) => b.trim()).filter(Boolean)
    if (!paras.length) return false
    const nodes = paras.map((block) => {
      const lines = block.split('\n')
      const inline: PMNode[] = []
      lines.forEach((line, i) => {
        if (i > 0 && breakType) inline.push(breakType.create())
        if (line) inline.push(schema.text(line))
      })
      return paraType.create(null, inline.length ? inline : undefined)
    })
    const quote = quoteType.create(null, nodes)
    const pos = ed.state.doc.content.size
    ed.commands.insertContentAt(pos, quote)
    try { ed.commands.scrollIntoView() } catch { /* sem view */ }
    flashScratch('Guardado como citação no fim da aba ativa.')
    setScratchpadError('')
    return true
  }

  scratchpadRef.current = async () => {
    try {
      if (ghostRef.current) setGhostBoth(false)
      if (isTauri) {
        try {
          const { getCurrentWindow } = await import('@tauri-apps/api/window')
          const w = getCurrentWindow()
          await w.unminimize(); await w.show(); await w.setFocus()
        } catch { /* noop */ }
        const clip = await import('@tauri-apps/plugin-clipboard-manager')
        const text = await clip.readText()
        if (text) appendScratchpadText(text)
        else flashScratch('Área de transferência vazia — nada para guardar.')
        return
      }
      setMinWeb(false)
      const text = await navigator.clipboard.readText()
      if (text) appendScratchpadText(text)
      else flashScratch('Área de transferência vazia — nada para guardar.')
    } catch (err) {
      setScratchpadError(`Não consegui ler a área de transferência (permissão do sistema). ${err instanceof Error ? err.message : ''}`)
    }
  }

  useEffect(() => {
    if (!isTauri) return
    let cancelled = false
    let unreg: (() => void) | undefined
    void (async () => {
      try {
        const gs = await import('@tauri-apps/plugin-global-shortcut')
        await gs.register('Ctrl+Shift+V', (ev) => { if (ev.state === 'Pressed') void scratchpadRef.current() })
        if (cancelled) { try { await gs.unregister('Ctrl+Shift+V') } catch { /* noop */ } return }
        unreg = () => { void gs.unregister('Ctrl+Shift+V').catch(() => {}) }
        setScratchpadError('')
      } catch (err) {
        if (!cancelled) setScratchpadError(`Ctrl+Shift+V não registrado (talvez outro app já use). ${err instanceof Error ? err.message : ''}`)
      }
    })()
    return () => { cancelled = true; unreg?.() }
  }, [])

  useEffect(() => {
    if (isTauri) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'v') {
        e.preventDefault(); e.stopPropagation()
        void scratchpadRef.current()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  useEffect(() => {
    if (!recording) return
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation()
      if (e.key === 'Escape') { setRecording(false); return }
      const fmt = formatShortcut(e)
      if (fmt) { setShortcut(fmt); setRecording(false) }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recording])

  /* Zoom: Ctrl+roda (listener nativo não-passivo) e Ctrl +/-/0 */
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      setAutoZoom(false)
      setZoom((z) => clamp(Math.round((z + (e.deltaY < 0 ? 0.1 : -0.1)) * 10) / 10, 0.7, 1.6))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      if (e.key === '=' || e.key === '+') { e.preventDefault(); setAutoZoom(false); setZoom((z) => clamp(Math.round((z + 0.1) * 10) / 10, 0.7, 1.6)) }
      else if (e.key === '-') { e.preventDefault(); setAutoZoom(false); setZoom((z) => clamp(Math.round((z - 0.1) * 10) / 10, 0.7, 1.6)) }
      else if (e.key === '0') { e.preventDefault(); setAutoZoom(false); setZoom(1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /* Arraste da janela: clique sem mover = clique normal (botões funcionam);
     arrastar >5px inicia o drag nativo e suprime o clique ao soltar. */
  const dragMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('input, textarea, select, [contenteditable="true"]')) return
    if (target.closest('.tiptap') && !target.classList.contains('tiptap')) return
    const startX = e.clientX
    const startY = e.clientY
    let moved = false
    const move = (ev: MouseEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 5) {
        moved = true
        suppressClickRef.current = true
        if (isTauri) void tauriStartDrag()
      }
    }
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  const clickGuard = (e: React.MouseEvent) => {
    if (suppressClickRef.current) {
      e.preventDefault(); e.stopPropagation(); suppressClickRef.current = false
    }
  }
  /* Moldura transparente fora do shell: arrastar nela também move a janela
     (as alças de resize ocupam a mesma moldura e param a propagação). */
  const frameMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    dragMouseDown(e)
  }

  const resizeMouseDown = (dir: string) => (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation()
    if (isTauri) { void tauriStartResize(dir); return }
    const rect = shellRef.current?.getBoundingClientRect()
    if (!rect) return
    const startX = e.clientX; const startY = e.clientY; const sw = rect.width; const sh = rect.height
    const move = (ev: MouseEvent) => {
      const dx = ev.clientX - startX; const dy = ev.clientY - startY
      setWebSize({
        w: clamp(sw + (dir.includes('East') ? dx : 0) - (dir.includes('West') ? dx : 0), 280, 1200),
        h: clamp(sh + (dir.includes('South') ? dy : 0) - (dir.includes('North') ? dy : 0), 300, 1000),
      })
    }
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
  }

  const computeOverlays = useCallback((ed: Editor) => {
    try {
      const { selection } = ed.state
      const $from = selection.$from
      const before = $from.parent.textBetween(0, $from.parentOffset, '\n')
      const m = before.match(/(?:^|\n)\/([\p{L}\p{N}_ ]*)$/u)
      if (m && selection.empty && ed.isEditable) {
        const from = $from.pos - m[0].length + (m[0].startsWith('\n') ? 1 : 0)
        const cm = ed.view.coordsAtPos(selection.from)
        const menuW = Math.min(248, window.innerWidth * 0.94)
        const flip = window.innerHeight - cm.bottom < 300
        setSlash({
          query: m[1], from, to: selection.from,
          x: clamp(cm.left, 6, Math.max(6, window.innerWidth - menuW - 6)),
          y: flip ? cm.top - 8 : cm.bottom + 6, flip,
        })
      } else setSlash(null)
    } catch { setSlash(null) }

    if (ed.isActive('table')) {
      try {
        const dom = ed.view.domAtPos(ed.state.selection.$from.pos).node as HTMLElement
        const table = (dom.nodeType === 1 ? dom : dom.parentElement)?.closest('table')
        if (table) {
          const r = table.getBoundingClientRect()
          setTableBar({ x: clamp(r.left, 6, Math.max(6, window.innerWidth - 212)), y: r.top >= 70 ? r.top - 32 : r.bottom + 6 })
        }
      } catch { /* seleção sem DOM */ }
    } else setTableBar(null)

    try {
      let preEl: HTMLElement | null = null
      if (ed.isActive('codeBlock')) {
        const dom = ed.view.domAtPos(ed.state.selection.$from.pos).node as HTMLElement
        preEl = (dom.nodeType === 1 ? dom : dom.parentElement)?.closest('pre') ?? null
      } else if (hoverPreRef.current) preEl = hoverPreRef.current
      if (preEl && document.contains(preEl)) {
        const r = preEl.getBoundingClientRect()
        setCodeBar({ x: clamp(r.right - 88, 6, Math.max(6, window.innerWidth - 94)), y: Math.max(64, r.top + 6), text: preEl.innerText })
      } else setCodeBar(null)
    } catch { setCodeBar(null) }
  }, [])

  function setStatsFromText(text: string) {
    const t = text.trim()
    setWords(t ? t.split(/\s+/).length : 0)
    setLines(t ? text.replace(/\n+$/, '').split('\n').length : 0)
  }

  /** Soma/Média flutuante da seleção (some ao deselecionar). */
  const updateSelSum = useCallback((ed: Editor) => {
    try {
      const sel = ed.state.selection
      if (sel.empty) { setSelSum(null); return }
      const nums = parseSelectionNumbers(ed.state.doc.textBetween(sel.from, sel.to, '\n'))
      if (!nums.length) { setSelSum(null); return }
      const sum = nums.reduce((a, b) => a + b, 0)
      const startC = ed.view.coordsAtPos(sel.from)
      const endC = ed.view.coordsAtPos(sel.to)
      // Abaixo da seleção (a bolha de formatação fica acima): os dois convivem.
      let y = endC.bottom + 8
      if (y + 38 > window.innerHeight - 8) y = Math.max(8, startC.top - 42)
      setSelSum({
        text: nums.length > 1 ? `Soma: ${fmtSelNum(sum)} | Média: ${fmtSelNum(sum / nums.length)}` : `Soma: ${fmtSelNum(sum)}`,
        x: clamp(endC.left, 6, Math.max(6, window.innerWidth - 190)),
        y,
      })
    } catch { setSelSum(null) }
  }, [])

  /** Pílula temporária "Copiado": qualquer cópia/recorte feito dentro da nota. */
  useEffect(() => {
    const show = (msg: string) => {
      setCopyToast(msg)
      window.clearTimeout(copyToastTimerRef.current)
      copyToastTimerRef.current = window.setTimeout(() => setCopyToast(null), 1500)
    }
    const inEditor = (target: EventTarget | null): boolean => {
      const el = target instanceof HTMLElement ? target : null
      if (el?.closest('.tiptap')) return true
      const sel = window.getSelection()
      const anchor = sel?.anchorNode
      const anchorEl = anchor instanceof HTMLElement ? anchor : anchor?.parentElement
      return !!anchorEl?.closest('.tiptap')
    }
    const onCopy = (e: ClipboardEvent) => {
      if (!inEditor(e.target)) return
      const sel = window.getSelection()
      if (sel?.isCollapsed) return
      show(e.type === 'cut' ? 'Recortado' : 'Copiado')
    }
    const onCustomCopied = () => show('Copiado')
    document.addEventListener('copy', onCopy, true)
    document.addEventListener('cut', onCopy, true)
    window.addEventListener('noteplus:copied', onCustomCopied)
    return () => {
      document.removeEventListener('copy', onCopy, true)
      document.removeEventListener('cut', onCopy, true)
      window.removeEventListener('noteplus:copied', onCustomCopied)
      window.clearTimeout(copyToastTimerRef.current)
    }
  }, [])

  const editor = useEditor({
    immediatelyRender: false,
    autofocus: true,
    extensions: buildExtensions(),
    content: initialLoad.tabs.find((t) => t.id === initialLoad.activeId)?.content ?? emptyDoc(),
    onUpdate: ({ editor: ed }) => {
      computeOverlays(ed)
      window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => {
        const json = ed.getJSON()
        setTabs((prev) => prev.map((t) => (t.id === activeIdRef.current ? { ...t, content: json } : t)))
        setSavedAt(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))
      }, 300)
      setStatsFromText(ed.getText())
    },
    onSelectionUpdate: ({ editor: ed }) => {
      computeOverlays(ed)
      setUiTick((t) => t + 1)
      updateSelSum(ed)
      if (ed.state.selection.empty) setLinkEditing(false)
    },
    onFocus: ({ editor: ed }) => computeOverlays(ed),
  })

  useEffect(() => {
    if (editor && !isSplitViewNow()) setStatsFromText(editor.getText())
  }, [editor])

  // Drop nativo do Windows: imagem vira foto; .md/.txt abre como aba; pasta dispara a escolha;
  // arquivo comum vira caminho de texto (pílula). O drop HTML5 (ImageBlock) continua para a web.
  useEffect(() => {
    if (!editor) return
    return subscribeNativeDrop(async (paths, position) => {
      const IMAGE_DROP_RE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i
      const TEXT_DROP_RE = /\.(md|markdown|txt|text|log)$/i
      for (const p of paths) {
        if (isMediaPath(p)) { insertMedia(editor, p, position); continue }
        if (IMAGE_DROP_RE.test(p)) { await insertDroppedImage(editor, p); continue }
        if (TEXT_DROP_RE.test(p)) { await openTextPathRef.current(p); continue }
        const entries = await listTreeNative(p)
        if (entries) {
          setFolderDrop({ path: p, position })
          break
        } else {
          void insertDroppedPathText(editor, p, position)
        }
      }
    })
  }, [editor])

  // Escolhas vindas dos painéis do split (drop de pasta/texto em EditorPane).
  useEffect(() => {
    const onFolder = (e: Event) => {
      const d = (e as CustomEvent<{ path: string; position: { x: number; y: number }; editor?: Editor }>).detail
      if (d?.path) setFolderDrop({ path: d.path, position: d.position, editor: d.editor })
    }
    const onText = (e: Event) => {
      const d = (e as CustomEvent<{ path: string }>).detail
      if (d?.path) void openTextPathRef.current(d.path)
    }
    window.addEventListener('noteplus:folderdrop', onFolder)
    window.addEventListener('noteplus:open-text-file', onText)
    return () => {
      window.removeEventListener('noteplus:folderdrop', onFolder)
      window.removeEventListener('noteplus:open-text-file', onText)
    }
  }, [])

  // Arquivo aberto pelo Windows (associação .md/.txt): na abertura e em segunda instância.
  useEffect(() => {
    let unlisten: (() => void) | undefined
    let cancelled = false
    void takePendingOpenFile().then((p) => { if (p && !cancelled) void openTextPathRef.current(p) })
    void onOpenFileEvent((p) => { void openTextPathRef.current(p) }).then((un) => {
      if (cancelled) un()
      else unlisten = un
    })
    return () => { cancelled = true; unlisten?.() }
  }, [])

  // Escolhe [Inserir caminho] ou [Gerar árvore] após arrastar uma pasta (3s).
  useEffect(() => {
    if (!folderDrop) return
    const t = window.setTimeout(() => setFolderDrop(null), 3000)
    return () => window.clearTimeout(t)
  }, [folderDrop])

  const insertDroppedPath = () => {
    const fd = folderDrop
    setFolderDrop(null)
    const ed = fd?.editor ?? editor
    if (!fd || !ed) return
    void insertDroppedPathText(ed, fd.path, fd.position)
  }

  const insertDroppedTree = () => {
    const fd = folderDrop
    setFolderDrop(null)
    const ed = fd?.editor ?? editor
    if (!fd || !ed) return
    void listTreeNative(fd.path).then((entries) => {
      if (!entries) return
      const schema = ed.view.state.schema
      const node = schema.nodes.folderTree.create({
        text: treeEntriesToLines(entries),
        rootPath: fd.path,
        sizes: JSON.stringify(treeEntriesToSizes(entries)),
      })
      const para = schema.nodes.paragraph.create()
      const tr = ed.state.tr.insert(ed.state.selection.from, [node, para])
      ed.view.dispatch(tr)
      ed.view.focus()
    })
  }

  useEffect(() => {
    const onScroll = () => { if (editor) computeOverlays(editor) }
    const el = scrollRef.current
    el?.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { el?.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll) }
  }, [editor, computeOverlays])

  /* ---------- Abas ---------- */
  const onTitleChange = (v: string) => {
    setTabs((prev) => prev.map((t) => (t.id === activeIdRef.current ? { ...t, title: v } : t)))
  }

  const flushCurrent = useCallback((): NoteTab[] => {
    if (isSplitViewNow()) return flushSplitEditors()
    if (!editor) return tabsRef.current
    const json = editor.getJSON()
    const next = tabsRef.current.map((t) => (t.id === activeIdRef.current ? { ...t, content: json } : t))
    tabsRef.current = next
    setTabs(next)
    return next
  }, [editor])

  function isSplitViewNow(): boolean {
    const sp = splitRef.current
    if (!sp) return false
    if (sp.leftId && sp.rightId) return activeIdRef.current === sp.leftId || activeIdRef.current === sp.rightId
    const lone = sp.leftId ?? sp.rightId
    return lone != null && activeIdRef.current === lone
  }

  function flushSplitEditors(): NoteTab[] {
    let next = tabsRef.current
    for (const [id, ed] of Object.entries(splitEditorsRef.current)) {
      try {
        if (ed && !ed.isDestroyed) {
          const json = ed.getJSON()
          next = next.map((t) => (t.id === id ? { ...t, content: json } : t))
        }
      } catch { /* editor fechando */ }
    }
    tabsRef.current = next
    setTabs(next)
    return next
  }

  function activeEditor(): Editor | null {
    if (isSplitViewNow()) return splitEditorsRef.current[activeIdRef.current] ?? editor
    return editor
  }

  function exitSplitToSingle(preserveSplit: boolean) {
    const flushed = flushSplitEditors()
    if (!preserveSplit) { splitRef.current = null; setSplit(null) }
    const t = flushed.find((x) => x.id === activeIdRef.current)
    if (t && editor) {
      editor.commands.setContent(t.content, { emitUpdate: false })
      setStatsFromText(editor.getText())
    }
    return flushed
  }

  function cancelProvisionalSplit() {
    const sp = splitRef.current
    if (!sp || (sp.leftId && sp.rightId)) return
    exitSplitToSingle(false)
  }

  function unlinkSplit() {
    if (isSplitViewNow()) exitSplitToSingle(false)
    else { splitRef.current = null; setSplit(null) }
  }

  function persistPaneTab(id: string, json: NoteTab['content']) {
    const next = tabsRef.current.map((t) => (t.id === id ? { ...t, content: json } : t))
    tabsRef.current = next
    setTabs(next)
  }

  function onPaneEdit(id: string) {
    const sp = splitRef.current
    if (sp && (!sp.leftId || !sp.rightId) && (sp.leftId === id || sp.rightId === id)) cancelProvisionalSplit()
  }

  function onPaneFocusTab(id: string) {
    if (id !== activeIdRef.current) { activeIdRef.current = id; setActiveId(id) }
  }

  useEffect(() => {
    window.clearTimeout(provisionalTimerRef.current)
    if (!split || (split.leftId && split.rightId)) return
    provisionalTimerRef.current = window.setTimeout(() => cancelProvisionalSplit(), 15000)
    return () => window.clearTimeout(provisionalTimerRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [split])

  function switchContext(ctx: number) {
    if (ctx === activeContextRef.current) return
    const flushed = flushCurrent()
    splitRef.current = null; setSplit(null)
    setExpandedGroupId(null); setPeek(null); setTabMenu(null)
    activeContextRef.current = ctx; setActiveContextId(ctx)
    const inCtx = flushed.filter((t) => (t.contextId ?? 1) === ctx)
    const target = inCtx.find((t) => t.id === contextActiveRef.current[ctx]) ?? inCtx[0]
    setSlash(null); setTableBar(null); setCodeBar(null)
    if (!target) {
      const tab: NoteTab = { id: uid(), title: 'Sem título', content: emptyDoc(), contextId: ctx, groupId: null }
      const next = [...flushed, tab]
      tabsRef.current = next; setTabs(next)
      activeIdRef.current = tab.id; setActiveId(tab.id)
      if (editor) { editor.commands.setContent(tab.content, { emitUpdate: false }); editor.commands.focus(); setStatsFromText(editor.getText()) }
      return
    }
    activeIdRef.current = target.id; setActiveId(target.id)
    if (editor) { editor.commands.setContent(target.content, { emitUpdate: false }); editor.commands.focus(); setStatsFromText(editor.getText()) }
  }

  function addNewContextAndSwitch() {
    // Primeiro ocupa a menor vaga livre (ex.: 5 apagado volta a ser 5); só então progride.
    const used = new Set(contextsRef.current)
    let next = 1
    while (used.has(next)) next++
    setContexts((prev) => [...prev, next].sort((a, b) => a - b))
    window.setTimeout(() => switchContext(next), 0)
  }

  /**
   * Remove contexto criado pelo usuário (5º+): abas com conteúdo vão para o 1º
   * contexto (nada se perde); abas vazias efêmeras são só apagadas — vazias
   * "praticamente não existem", sem motivo para preservar (nem na lixeira).
   */
  function removeContext(ctx: number) {
    const list = contextsRef.current
    if (!isDeletableContext(list, ctx)) return
    const flushed = flushCurrent()
    const remaining = list.filter((c) => c !== ctx)
    const fallback = remaining[0]
    let moved = 0
    const droppedIds: string[] = []
    const keptAll: NoteTab[] = []
    for (const t of flushed) {
      if ((t.contextId ?? 1) !== ctx) { keptAll.push(t); continue }
      if (isEphemeralEmptyTab(t)) { droppedIds.push(t.id); continue }
      moved++
      keptAll.push({ ...t, contextId: fallback })
    }
    const cleaned = cleanupGroups(keptAll, groupsRef.current)
    const next = cleaned.tabs
    setGroups(cleaned.groups)
    tabsRef.current = next; setTabs(next)
    contextsRef.current = remaining; setContexts(remaining)
    const activeGone = !next.some((t) => t.id === activeIdRef.current)
    const sp = splitRef.current
    const spLeft = sp?.leftId ?? null
    const spRight = sp?.rightId ?? null
    if ((spLeft && droppedIds.includes(spLeft)) || (spRight && droppedIds.includes(spRight))) {
      splitRef.current = null
      setSplit(null)
    }
    if (activeGone) {
      const replacement = next.find((t) => (t.contextId ?? 1) === fallback) ?? next[0]
      if (replacement) {
        activeIdRef.current = replacement.id; setActiveId(replacement.id)
        const rc = replacement.contextId ?? 1
        activeContextRef.current = rc; setActiveContextId(rc); setExpandedGroupId(null)
        if (editor) { editor.commands.setContent(replacement.content, { emitUpdate: false }); setStatsFromText(editor.getText()) }
      }
    } else if (activeContextRef.current === ctx) {
      activeContextRef.current = fallback; setActiveContextId(fallback)
    }
    saveContexts(remaining, activeContextRef.current)
    setContextColors((prev) => {
      if (!(ctx in prev)) return prev
      const copy = { ...prev }
      delete copy[ctx]
      saveContextColors(copy)
      return copy
    })
    setCtxColorMenu(null)
    cancelPeek()
    const partes = [`Contexto ${ctx} removido.`]
    if (moved) partes.push(`${moved} aba(s) movida(s) para o contexto ${fallback}.`)
    if (droppedIds.length) partes.push(`${droppedIds.length} aba(s) vazia(s) apagada(s).`)
    flashScratch(partes.join(' '))
  }

  const switchTab = (id: string) => {
    if (!editor) return
    const sp = splitRef.current
    const solid = sp && sp.leftId && sp.rightId ? sp : null
    const member = solid && (solid.leftId === id || solid.rightId === id)
    if (isSplitViewNow()) {
      if (member) { onPaneFocusTab(id); return }
      const loneProvisional = sp && (!sp.leftId || !sp.rightId)
      const flushed = flushSplitEditors()
      if (loneProvisional) { splitRef.current = null; setSplit(null) }
      const target = flushed.find((t) => t.id === id)
      if (!target) return
      activeIdRef.current = id; setActiveId(id)
      if ((target.contextId ?? 1) !== activeContextRef.current) { activeContextRef.current = target.contextId ?? 1; setActiveContextId(target.contextId ?? 1); setExpandedGroupId(null) }
      setSlash(null); setTableBar(null); setCodeBar(null)
      editor.commands.setContent(target.content, { emitUpdate: false })
      editor.commands.focus()
      setStatsFromText(editor.getText())
      return
    }
    if (member) {
      flushCurrent()
      activeIdRef.current = id; setActiveId(id)
      setSlash(null); setTableBar(null); setCodeBar(null)
      return
    }
    if (id === activeIdRef.current) return
    const current = flushCurrent()
    const target = current.find((t) => t.id === id)
    if (!target) return
    activeIdRef.current = id
    setActiveId(id)
    setSlash(null); setTableBar(null); setCodeBar(null)
    editor.commands.setContent(target.content, { emitUpdate: false })
    editor.commands.focus()
    setStatsFromText(editor.getText())
  }

  const newTab = (prefill?: { id?: string; filePath?: string; title?: string; content?: NoteTab['content']; contextId?: number }) => {
    if (!editor) return
    if (isSplitViewNow()) { flushSplitEditors(); splitRef.current = null; setSplit(null) }
    else flushCurrent()
    const ctx = prefill?.contextId ?? activeContextRef.current
    const tab: NoteTab = { id: prefill?.id || uid(), title: prefill?.title || 'Sem título', content: prefill?.content ?? emptyDoc(), contextId: ctx, groupId: null, ...(prefill?.filePath ? { filePath: prefill.filePath } : {}) }
    const nextTabs = [...tabsRef.current, tab]
    tabsRef.current = nextTabs
    setTabs(nextTabs)
    if (ctx !== activeContextRef.current) { activeContextRef.current = ctx; setActiveContextId(ctx); setExpandedGroupId(null) }
    activeIdRef.current = tab.id
    setActiveId(tab.id)
    setSlash(null)
    editor.commands.setContent(tab.content, { emitUpdate: false })
    editor.commands.focus()
    setStatsFromText(editor.getText())
  }

  /** Converte texto puro/markdown cru em documento TipTap (um parágrafo por linha). */
  const textToDoc = (raw: string): NoteTab['content'] => ({
    type: 'doc',
    content: raw.replace(/\r\n/g, '\n').split('\n').map((line) => (
      line.trim() === ''
        ? { type: 'paragraph' }
        : { type: 'paragraph', content: [{ type: 'text', text: line }] }
    )),
  }) as NoteTab['content']

  /** Lê um .md/.txt do disco e abre como nova aba (cópia editável, sem vincular ao arquivo). */
  openTextPathRef.current = async (path: string) => {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const raw = await invoke<string>('file_read', { path })
      const base = path.split(/[\\/]/).pop() ?? path
      const title = base.replace(/\.[^.]+$/, '') || base
      const opened = /\.(md|markdown)$/i.test(base) ? fromMarkdown(raw) : { title: undefined, doc: textToDoc(raw) }
      // Arquivo criado pelo Note+ (tem ID): abre a aba já vinculada ou só foca a que já está aberta.
      const id = /\.(md|markdown)$/i.test(base) ? noteIdOf(raw) : null
      if (id) {
        const open = tabsRef.current.find((t) => t.id === id)
        if (open) { switchTab(open.id); return }
        newTab({ id, filePath: path, title: opened.title || title, content: opened.doc })
        return
      }
      newTab({ title: opened.title || title, content: opened.doc })
    } catch (err) { console.error('Não foi possível abrir o arquivo', path, err) }
  }

  /** Importar nota: .md/.txt vira aba de texto; .json exportado pelo Note+ restaura o documento. */
  const importNote = useCallback(async () => {
    setMenuOpen(false)
    try {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const picked = await open({
        multiple: false,
        directory: false,
        filters: [
          { name: 'Texto / Markdown', extensions: ['md', 'markdown', 'txt', 'text', 'log'] },
          { name: 'JSON do Note+', extensions: ['json'] },
        ],
      })
      const path = typeof picked === 'string' ? picked : picked?.[0]
      if (!path) return
      if (/\.json$/i.test(path)) {
        const { invoke } = await import('@tauri-apps/api/core')
        const raw = await invoke<string>('file_read', { path })
        try {
          const obj = JSON.parse(raw) as { title?: string; doc?: NoteTab['content'] }
          if (obj.doc && obj.doc.type === 'doc') {
            const base = path.split(/[\\/]/).pop() ?? path
            newTab({ title: obj.title?.trim() || base.replace(/\.json$/i, ''), content: obj.doc })
            return
          }
        } catch { /* não é JSON do Note+ — cai para texto */ }
      }
      await openTextPathRef.current(path)
    } catch { /* diálogo cancelado ou indisponível */ }
  }, [newTab])

  const closeTab = (id: string, ev?: React.MouseEvent) => {
    ev?.stopPropagation()
    if (tabsRef.current.length <= 1) return
    let current = tabsRef.current
    const paneEd = splitEditorsRef.current[id]
    if (paneEd && !paneEd.isDestroyed) {
      try { current = current.map((t) => (t.id === id ? { ...t, content: paneEd.getJSON() } : t)) } catch { /* noop */ }
    } else if (id === activeIdRef.current) current = flushCurrent()
    const closing = current.find((t) => t.id === id)
    if (!closing) return
    if (closing.pinned) {
      // Aba fixada não fecha: o fechar apenas desafixa.
      const next = current.map((t) => (t.id === id ? { ...t, pinned: false } : t))
      tabsRef.current = next
      setTabs(next)
      return
    }
    if (!isEmptyTab(closing)) {
      setTrash((prev) => pushTrash(prev, { title: closing.title, content: closing.content, reason: 'aba fechada' }))
    }
    const restAll = current.filter((t) => t.id !== id)
    const cleaned = cleanupGroups(restAll, groupsRef.current)
    const rest = cleaned.tabs
    setGroups(cleaned.groups)
    if (groupsRef.current.some((g) => g.id === closing.groupId) && !cleaned.groups.some((g) => g.id === closing.groupId)) setExpandedGroupId(null)
    setTabs(rest)
    tabsRef.current = rest
    const wasSplitView = isSplitViewNow()
    setSplit((prev) => (prev && (prev.leftId === id || prev.rightId === id) ? null : prev))
    if (splitRef.current && (splitRef.current.leftId === id || splitRef.current.rightId === id)) splitRef.current = null
    if (wasSplitView && id !== activeIdRef.current && editor) {
      const at = rest.find((t) => t.id === activeIdRef.current)
      if (at) { editor.commands.setContent(at.content, { emitUpdate: false }); setStatsFromText(editor.getText()) }
    }
    if (id === activeIdRef.current && editor) {
      const closingCtx = closing.contextId ?? 1
      const sameCtx = rest.filter((t) => (t.contextId ?? 1) === closingCtx)
      const idxInCtx = current.filter((t) => (t.contextId ?? 1) === closingCtx).findIndex((t) => t.id === id)
      const idx = Math.max(0, Math.min(current.findIndex((t) => t.id === id), rest.length - 1))
      const next = (sameCtx.length ? sameCtx[Math.min(Math.max(idxInCtx, 0), sameCtx.length - 1)] : undefined) ?? rest[Math.min(idx, rest.length - 1)]
      activeIdRef.current = next.id
      setActiveId(next.id)
      if ((next.contextId ?? 1) !== activeContextRef.current) { activeContextRef.current = next.contextId ?? 1; setActiveContextId(next.contextId ?? 1); setExpandedGroupId(null) }
      editor.commands.setContent(next.content, { emitUpdate: false })
      setStatsFromText(editor.getText())
    }
  }

  const clearCurrentNote = () => {
    if (!armClear) { setArmClear(true); window.setTimeout(() => setArmClear(false), 3000); return }
    setArmClear(false); setMenuOpen(false)
    const ed = activeEditor()
    if (ed) {
      const json = ed.getJSON()
      if (!isEmptyTab({ content: json, title: activeTab.title })) {
        setTrash((prev) => pushTrash(prev, { title: activeTab.title, content: json, reason: 'nota limpada' }))
      }
      ed.commands.setContent(emptyDoc())
      ed.commands.focus()
      if (ed === editor) setStatsFromText(ed.getText())
    }
    setTabs((prev) => prev.map((t) => (t.id === activeIdRef.current ? { ...t, title: 'Sem título' } : t)))
  }

  const restoreTrashItem = (item: TrashItem) => {
    setTrash((prev) => prev.filter((t) => t.id !== item.id))
    setSettingsOpen(false)
    newTab({ title: item.title, content: item.content })
  }

  /* ---------- Fixar / duplicar / modelo / cor do contexto ---------- */
  function togglePinTab(tabId: string) {
    setTabs((prev) => {
      const next = prev.map((t) => (t.id === tabId ? { ...t, pinned: !t.pinned, groupId: !t.pinned ? null : t.groupId } : t))
      tabsRef.current = next
      return next
    })
  }

  function duplicateTab(tabId: string, opts?: { asTemplateCopy?: boolean; activate?: boolean }) {
    const flushed = tabId === activeIdRef.current && !isSplitViewNow() ? flushCurrent() : isSplitViewNow() ? flushSplitEditors() : tabsRef.current
    const src = flushed.find((t) => t.id === tabId)
    if (!src) return
    const clone: NoteTab = {
      id: uid(),
      title: opts?.asTemplateCopy ? (src.title || 'Sem título') : `${src.title || 'Sem título'} cópia`,
      content: JSON.parse(JSON.stringify(src.content)) as NoteTab['content'],
      contextId: src.contextId ?? activeContextRef.current,
      groupId: null,
      pinned: false,
      isTemplate: false,
    }
    const idx = flushed.findIndex((t) => t.id === tabId)
    const next = [...flushed.slice(0, idx + 1), clone, ...flushed.slice(idx + 1)]
    tabsRef.current = next
    setTabs(next)
    if (opts?.activate !== false) {
      if (isSplitViewNow()) { splitRef.current = null; setSplit(null) }
      activeIdRef.current = clone.id
      setActiveId(clone.id)
      if ((clone.contextId ?? 1) !== activeContextRef.current) {
        activeContextRef.current = clone.contextId ?? 1
        setActiveContextId(clone.contextId ?? 1)
        setExpandedGroupId(null)
      }
      if (editor) {
        editor.commands.setContent(clone.content, { emitUpdate: false })
        editor.commands.focus()
        setStatsFromText(editor.getText())
      }
    }
  }

  function toggleTemplateTab(tabId: string) {
    setTabs((prev) => {
      const next = prev.map((t) => (t.id === tabId ? { ...t, isTemplate: !t.isTemplate } : t))
      tabsRef.current = next
      return next
    })
  }

  function setContextColor(ctx: number, color: string | null) {
    setContextColors((prev) => {
      const next = { ...prev }
      if (color) next[ctx] = color
      else delete next[ctx]
      return next
    })
    setCtxColorMenu(null)
  }

  function ctxColor(ctx: number): string {
    return contextColors[ctx] ?? defaultContextColor(ctx)
  }

  /* ---------- Backup genérico por nota (AppData / web, máx. 20, um por aba) ----------
     A mesma nota substitui o backup dela (arquivo chaveado pelo código único
     da aba). Notas salvas em arquivo ficam de fora: têm versões próprias. */
  const refreshBackups = useCallback(async () => {
    setBackups(await listBackups())
  }, [])

  const doBackupNow = useCallback(async (force = false): Promise<boolean> => {
    const flushed = flushCurrent()
    let savedAny = false
    for (const tab of flushed) {
      if (tab.filePath || isEmptyTab(tab)) continue
      const hash = tabBackupHash(tab)
      if (!force && genericHashRef.current.get(tab.id) === hash) continue
      const payload = buildTabBackup(tab, groupsRef.current, contextsRef.current, contextColorsRef.current)
      const changed = await saveTabBackup(payload)
      genericHashRef.current.set(tab.id, hash)
      if (changed) savedAny = true
    }
    if (savedAny || force) void refreshBackups()
    return savedAny
  }, [flushCurrent, refreshBackups])

  useEffect(() => { void refreshBackups() }, [refreshBackups])

  useEffect(() => {
    // Primeiro backup logo após abrir; depois a cada minuto se algo mudou.
    const first = window.setTimeout(() => { void doBackupNow() }, 4000)
    const iv = window.setInterval(() => { void doBackupNow() }, 60_000)
    const onHide = () => { if (document.visibilityState === 'hidden') void doBackupNow() }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.clearTimeout(first); window.clearInterval(iv)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [doBackupNow])

  const restoreBackupById = async (id: string) => {
    const payload: TabBackupPayload | null = await readBackup(id)
    if (!payload?.tab) { setBackupMsg('Não consegui abrir este backup.'); return }
    if (armRestoreBackup !== id) {
      setArmRestoreBackup(id)
      setBackupMsg(`Clique de novo em Restaurar para voltar a nota “${payload.tab.title || 'Sem título'}” ao backup de ${new Date(payload.savedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.`)
      window.setTimeout(() => { setArmRestoreBackup((cur) => (cur === id ? null : cur)) }, 4000)
      return
    }
    setArmRestoreBackup(null)
    // Estado atual da nota vira o backup dela antes de trocar (não se perde).
    await doBackupNow(true)
    const flushed = flushCurrent()
    // Backup guarda imagens só pelo endereço: relê os arquivos locais agora.
    const backupTab = await recoverBackupImages(payload.tab)
    const existing = flushed.find((t) => t.id === backupTab.id)
    const restored: NoteTab = {
      ...backupTab,
      // Se a nota foi vinculada a arquivo depois do backup, o vínculo fica.
      filePath: existing?.filePath ?? backupTab.filePath,
      pinned: backupTab.pinned === true,
      isTemplate: backupTab.isTemplate === true,
    }
    // Garante contexto/grupo da nota restaurada.
    const ctxId = typeof restored.contextId === 'number' ? restored.contextId : contextsRef.current[0]
    if (!contextsRef.current.includes(ctxId)) {
      contextsRef.current = [...contextsRef.current, ctxId]
      setContexts(contextsRef.current)
      saveContexts(contextsRef.current, ctxId)
    }
    restored.contextId = ctxId
    if (restored.groupId && !groupsRef.current.some((g) => g.id === restored.groupId)) {
      const g = payload.groups.find((x) => x.id === restored.groupId)
      if (g) { groupsRef.current = [...groupsRef.current, g]; setGroups(groupsRef.current) }
      else restored.groupId = null
    }
    if (payload.contextColors) {
      setContextColors((prev) => ({ ...payload.contextColors, ...prev }))
    }
    const next = existing
      ? flushed.map((t) => (t.id === restored.id ? restored : t))
      : [...flushed, restored]
    tabsRef.current = next
    setTabs(next)
    genericHashRef.current.delete(restored.id)
    // Troca para a aba restaurada.
    if (isSplitViewNow()) { splitRef.current = null; setSplit(null); splitEditorsRef.current = {} }
    activeContextRef.current = ctxId; setActiveContextId(ctxId)
    activeIdRef.current = restored.id; setActiveId(restored.id)
    setExpandedGroupId(null)
    setSettingsOpen(false)
    if (editor) {
      editor.commands.setContent(restored.content, { emitUpdate: false })
      editor.commands.focus()
      setStatsFromText(editor.getText())
    }
    setBackupMsg(`Backup de “${restored.title || 'Sem título'}” restaurado.`)
    flashScratch('Backup da nota restaurado — imagens voltaram pelos endereços salvos (arquivo/link).')
    lastBackupHashRef.current = ''
  }

  /* ---------- Nota salva em arquivo + versões próprias ---------- */
  const saveFileTabNow = useCallback(async (tab: NoteTab) => {
    if (fileSaveInFlightRef.current.has(tab.id)) return false
    fileSaveInFlightRef.current.add(tab.id)
    try { return await saveTabToFile(tab) } finally {
      fileSaveInFlightRef.current.delete(tab.id)
      setDirtyIds((d) => d.filter((id) => id !== tab.id))
    }
  }, [])

  // Notas em arquivo só gravam ao salvar (Ctrl+S ou botão); aqui só se detecta o que mudou.
  useEffect(() => {
    if (!editor) return
    const timer = window.setTimeout(() => {
      const linked = tabsRef.current.filter((t) => t.filePath)
      void Promise.all(linked.map(async (t) => ((await isTabDirty(t)) ? t.id : null))).then((ids) => {
        const next = ids.filter((id): id is string => !!id)
        setDirtyIds((prev) => (prev.length === next.length && prev.every((id, i) => id === next[i]) ? prev : next))
      })
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [tabs, editor])

  /** Ctrl+S / botão Salvar: nota em arquivo atualiza o arquivo; sem arquivo, abre a janela "Salvar como" do Windows. */
  async function saveActiveNote() {
    const id = activeIdRef.current
    const flushed = isSplitViewNow() ? flushSplitEditors() : flushCurrent()
    const tab = flushed.find((t) => t.id === id)
    if (!tab) return
    if (!tab.filePath) { await linkTabToFile(id); return }
    const saved = await saveFileTabNow(tab)
    flashScratch(saved ? 'Arquivo atualizado.' : 'O arquivo já estava atualizado.')
  }

  closeRequestRef.current = async (e) => {
    if (allowCloseRef.current || readUi('background', false) || !tabsRef.current.some((t) => t.filePath)) return
    e.preventDefault()
    const flushed = isSplitViewNow() ? flushSplitEditors() : flushCurrent()
    const dirty = (await Promise.all(flushed.filter((t) => t.filePath).map(async (t) => ((await isTabDirty(t)) ? t.id : null)))).filter((id): id is string => !!id)
    if (!dirty.length) { allowCloseRef.current = true; void tauriClose(); return }
    setDirtyIds(dirty)
    setClosePrompt(true)
  }
  useEffect(() => {
    if (!isTauri) return
    let off: (() => void) | undefined
    void import('@tauri-apps/api/window').then(({ getCurrentWindow }) =>
      getCurrentWindow().onCloseRequested((e) => closeRequestRef.current(e))).then((un) => { off = un })
    return () => off?.()
  }, [])

  async function closeAnswer(choice: 'save' | 'discard' | 'cancel') {
    setClosePrompt(false)
    if (choice === 'cancel') return
    if (choice === 'save') {
      const flushed = isSplitViewNow() ? flushSplitEditors() : flushCurrent()
      const ok = await Promise.all(flushed.filter((t) => dirtyIds.includes(t.id)).map((t) => saveFileTabNow(t).then(() => true, () => false)))
      if (ok.includes(false)) { flashScratch('Não foi possível salvar todas as notas.'); return }
    }
    allowCloseRef.current = true
    void tauriClose()
  }

  async function linkTabToFile(tabId: string, knownPath?: string) {
    const flushed = tabId === activeIdRef.current && !isSplitViewNow() ? flushCurrent() : tabsRef.current
    const src = flushed.find((t) => t.id === tabId)
    if (!src) return
    const path = knownPath ?? await pickFilePath(src)
    if (!path) return
    const updated: NoteTab = { ...src, filePath: path }
    const next = flushed.map((t) => (t.id === tabId ? updated : t))
    tabsRef.current = next
    setTabs(next)
    genericHashRef.current.delete(tabId)
    const saved = await saveFileTabNow(updated)
    if (!isTauri) {
      // Na web o "arquivo" é simulado; baixa o arquivo uma vez na vinculação.
      download(fileDisplayName(path), await saveTabSerializedForWeb(updated), mimeForPath(path))
    }
    flashScratch(saved ? `Nota vinculada a ${fileDisplayName(path)} — salvamento automático no arquivo.` : `Nota vinculada a ${fileDisplayName(path)}.`)
  }

  async function saveTabSerializedForWeb(tab: NoteTab): Promise<string> {
    // Mesmo caminho do salvamento em arquivo: imagens remotas embutidas (data:).
    const embedded = { ...tab, content: await embedRemoteImages(tab.content) }
    return serializeTab(embedded, tab.filePath ? formatOfPath(tab.filePath) : 'md')
  }

  function mimeForPath(path: string): string {
    if (path.endsWith('.html')) return 'text/html;charset=utf-8'
    if (path.endsWith('.json')) return 'application/json'
    return 'text/markdown;charset=utf-8'
  }

  function unlinkTabFromFile(tabId: string) {
    const next = tabsRef.current.map((t) => {
      if (t.id !== tabId) return t
      const copy = { ...t }
      delete copy.filePath
      return copy
    })
    tabsRef.current = next
    setTabs(next)
    genericHashRef.current.delete(tabId)
    void doBackupNow(true)
    flashScratch('Nota desvinculada do arquivo — voltou ao backup genérico. As versões continuam guardadas.')
  }

  async function openVersions(tabId: string) {
    const tab = tabsRef.current.find((t) => t.id === tabId)
    if (!tab) return
    // Garante que o estado atual já está salvo/versioando antes de listar.
    if (tab.filePath) await saveFileTabNow(tab)
    setVersionsFor(tab)
    setArmVersionId(null)
    setVersionEntries(await listVersions(tabId))
  }

  async function restoreVersion(entry: VersionEntry) {
    if (armVersionId !== entry.id) {
      setArmVersionId(entry.id)
      window.setTimeout(() => setArmVersionId((cur) => (cur === entry.id ? null : cur)), 4000)
      return
    }
    setArmVersionId(null)
    const payload = await readVersion(entry.tabId, entry.id)
    if (!payload) { flashScratch('Não consegui abrir esta versão.'); return }
    const tabId = entry.tabId
    const flushed = tabId === activeIdRef.current && !isSplitViewNow() ? flushCurrent() : tabsRef.current
    const cur = flushed.find((t) => t.id === tabId)
    if (!cur) { flashScratch('A aba desta versão não existe mais.'); return }
    const restored: NoteTab = { ...cur, title: payload.title || cur.title, content: payload.doc }
    const next = flushed.map((t) => (t.id === tabId ? restored : t))
    tabsRef.current = next
    setTabs(next)
    if (tabId === activeIdRef.current && editor && !isSplitViewNow()) {
      editor.commands.setContent(restored.content, { emitUpdate: false })
      editor.commands.focus()
      setStatsFromText(editor.getText())
    } else if (tabId === activeIdRef.current) {
      switchTab(tabId)
    }
    // Salva no arquivo (cria versão do estado atual antes, pela dedup normal).
    await saveFileTabNow(restored)
    genericHashRef.current.delete(tabId)
    setVersionsFor(null)
    flashScratch(`Versão de ${new Date(entry.savedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} restaurada.`)
  }

  /* ---------- Busca avançada (Ctrl+F / Ctrl+H) ---------- */
  function searchCoreOf(s: SearchOptions): SearchCoreOptions {
    return { caseSensitive: s.caseSensitive, wholeWord: s.wholeWord, useRegex: s.useRegex, ignoreDiacritics: s.ignoreDiacritics }
  }
  const patchSrch = (p: Partial<SearchOptions>) => setSrch((s) => ({ ...s, ...p }))

  useEffect(() => {
    try { localStorage.setItem(LS.searchOpts, JSON.stringify(srch)) } catch { /* sem armazenamento */ }
  }, [srch])

  useEffect(() => {
    if (!editor) return
    const h = () => setDocTick((t) => t + 1)
    editor.on('update', h)
    return () => { editor.off('update', h) }
  }, [editor])

  const searchData = useMemo(() => {
    const empty: { error: string | null; unified: UnifiedMatch[]; perTab: PerTabCount[]; activeDocMatches: DocMatch[]; activeResult: MatchResult | null; effectiveIdx: number } =
      { error: null, unified: [], perTab: [], activeDocMatches: [], activeResult: null, effectiveIdx: 0 }
    if (!searchOpen || !srch.query) return empty
    const core = searchCoreOf(srch)
    const activeIdNow = activeIdRef.current
    const ed = activeEditor()
    let activeDocMatches: DocMatch[] = []
    let activeResult: MatchResult | null = null
    let error: string | null = null
    if (ed) {
      const inDoc = findMatchesInDoc(ed.state.doc, srch.query, core)
      activeDocMatches = inDoc.docMatches
      activeResult = inDoc.result
      error = inDoc.result.error
    }
    const unified: UnifiedMatch[] = []
    const perTab: PerTabCount[] = []
    const tabIds = srch.allTabs ? tabsRef.current.map((t) => t.id) : [activeIdNow]
    for (const tabId of tabIds) {
      const firstGlobal = unified.length
      let count = 0
      if (tabId === activeIdNow) {
        for (let i = 0; i < activeDocMatches.length; i++) unified.push({ tabId, localIndex: i, match: activeDocMatches[i] })
        count = activeDocMatches.length
      } else {
        const tab = tabsRef.current.find((t) => t.id === tabId)
        if (tab) {
          const mapData = buildJsonText(tab.content)
          const res = findMatches(mapData.text, srch.query, core)
          if (res.error && !error) error = res.error
          const valid = res.matches.filter((m) => jsonMatchValid(mapData, m))
          for (let i = 0; i < valid.length; i++) unified.push({ tabId, localIndex: i, match: valid[i] })
          count = valid.length
        }
      }
      const title = tabId === activeIdNow
        ? (activeTab?.title || 'Sem título')
        : (tabsRef.current.find((t) => t.id === tabId)?.title || 'Sem título')
      perTab.push({ tabId, title, count, firstGlobal })
    }
    let effectiveIdx = currentIdx
    if (ed && unified.length) {
      const sel = ed.state.selection
      const local = activeDocMatches.findIndex((m) => sel.from >= m.from && sel.from < m.to)
      if (local >= 0) {
        const g = unified.findIndex((u) => u.tabId === activeIdNow && u.localIndex === local)
        if (g >= 0) effectiveIdx = g
      }
    }
    effectiveIdx = unified.length ? Math.max(0, Math.min(effectiveIdx, unified.length - 1)) : 0
    return { error, unified, perTab, activeDocMatches, activeResult, effectiveIdx }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen, srch, activeId, tabs, docTick, uiTick, currentIdx, editor, split])

  const searchTotal = searchData.unified.length
  useEffect(() => {
    if (searchTotal > 0 && currentIdx >= searchTotal) setCurrentIdx(searchTotal - 1)
  }, [searchTotal, currentIdx])

  // Enquanto digita na busca: salta (seleciona + rola) para a ocorrência na aba atual.
  const lastQueryJumpRef = useRef('')
  useEffect(() => {
    if (!searchOpen || !srch.query || searchData.error || !searchData.activeDocMatches.length) return
    const key = `${srch.query}|${srch.caseSensitive}|${srch.wholeWord}|${srch.ignoreDiacritics}|${srch.useRegex}|${activeId}`
    if (lastQueryJumpRef.current === key) return
    lastQueryJumpRef.current = key
    const ed = activeEditor()
    if (!ed) return
    const cursor = ed.state.selection.from
    let local = searchData.activeDocMatches.findIndex((m) => m.from >= cursor)
    if (local < 0) local = 0
    if (selectLocalMatch(local)) setCurrentIdx(globalForLocal(local))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen, srch.query, srch.caseSensitive, srch.wholeWord, srch.ignoreDiacritics, srch.useRegex, activeId, searchData.activeDocMatches, searchData.error])

  useEffect(() => {
    const ed = activeEditor()
    if (!ed) return
    const cur = searchOpen && searchData.unified.length ? searchData.unified[searchData.effectiveIdx] : undefined
    const ranges = searchOpen
      ? searchData.activeDocMatches.map((m, i) => ({ from: m.from, to: m.to, current: !!cur && cur.tabId === activeIdRef.current && cur.localIndex === i }))
      : []
    const key = ranges.map((r) => `${r.from}:${r.to}${r.current ? '*' : ''}`).join(',')
    if (key === lastDecoKeyRef.current) return
    lastDecoKeyRef.current = key
    setSearchDecorations(ed.view, ranges)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, searchOpen, searchData])

  function selectLocalMatch(localIndex: number): boolean {
    const ed = activeEditor()
    if (!ed || !srch.query) return false
    const { docMatches } = findMatchesInDoc(ed.state.doc, srch.query, searchCoreOf(srch))
    const m = docMatches[localIndex]
    if (!m) return false
    ed.commands.setTextSelection({ from: m.from, to: m.to })
    scrollEditorToPos(ed, m.from)
    return true
  }

  function globalForLocal(localIndex: number): number {
    const pt = searchData.perTab.find((p) => p.tabId === activeIdRef.current)
    return (pt ? pt.firstGlobal : 0) + localIndex
  }

  function flashSearch(msg: string) {
    setReplaceFlash(msg)
    window.clearTimeout(replaceFlashTimerRef.current)
    replaceFlashTimerRef.current = window.setTimeout(() => setReplaceFlash(''), 3500)
  }

  function doReplaceLocal(localIndex: number) {
    const ed = activeEditor()
    if (!ed || !srch.query) return
    const core = searchCoreOf(srch)
    const { result, docMatches } = findMatchesInDoc(ed.state.doc, srch.query, core)
    const m = docMatches[localIndex]
    if (!m) return
    const newText = expandReplacement(result, m, srch.replacement, srch.useRegex, srch.preserveCase)
    const tr = ed.state.tr
    const nodeAt = ed.state.doc.nodeAt(m.from)
    if (nodeAt && nodeAt.isText && nodeAt.text != null && m.from + nodeAt.text.length >= m.to) {
      tr.replaceWith(m.from, m.to, ed.schema.text(newText, nodeAt.marks))
    } else {
      tr.replaceWith(m.from, m.to, ed.schema.text(newText))
    }
    ed.view.dispatch(tr)
    // avança para a próxima ocorrência depois do texto substituído (sem reler o que acabou de entrar)
    const after = findMatchesInDoc(ed.state.doc, srch.query, core)
    const replaceEnd = m.from + newText.length
    let chosen = after.docMatches.findIndex((d) => d.from >= replaceEnd)
    if (chosen < 0 && after.docMatches.length) chosen = 0
    if (chosen >= 0) {
      const dm = after.docMatches[chosen]
      ed.commands.setTextSelection({ from: dm.from, to: dm.to })
      scrollEditorToPos(ed, dm.from)
      setCurrentIdx(globalForLocal(chosen))
    } else {
      setCurrentIdx(0)
    }
  }

  function goToGlobal(idx: number, action: 'select' | 'replace' = 'select') {
    const total = searchData.unified.length
    if (!total) return
    const wrapped = ((idx % total) + total) % total
    setCurrentIdx(wrapped)
    const t = searchData.unified[wrapped]
    if (t.tabId === activeIdRef.current) {
      if (action === 'replace') doReplaceLocal(t.localIndex)
      else selectLocalMatch(t.localIndex)
    } else {
      pendingJumpRef.current = { tabId: t.tabId, localIndex: t.localIndex, action }
      switchTab(t.tabId)
    }
  }

  function replaceCurrent() {
    const t = searchData.unified[searchData.effectiveIdx]
    if (!t) return
    if (t.tabId === activeIdRef.current) doReplaceLocal(t.localIndex)
    else goToGlobal(searchData.effectiveIdx, 'replace')
  }

  function doReplaceAll() {
    const ed = activeEditor()
    if (!ed || !srch.query) return
    const core = searchCoreOf(srch)
    const flushed = flushCurrent()
    let total = 0
    const inDoc = findMatchesInDoc(ed.state.doc, srch.query, core)
    if (inDoc.docMatches.length) {
      const tr = ed.state.tr
      for (let i = inDoc.docMatches.length - 1; i >= 0; i--) {
        const m = inDoc.docMatches[i]
        const nt = expandReplacement(inDoc.result, m, srch.replacement, srch.useRegex, srch.preserveCase)
        const nodeAt = ed.state.doc.nodeAt(m.from)
        if (nodeAt && nodeAt.isText && nodeAt.text != null && m.from + nodeAt.text.length >= m.to) {
          tr.replaceWith(m.from, m.to, ed.schema.text(nt, nodeAt.marks))
        } else {
          tr.replaceWith(m.from, m.to, ed.schema.text(nt))
        }
        total++
      }
      ed.view.dispatch(tr)
    }
    if (srch.allTabs) {
      let changed = false
      const next = flushed.map((t) => {
        if (t.id === activeIdRef.current) return t
        const cloned = structuredClone(t.content)
        const mapData = buildJsonText(cloned)
        const res = findMatches(mapData.text, srch.query, core)
        if (res.error || !res.matches.length) return t
        const valid = res.matches.filter((m) => jsonMatchValid(mapData, m))
        if (!valid.length) return t
        const n = applyReplacementsToJsonMap(mapData, valid, (m) => expandReplacement(res, m, srch.replacement, srch.useRegex, srch.preserveCase))
        if (!n) return t
        changed = true
        total += n
        return { ...t, content: cloned }
      })
      if (changed) {
        tabsRef.current = next
        setTabs(next)
      }
    }
    setCurrentIdx(0)
    flashSearch(`Substituídas ${total} ${total === 1 ? 'ocorrência' : 'ocorrências'}`)
    selectLocalMatch(0)
  }

  useEffect(() => {
    const p = pendingJumpRef.current
    if (!p || !searchOpen || p.tabId !== activeIdRef.current) return
    pendingJumpRef.current = null
    if (p.action === 'replace') doReplaceLocal(p.localIndex)
    else selectLocalMatch(p.localIndex)
    window.setTimeout(() => {
      const el = replaceMode ? (replaceInputRef.current ?? findInputRef.current) : findInputRef.current
      el?.focus()
      if (!replaceMode) findInputRef.current?.select()
    }, 30)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, searchOpen, docTick])

  function openSearch(withReplace: boolean) {
    const ed = activeEditor()
    if (ed && !searchOpenRef.current) {
      const sel = ed.state.selection
      if (!sel.empty) {
        const txt = ed.state.doc.textBetween(sel.from, sel.to, '\n').trim()
        if (txt && txt.length <= 200) {
          const firstLine = txt.split('\n')[0].trim()
          if (firstLine) setSrch((s) => ({ ...s, query: firstLine }))
        }
      }
    }
    setSearchOpen(true)
    searchOpenRef.current = true
    if (withReplace) setReplaceMode(true)
    window.setTimeout(() => {
      const el = withReplace ? (replaceInputRef.current ?? findInputRef.current) : findInputRef.current
      el?.focus()
      el?.select()
    }, 30)
  }

  function closeSearch() {
    setSearchOpen(false)
    searchOpenRef.current = false
    pendingJumpRef.current = null
    const ed = activeEditor()
    if (ed) {
      setSearchDecorations(ed.view, [])
      lastDecoKeyRef.current = ''
      ed.commands.focus()
    }
  }

  function stepSearch(dir: 1 | -1) {
    const total = searchData.unified.length
    if (!total) return
    const ed = activeEditor()
    if (!ed) { goToGlobal(searchData.effectiveIdx + dir); return }
    const cursor = ed.state.selection.from
    const selInActiveMatch = searchData.activeDocMatches.some((m) => cursor >= m.from && cursor < m.to)
    if (selInActiveMatch) { goToGlobal(searchData.effectiveIdx + dir); return }
    const base = searchData.perTab.find((p) => p.tabId === activeIdRef.current)?.firstGlobal ?? 0
    if (dir === 1) {
      const local = searchData.activeDocMatches.findIndex((m) => m.from >= cursor)
      goToGlobal(local >= 0 ? base + local : 0)
    } else {
      let local = -1
      for (let i = searchData.activeDocMatches.length - 1; i >= 0; i--) {
        if (searchData.activeDocMatches[i].to <= cursor) { local = i; break }
      }
      goToGlobal(local >= 0 ? base + local : total - 1)
    }
  }

  const srchToggleCls = (on: boolean) =>
    `flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] transition ${on ? 'bg-blue-600 font-medium text-white shadow' : 'bg-black/5 opacity-70 hover:opacity-100 dark:bg-white/10'}`
  const srchIconBtnCls = 'flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md bg-black/5 transition hover:bg-black/10 disabled:opacity-35 dark:bg-white/10 dark:hover:bg-white/20'

  /* ---------- Exportar / imagem ---------- */
  const exportMd = useCallback(async () => {
    const flushed = flushCurrent()
    const t = flushed.find((x) => x.id === activeIdRef.current) ?? tabsRef.current.find((x) => x.id === activeIdRef.current)
    if (!t) return
    download(`${slug(t.title)}.md`, toFile(await embedRemoteImages(t.content), t.title), 'text/markdown;charset=utf-8')
    setMenuOpen(false)
  }, [flushCurrent])

  const exportJson = useCallback(async () => {
    const flushed = flushCurrent()
    const t = flushed.find((x) => x.id === activeIdRef.current) ?? tabsRef.current.find((x) => x.id === activeIdRef.current)
    if (!t) return
    download(`${slug(t.title)}.json`, JSON.stringify({ title: t.title, exportedAt: new Date().toISOString(), doc: await embedRemoteImages(t.content) }, null, 2), 'application/json')
    setMenuOpen(false)
  }, [flushCurrent])

  const exportHtml = useCallback(async () => {
    const flushed = flushCurrent()
    const t = flushed.find((x) => x.id === activeIdRef.current) ?? tabsRef.current.find((x) => x.id === activeIdRef.current)
    if (!t) return
    download(`${slug(t.title)}.html`, toHTML(await embedRemoteImages(t.content), t.title), 'text/html;charset=utf-8')
    setMenuOpen(false)
  }, [flushCurrent])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (mod && key === 's') { e.preventDefault(); void saveActiveNote(); return }
      if (mod && key === 'f') { e.preventDefault(); openSearch(false); return }
      if (mod && key === 'h') { e.preventDefault(); openSearch(true); return }
      if (e.key === 'Escape' && searchOpenRef.current) { closeSearch(); return }
      if (e.altKey && searchOpenRef.current && searchPanelRef.current?.contains(document.activeElement)) {
        if (key === 'c') { e.preventDefault(); setSrch((s) => ({ ...s, caseSensitive: !s.caseSensitive })) }
        else if (key === 'w') { e.preventDefault(); setSrch((s) => ({ ...s, wholeWord: !s.wholeWord })) }
        else if (key === 'r') { e.preventDefault(); setSrch((s) => ({ ...s, useRegex: !s.useRegex })) }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [exportMd])

  useEffect(() => {
    if (!indexOpen && !versionsFor) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setIndexOpen(false); setVersionsFor(null) } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [indexOpen, versionsFor])

  const pickImage = () => {
    const ed = activeEditor()
    if (!ed) return
    pendingImagePosRef.current = ed.state.selection.from
    setMenuOpen(false)
    fileInputRef.current?.click()
  }

  const onImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const ed = activeEditor()
    if (!file || !ed) return
    const src = await processImageFile(file)
    const pos = Math.min(pendingImagePosRef.current ?? ed.state.selection.from, ed.state.doc.content.size)
    // Os dois nós entram juntos: inserir o parágrafo depois substituiria a imagem recém-selecionada.
    ed.chain().focus().insertContentAt(pos, [{ type: 'imageBlock', attrs: { src, sourcePath: fileSourcePath(file) } }, { type: 'paragraph' }]).scrollIntoView().run()
  }

  /* ---------- Menu "/" ---------- */
  const slashItemsList: SlashItem[] = [
    { id: 'text', label: 'Texto', hint: 'Parágrafo', keywords: 'texto paragrafo simples', icon: <Type size={15} />, run: (e) => { e.chain().focus().setParagraph().run() } },
    { id: 'h1', label: 'Título grande', hint: '# Título', keywords: 'titulo grande h1 cabecalho', icon: <Heading1 size={15} />, run: (e) => { e.chain().focus().toggleHeading({ level: 1 }).run() } },
    { id: 'h2', label: 'Subtítulo', hint: '## Seção', keywords: 'subtitulo h2 secao cabecalho recolher', icon: <Heading2 size={15} />, run: (e) => { e.chain().focus().toggleHeading({ level: 2 }).run() } },
    { id: 'task', label: 'Checklist', hint: '- [ ] tarefa', keywords: 'checklist tarefa checkbox caixa marcar', icon: <CheckSquare size={15} />, run: (e) => { e.chain().focus().toggleTaskList().run() } },
    { id: 'progress', label: 'Barra de progresso', hint: 'Slider 0–100%', keywords: 'barra progresso slider porcentagem percentagem andamento meta', icon: <Gauge size={15} />, run: (e) => { e.chain().focus().insertProgress({ label: 'Nova tarefa', value: 0 }).run() } },
    { id: 'image', label: 'Imagem', hint: 'Foto / upload', keywords: 'imagem foto figura upload arquivo pic picture', icon: <ImagePlus size={15} />, run: () => { pickImage() } },
    { id: 'columns', label: 'Duas colunas', hint: 'Divisória vertical', keywords: 'colunas divisor vertical duas lado a lado split', icon: <Columns3 size={15} />, run: (e) => { e.chain().focus().insertColumns().run() } },
    { id: 'callout-idea', label: 'Destaque — Ideia', hint: 'Caixa azul', keywords: 'callout aviso destaque caixa ideia insight azul nota', icon: <Lightbulb size={15} />, run: (e) => { e.chain().focus().insertCallout('idea' as CalloutKind).run() } },
    { id: 'callout-warn', label: 'Destaque — Aviso', hint: 'Caixa amarela', keywords: 'callout aviso destaque caixa atencao alerta amarelo', icon: <TriangleAlert size={15} />, run: (e) => { e.chain().focus().insertCallout('warn' as CalloutKind).run() } },
    { id: 'callout-bug', label: 'Destaque — Bug', hint: 'Caixa vermelha', keywords: 'callout bug destaque caixa erro problema vermelho', icon: <Bug size={15} />, run: (e) => { e.chain().focus().insertCallout('bug' as CalloutKind).run() } },
    { id: 'table', label: 'Tabela', hint: '2 col × 3 lin', keywords: 'tabela grade linhas colunas planilha', icon: <Table2 size={15} />, run: (e) => { e.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run() } },
    { id: 'code', label: 'Código', hint: 'Bloco destacado', keywords: 'codigo code bloco snippet programacao', icon: <Code2 size={15} />, run: (e) => { e.chain().focus().toggleCodeBlock().run() } },
    { id: 'quote', label: 'Citação', hint: '> nota', keywords: 'citacao quote nota destaque >', icon: <Quote size={15} />, run: (e) => { e.chain().focus().toggleBlockquote().run() } },
    { id: 'divider', label: 'Divisor', hint: '---', keywords: 'divisor linha separador horizontal ---', icon: <SeparatorHorizontal size={15} />, run: (e) => { e.chain().focus().setHorizontalRule().run() } },
    { id: 'calc', label: 'Calculadora', hint: '= 2+3*4 → Tab', keywords: 'calculadora conta soma multiplicar matematica igual resultado', icon: <Calculator size={15} />, run: (e) => { e.chain().focus().insertContent('= ').run() } },
    { id: 'countdown', label: 'Contagem regressiva', hint: 'Prazo com dias restantes', keywords: 'prazo contagem regressiva countdown data vencimento faltam dias entrega deadline', icon: <CalendarClock size={15} />, run: (e) => { e.chain().focus().insertCountdown().run() } },
    { id: 'timer', label: 'Timer / Cronômetro', hint: 'Pomodoro alternável ▶ 25:00', keywords: 'timer cronometro temporizador pomodoro foco tempo contagem contar minutos', icon: <Timer size={15} />, run: (e) => { e.chain().focus().insertFocusTimer().run() } },
    { id: 'foldertree', label: 'Árvore de pastas', hint: 'Estrutura do projeto', keywords: 'arvore tree pastas pasta estrutura diretorio projeto readme arquivos', icon: <FolderOpen size={15} />, run: (e) => { e.chain().focus().insertFolderTree().run() } },
  ]
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const filteredSlash = slash
    ? slashItemsList.filter((it) => norm(`${it.label} ${it.hint} ${it.keywords}`).includes(norm(slash.query)))
    : []
  useEffect(() => { setSlashIndex(0) }, [slash?.query])

  const runSlash = useCallback((item: SlashItem) => {
    if (!editor || !slash) return
    if (item.id === 'image') {
      editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run()
      setSlash(null)
      pendingImagePosRef.current = slash.from
      fileInputRef.current?.click()
      return
    }
    editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run()
    item.run(editor)
    setSlash(null)
    window.setTimeout(() => editor.commands.focus(), 0)
  }, [editor, slash])

  useEffect(() => {
    if (!slash || !filteredSlash.length) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSlashIndex((i) => (i + 1) % filteredSlash.length) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setSlashIndex((i) => (i - 1 + filteredSlash.length) % filteredSlash.length) }
      else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); runSlash(filteredSlash[Math.min(slashIndex, filteredSlash.length - 1)]) }
      else if (e.key === 'Escape') setSlash(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [slash, filteredSlash, slashIndex, runSlash])

  /* ---------- Bubble (negrito/link) ---------- */
  const applyLink = () => {
    if (!editor) return
    const url = normalizeUrl(linkUrl)
    if (!url) editor.chain().focus().unsetLink().run()
    else editor.chain().focus().setLink({ href: url }).run()
    setLinkEditing(false)
  }
  const openBubbleLink = () => {
    const href = editor?.getAttributes('link').href as string | undefined
    if (href) window.open(href, '_blank', 'noopener,noreferrer')
  }

  /** Ao fechar: apaga contextos do usuário (5º+) sem texto (com suas abas vazias). */
  const pruneEmptyContextsNow = useCallback(() => {
    try {
      const tabsNow = flushCurrent()
      const pruned = collectEmptyCustomPrune(contextsRef.current, tabsNow)
      if (pruned.contexts.length !== contextsRef.current.length || pruned.tabs.length !== tabsNow.length) {
        contextsRef.current = pruned.contexts
        setContexts(pruned.contexts)
        tabsRef.current = pruned.tabs
        setTabs(pruned.tabs)
        const activeNow = pruned.tabs.some((t) => t.id === activeIdRef.current) ? activeIdRef.current : pruned.tabs[0]?.id
        if (activeNow) { activeIdRef.current = activeNow; setActiveId(activeNow) }
        saveContexts(pruned.contexts, pruned.contexts.includes(activeContextRef.current) ? activeContextRef.current : pruned.contexts[0])
        if (activeNow) saveTabs(pruned.tabs, activeNow)
      }
    } catch { /* noop */ }
  }, [flushCurrent])

  useEffect(() => {
    const onUnload = () => pruneEmptyContextsNow()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [pruneEmptyContextsNow])

  const onClose = () => { pruneEmptyContextsNow(); if (isTauri) void tauriClose(); else setClosedWeb(true) }
  const onMin = () => { if (ghostRef.current) setGhostBoth(false); if (isTauri) void tauriMinimize(); else setMinWeb((v) => !v) }
  const onToggleMaximize = async () => {
    if (isTauri) {
      // Trava anti-duplo-disparo: clique + duplo-clique do header ou clique
      // duplo rápido no botão alternariam duas vezes (efeito "vai e volta").
      if (maxToggleLockRef.current) return
      maxToggleLockRef.current = true
      window.setTimeout(() => { maxToggleLockRef.current = false }, 450)
      const cur = await tauriIsMaximized()
      const target = cur === null ? !maximized : !cur
      const m = await tauriSetMaximized(target)
      if (m !== null) setMaximized(m)
      return
    }
    setMaximized((v) => !v)
    setWebSize(null)
  }

  /* ---------- Peek (hover prolongado em stack/contexto) ---------- */
  function previewItems(list: NoteTab[]) {
    return list.map((t) => ({
      title: t.title || 'Sem título',
      preview: docTextLines(t.content).slice(0, 2).join(' · ') || '(sem texto)',
    }))
  }
  function schedulePeek(title: string, list: NoteTab[], el: HTMLElement) {
    window.clearTimeout(peekTimerRef.current)
    if (!list.length) return
    const items = previewItems(list)
    peekTimerRef.current = window.setTimeout(() => {
      const r = el.getBoundingClientRect()
      setPeek({
        title, items,
        x: clamp(r.right + 6, 6, Math.max(6, window.innerWidth - 236)),
        y: clamp(r.top, 6, Math.max(6, window.innerHeight - 150)),
      })
    }, 500)
  }
  function cancelPeek() { window.clearTimeout(peekTimerRef.current); setPeek(null) }

  /* ---------- Grupos / contextos (ações) ---------- */
  function applyGroupResult(nextTabs: NoteTab[], nextGroups: TabGroup[]) {
    const cleaned = cleanupGroups(nextTabs, nextGroups)
    tabsRef.current = cleaned.tabs; setTabs(cleaned.tabs)
    groupsRef.current = cleaned.groups; setGroups(cleaned.groups)
  }
  function groupTabWithActive(tabId: string) {
    const targetId = activeIdRef.current !== tabId
      ? activeIdRef.current
      : tabsRef.current.find((t) => t.id !== tabId && (t.contextId ?? 1) === activeContextRef.current)?.id
    if (!targetId) return
    const res = groupTabs(tabsRef.current, groupsRef.current, tabId, targetId)
    applyGroupResult(res.tabs, res.groups)
    setExpandedGroupId(null)
  }
  function addTabToGroup(tabId: string, gid: string) {
    applyGroupResult(tabsRef.current.map((t) => (t.id === tabId ? { ...t, groupId: gid } : t)), groupsRef.current)
    setExpandedGroupId(null)
  }
  function removeTabFromGroup(tabId: string) {
    applyGroupResult(ungroupTab(tabsRef.current, tabId), groupsRef.current)
  }
  function dissolveTabGroup(gid: string) {
    const res = dissolveGroup(tabsRef.current, groupsRef.current, gid)
    tabsRef.current = res.tabs; setTabs(res.tabs)
    groupsRef.current = res.groups; setGroups(res.groups)
    if (expandedGroupId === gid) setExpandedGroupId(null)
  }

  function moveTabToContext(tabId: string, ctx: number) {
    const src = tabsRef.current.find((t) => t.id === tabId)
    if (!src || (src.contextId ?? 1) === ctx) return
    const flushed = flushCurrent()
    const wasSplitMember = !!(splitRef.current && (splitRef.current.leftId === tabId || splitRef.current.rightId === tabId))
    const next = flushed.map((t) => (t.id === tabId ? { ...t, contextId: ctx, groupId: null } : t))
    applyGroupResult(next, groupsRef.current)
    contextActiveRef.current[ctx] = tabId
    if (wasSplitMember) {
      splitRef.current = null; setSplit(null)
      const t = tabsRef.current.find((x) => x.id === activeIdRef.current)
      if (t && editor) editor.commands.setContent(t.content, { emitUpdate: false })
    }
    if (tabId === activeIdRef.current) {
      activeContextRef.current = ctx; setActiveContextId(ctx); setExpandedGroupId(null)
    }
  }

  /* ---------- Split screen (drop) ---------- */
  function applySplitDrop(draggedId: string, side: 'left' | 'right') {
    const flushed = isSplitViewNow() ? flushSplitEditors() : flushCurrent()
    const cur = splitRef.current
    const next: SplitState = {
      leftId: side === 'left' ? draggedId : (cur?.leftId === draggedId ? null : cur?.leftId ?? null),
      rightId: side === 'right' ? draggedId : (cur?.rightId === draggedId ? null : cur?.rightId ?? null),
    }
    splitRef.current = next; setSplit(next)
    activeIdRef.current = draggedId; setActiveId(draggedId)
    const dt = flushed.find((t) => t.id === draggedId) ?? tabsRef.current.find((t) => t.id === draggedId)
    if (dt && (dt.contextId ?? 1) !== activeContextRef.current) {
      activeContextRef.current = dt.contextId ?? 1; setActiveContextId(dt.contextId ?? 1); setExpandedGroupId(null)
    }
    setSlash(null); setTableBar(null); setCodeBar(null)
  }

  function handlePaneScroll(side: 'left' | 'right') {
    if (!syncScrollRef.current || syncingScrollRef.current) return
    const src = paneScrollRef.current[side]
    const other = paneScrollRef.current[side === 'left' ? 'right' : 'left']
    if (!src || !other) return
    const denom = src.scrollHeight - src.clientHeight
    const ratio = denom > 0 ? src.scrollTop / denom : 0
    syncingScrollRef.current = true
    other.scrollTop = ratio * Math.max(0, other.scrollHeight - other.clientHeight)
    window.setTimeout(() => { syncingScrollRef.current = false }, 60)
  }

  function onSplitDividerPointerDown(e: React.PointerEvent) {
    e.preventDefault(); e.stopPropagation()
    const rect = contentRef.current?.getBoundingClientRect()
    if (!rect) return
    const move = (ev: PointerEvent) => setSplitRatio(clamp(((ev.clientX - rect.left) / rect.width) * 100, 25, 75))
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  /* ---------- Arraste de abas (FSM) ---------- */
  function computeIntent(x: number, y: number, sourceId: string): DropIntent {
    const source = tabsRef.current.find((t) => t.id === sourceId)
    if (!source) return null
    const sourceCtx = source.contextId ?? 1
    const ae = document.elementFromPoint(x, y) as HTMLElement | null
    const ctxEl = ae?.closest?.('[data-context-id]') as HTMLElement | null
    if (ctxEl) {
      const ctx = Number(ctxEl.getAttribute('data-context-id'))
      return ctx !== sourceCtx ? { kind: 'context', contextId: ctx } : null
    }
    const contentRect = contentRef.current?.getBoundingClientRect()
    if (contentRect && x >= contentRect.left && x <= contentRect.right && y >= contentRect.top && y <= contentRect.bottom) {
      return { kind: 'split', side: x < contentRect.left + contentRect.width / 2 ? 'left' : 'right' }
    }
    const barRect = tabBarRef.current?.getBoundingClientRect()
    if (barRect && x >= barRect.left && x <= barRect.right && y >= barRect.top && y <= barRect.bottom) {
      const tabEl = ae?.closest?.('[data-tab-id]') as HTMLElement | null
      const targetId = tabEl?.getAttribute('data-tab-id')
      if (targetId === sourceId) return null
      if (tabEl && targetId && targetId !== sourceId) {
        const target = tabsRef.current.find((t) => t.id === targetId)
        if (target) {
          const r = tabEl.getBoundingClientRect()
          const rel = r.width > 0 ? (x - r.left) / r.width : 0.5
          if (rel < 0.28) return { kind: 'reorder', targetId, before: true }
          if (rel > 0.72) return { kind: 'reorder', targetId, before: false }
          if (source.groupId && source.groupId === target.groupId) return { kind: 'reorder', targetId, before: rel < 0.5 }
          return { kind: 'group', targetId }
        }
      }
      if (source.groupId) return { kind: 'ungroup' }
      const visible = tabsRef.current.filter((t) => (t.contextId ?? 1) === sourceCtx && t.id !== sourceId)
      const last = visible[visible.length - 1]
      return last ? { kind: 'reorder', targetId: last.id, before: false } : null
    }
    return null
  }

  function applyDropIntent(sourceId: string, intent: DropIntent) {
    if (!intent) return
    switch (intent.kind) {
      case 'reorder': {
        const src = tabsRef.current.find((t) => t.id === sourceId)
        if (!src) return
        const next = reorderTabs(tabsRef.current, sourceId, intent.targetId, intent.before, src.contextId ?? 1)
        tabsRef.current = next; setTabs(next)
        break
      }
      case 'group': {
        const res = groupTabs(tabsRef.current, groupsRef.current, sourceId, intent.targetId)
        applyGroupResult(res.tabs, res.groups)
        setExpandedGroupId(null)
        break
      }
      case 'ungroup': applyGroupResult(ungroupTab(tabsRef.current, sourceId), groupsRef.current); break
      case 'context': moveTabToContext(sourceId, intent.contextId); break
      case 'split': applySplitDrop(sourceId, intent.side); break
    }
  }

  function onTabPointerDown(e: React.PointerEvent, tabId: string) {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('button')) return
    e.stopPropagation()
    dragPointerRef.current = { tabId, startX: e.clientX, startY: e.clientY, started: false }
    const move = (ev: PointerEvent) => {
      const rec = dragPointerRef.current
      if (!rec || rec.tabId !== tabId) return
      if (!rec.started) {
        if (Math.hypot(ev.clientX - rec.startX, ev.clientY - rec.startY) < DRAG_THRESHOLD) return
        rec.started = true
        dragDispatch({ type: 'pointerdown', tabId, x: ev.clientX, y: ev.clientY })
      }
      dragDispatch({ type: 'pointermove', x: ev.clientX, y: ev.clientY, intent: computeIntent(ev.clientX, ev.clientY, tabId) })
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      const rec = dragPointerRef.current
      dragPointerRef.current = null
      if (!rec?.started) return
      const intent = computeIntent(ev.clientX, ev.clientY, tabId)
      suppressTabClickRef.current = true
      dragDispatch({ type: 'reset' })
      applyDropIntent(tabId, intent)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  function openTabMenu(e: React.MouseEvent, tabId: string) {
    e.preventDefault(); e.stopPropagation()
    setPeek(null)
    setTabMenu({ tabId, x: e.clientX, y: e.clientY })
  }

  /* ---------- Derivados: barra de abas, split, tamanho ---------- */
  const visibleTabs = tabs.filter((t) => (t.contextId ?? 1) === activeContextId)
  const orderedVisibleTabs = [...visibleTabs.filter((t) => t.pinned), ...visibleTabs.filter((t) => !t.pinned)]
  const templateTabs = tabs.filter((t) => t.isTemplate)
  const groupById = new Map(groups.map((g) => [g.id, g]))
  const splitSolid = split && split.leftId && split.rightId ? split : null
  const splitView = (() => {
    if (!split) return false
    if (split.leftId && split.rightId) return split.leftId === activeId || split.rightId === activeId
    return (split.leftId ?? split.rightId) === activeId
  })()
  type BarItem = { type: 'tab'; tab: NoteTab } | { type: 'stack'; group: TabGroup; members: NoteTab[] } | { type: 'group-label'; group: TabGroup; members: NoteTab[] }
  const barItems: BarItem[] = (() => {
    const out: BarItem[] = []
    const seen = new Set<string>()
    for (const t of orderedVisibleTabs) {
      if (t.pinned) { out.push({ type: 'tab', tab: t }); continue }
      const gid = t.groupId
      const group = gid ? groupById.get(gid) : undefined
      if (!gid || !group) { out.push({ type: 'tab', tab: t }); continue }
      const members = visibleTabs.filter((m) => m.groupId === gid && !m.pinned)
      if (members.length < 2) { out.push({ type: 'tab', tab: t }); continue }
      if (!seen.has(gid)) {
        seen.add(gid)
        const focusInGroup = members.some((m) => m.id === activeId)
          || (!!split && members.some((m) => m.id === split.leftId || m.id === split.rightId))
        const expanded = expandedGroupId === gid || focusInGroup
        if (!expanded) { out.push({ type: 'stack', group, members }); continue }
        if (!focusInGroup) out.push({ type: 'group-label', group, members })
      }
      const expandedNow = expandedGroupId === gid || members.some((m) => m.id === activeId) || (!!split && members.some((m) => m.id === split.leftId || m.id === split.rightId))
      if (expandedNow) out.push({ type: 'tab', tab: t })
    }
    return out
  })()
  const fileBytes = useMemo(
    () => new TextEncoder().encode(JSON.stringify(activeTab?.content ?? { type: 'doc' })).length,
    [activeTab?.content],
  )
  const narrowRail = winWidth < 340
  const railWidth = narrowRail && !railHover ? 20 : 30
  const dragIntent = dragState.phase === 'dragging' ? dragState.intent : null
  const dragHint = intentHint(dragIntent)
  const dragTab = dragState.phase === 'dragging' ? tabs.find((t) => t.id === dragState.tabId) : undefined

  function renderSplitPane(side: 'left' | 'right', tabId: string | null) {
    const tab = tabId ? tabs.find((t) => t.id === tabId) : undefined
    const grp = tab?.groupId ? groupById.get(tab.groupId) : undefined
    const basis = side === 'left' ? `calc(${splitRatio}% - 7px)` : `calc(${100 - splitRatio}% - 7px)`
    return (
      <div key={side} className="flex min-h-0 min-w-0 flex-col" style={{ flex: `0 0 ${basis}` }}>
        <div
          className="flex h-[22px] shrink-0 items-center gap-1 border-b border-black/10 px-2 text-[10.5px] dark:border-white/10"
          onMouseDown={(e) => { e.stopPropagation(); if (tab) onPaneFocusTab(tab.id) }}
        >
          {grp && <span className="h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: grp.color }} aria-hidden />}
          <span className="min-w-0 flex-1 truncate font-medium">{tab ? (tab.title || 'Sem título') : 'Metade livre'}</span>
          {tab && <span className="shrink-0 opacity-50">Ctx {tab.contextId ?? 1}</span>}
          {tab && splitSolid && (
            <button type="button" title="Separar tela dividida" aria-label="Separar tela dividida"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); unlinkSplit() }}
              className="shrink-0 rounded p-0.5 opacity-60 hover:bg-red-500/15 hover:text-red-500 hover:opacity-100">
              <Unlink size={10} />
            </button>
          )}
        </div>
        {tab ? (
          <EditorPane
            key={`${side}-${tab.id}`}
            tab={tab}
            zoom={zoom}
            onPersist={persistPaneTab}
            onEdit={onPaneEdit}
            onStats={(id, text) => { if (id === activeIdRef.current) setStatsFromText(text) }}
            onSelectionStats={updateSelSum}
            onFocusPane={onPaneFocusTab}
            onRegister={(id, ed) => { if (ed) splitEditorsRef.current[id] = ed; else delete splitEditorsRef.current[id] }}
            scrollRefCb={(el) => { paneScrollRef.current[side] = el }}
            onScroll={() => handlePaneScroll(side)}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-3 text-center opacity-60">
            <Columns3 size={18} />
            <p className="text-[11px] font-medium">Arraste outra aba para esta metade</p>
            <p className="max-w-[170px] text-[10px] leading-snug">A divisão é provisória: editar esta nota ou trocar de aba cancela o split.</p>
          </div>
        )}
      </div>
    )
  }

  if (closedWeb) {
    return (
      <div className="flex h-full items-center justify-center bg-zinc-100 text-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="text-center">
          <p className="text-sm opacity-70">Note+ fechado (prévia web — no Tauri a janela fecha de verdade).</p>
          <button type="button" onClick={() => setClosedWeb(false)} className="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500">Reabrir nota</button>
        </div>
      </div>
    )
  }

  const iconBtn = 'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-current opacity-70 transition hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10'
  const menuW = slash ? Math.min(248, window.innerWidth * 0.94) : 248

  const bb = 'flex h-7 w-7 items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10'
  const bbActive = 'bg-blue-600/15 text-blue-500 dark:text-blue-400'

  return (
    <div
      onMouseDown={frameMouseDown}
      className={`${dark ? 'dark ' : ''}relative h-full bg-transparent ${maximized && !webSize ? 'p-0' : 'p-[7px]'}${webSize ? ' grid place-items-center' : ''}`}
    >
      <div
        ref={shellRef}
        style={{
          opacity: (ghost && ghostHover ? Math.min(opacity, 20) : opacity) / 100,
          pointerEvents: ghost && !isTauri ? 'none' : 'auto',
          ...(webSize ? { width: webSize.w, height: webSize.h } : {}),
        }}
        className={`relative flex flex-col overflow-hidden ${maximized && !webSize ? 'rounded-none' : 'rounded-[10px]'} border border-black/15 bg-[#fdfdfc] text-zinc-900 shadow-2xl shadow-black/30 ring-1 ring-black/5 dark:border-white/15 dark:bg-[#17181c] dark:text-zinc-100 ${webSize ? '' : 'h-full w-full'}`}
      >
        <header
          onMouseDown={dragMouseDown}
          onClickCapture={clickGuard}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('button, input, textarea, [contenteditable="true"]')) return
            void onToggleMaximize()
          }}
          className="relative flex h-8 shrink-0 select-none items-center gap-0.5 border-b border-black/10 px-1.5 dark:border-white/10"
        >
          <button type="button" title="Nova aba" onClick={() => newTab()} className={iconBtn}><FilePlus2 size={14} /></button>
          <input
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            aria-label="Título da nota"
            style={{ width: `calc(${Math.max(title.length, 4) + 5}ch + 10px)` }}
            className="min-w-[52px] max-w-[min(46vw,520px)] shrink-0 bg-transparent px-1 text-[12.5px] font-medium outline-none placeholder:opacity-40"
            placeholder="Sem título"
          />
          {/* Espaçador flexível: empurra fixar/menu/janela para a extrema direita
              e é a área larga de arraste do topo. */}
          <span className="min-w-0 flex-1" aria-hidden />
          <button type="button" title="Salvar (Ctrl+S) — salva em arquivo; nota já salva atualiza o arquivo" aria-label="Salvar"
            onMouseDown={(e) => { dragMouseDown(e); e.stopPropagation() }}
            onClick={() => void saveActiveNote()}
            className={`${iconBtn} ${dirtyIds.includes(activeId) ? 'text-amber-500 opacity-100' : ''}`}>
            <Save size={14} />
          </button>
          <button type="button" title="Índice — todas as funcionalidades e atalhos (segure e arraste para mover a janela)" aria-label="Índice de funcionalidades" aria-expanded={indexOpen}
            onMouseDown={(e) => { dragMouseDown(e); e.stopPropagation() }}
            onClick={() => setIndexOpen((v) => !v)}
            className={`${iconBtn} ${indexOpen ? 'bg-blue-600/20 text-blue-500 opacity-100' : ''}`}>
            <TableOfContents size={14} />
          </button>
          <button type="button" title={pinned ? 'Desafixar (Always on Top)' : 'Fixar por cima (Always on Top)'} aria-pressed={pinned} onClick={() => setPinned((v) => !v)} className={`${iconBtn} ${pinned ? 'bg-blue-600/20 text-blue-500 opacity-100' : ''}`}>
            {pinned ? <Pin size={14} className="fill-current" /> : <PinOff size={14} />}
          </button>
          <div className="relative">
            <button type="button" title="Menu (tema, opacidade, fantasma, exportar, configurações)" aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)} className={`${iconBtn} ${menuOpen ? 'bg-black/10 dark:bg-white/10' : ''}`}>
              <Settings2 size={14} />
            </button>
            {menuOpen && (
              <>
                <button aria-hidden tabIndex={-1} className="fixed inset-0 z-[65] cursor-default" onClick={() => setMenuOpen(false)} />
                <GearMenu
                  dark={dark}
                  onToggleTheme={() => setDark((v) => !v)}
                  opacity={opacity}
                  onOpacity={setOpacity}
                  ghost={ghost}
                  onToggleGhost={toggleGhostFromMenu}
                  focusMode={focusMode}
                  onToggleFocus={() => setFocusMode((v) => !v)}
                  trashCount={trash.length}
                  onExportMd={exportMd}
                  onExportJson={exportJson}
                  onExportHtml={exportHtml}
                  onImportText={importNote}
                  onInsertImage={pickImage}
                  onClear={clearCurrentNote}
                  armClear={armClear}
                  onOpenSettings={() => { setMenuOpen(false); setSettingsOpen(true) }}
                />
              </>
            )}
          </div>
          <span className="mx-0.5 h-4 w-px bg-black/10 dark:bg-white/10" />
          <button type="button" title={minWeb ? 'Restaurar' : 'Minimizar'} onClick={onMin} className={iconBtn}>{minWeb ? <Maximize2 size={13} /> : <Minus size={14} />}</button>
          <button type="button" title={maximized ? 'Restaurar (tamanho anterior) — segure e arraste para mover a janela' : 'Maximizar (tela toda) — segure e arraste para mover a janela · duplo clique no topo também alterna'} aria-pressed={maximized} onMouseDown={dragMouseDown} onClick={() => { void onToggleMaximize() }} className={iconBtn}>{maximized ? <Minimize size={13} /> : <Maximize size={13} />}</button>
          <button type="button" title="Fechar" onClick={onClose} className={`${iconBtn} hover:bg-red-500 hover:text-white dark:hover:bg-red-500`}><X size={14} /></button>
        </header>

        <div className="flex min-h-0 flex-1">
          {!minWeb && !focusMode && (
            <aside
              onMouseDown={dragMouseDown}
              onClickCapture={clickGuard}
              onMouseEnter={() => setRailHover(true)}
              onMouseLeave={() => { setRailHover(false); cancelPeek() }}
              style={{ width: railWidth }}
              className="relative z-30 flex shrink-0 flex-col items-center gap-1 overflow-visible border-r border-black/10 py-1.5 transition-[width] dark:border-white/10"
              aria-label="Contextos"
            >
              {railWidth >= 30 && (
                <span className="ctx-vertical mb-1 select-none text-[9px] font-bold uppercase tracking-[0.18em] opacity-50">Contextos</span>
              )}
              {contexts.map((ctx) => {
                const ctxTabs = tabs.filter((t) => (t.contextId ?? 1) === ctx)
                const hasContent = ctxTabs.some((t) => !isEmptyTab(t))
                const isActiveCtx = ctx === activeContextId
                const isDrop = dragIntent?.kind === 'context' && dragIntent.contextId === ctx
                const color = ctxColor(ctx)
                return (
                  <button
                    key={ctx}
                    type="button"
                    data-context-id={ctx}
                    title={`Contexto ${ctx} (${color})${ctxTabs.length ? ` — ${ctxTabs.length} aba(s)` : ' — vazio'} · clique direito: cor${contexts.indexOf(ctx) >= 4 ? ' e remover' : ''}`}
                    aria-pressed={isActiveCtx}
                    onClick={() => switchContext(ctx)}
                    onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setCtxColorMenu({ ctx, x: e.clientX, y: e.clientY }) }}
                    onMouseEnter={(e) => schedulePeek(`Contexto ${ctx}`, ctxTabs, e.currentTarget)}
                    onMouseLeave={cancelPeek}
                    style={isDrop
                      ? { boxShadow: `0 0 0 2px ${color}, 0 0 12px ${color}66`, color }
                      : isActiveCtx
                        ? { background: `${color}2e`, color, boxShadow: `inset 0 0 0 1px ${color}55` }
                        : { color }}
                    className={`relative flex h-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold tabular-nums transition hover:brightness-125 ${isActiveCtx ? '' : 'opacity-90 hover:opacity-100'} ${railWidth < 30 ? 'w-[16px] text-[9px]' : 'w-[22px]'}`}
                  >
                    {ctx}
                    {hasContent && <span className="absolute right-[2px] top-[2px] h-[5px] w-[5px] rounded-full bg-zinc-400 dark:bg-zinc-300" aria-hidden />}
                  </button>
                )
              })}
              {railWidth >= 30 && (
                <button type="button" title="Novo contexto" aria-label="Novo contexto" onClick={addNewContextAndSwitch}
                  className="flex h-5 w-[22px] shrink-0 items-center justify-center rounded-md opacity-50 transition hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10">
                  <Plus size={11} />
                </button>
              )}
            </aside>
          )}
          <div className="flex min-w-0 flex-1 flex-col">
        {!minWeb && !focusMode && (
            <div
              ref={tabBarRef}
              onMouseDown={dragMouseDown}
              onClickCapture={clickGuard}
              className="no-scrollbar relative flex h-[26px] shrink-0 select-none items-center gap-1 overflow-x-auto border-b border-black/10 px-1.5 dark:border-white/10"
              aria-label="Abas de notas"
            >
              {barItems.map((item, i) => {
                const nextItem = barItems[i + 1]
                const connector = item.type === 'tab' && nextItem?.type === 'tab' && !!splitSolid
                  && ((splitSolid.leftId === item.tab.id && splitSolid.rightId === nextItem.tab.id)
                    || (splitSolid.rightId === item.tab.id && splitSolid.leftId === nextItem.tab.id))
                const keyBase = item.type === 'tab' ? `tab-${item.tab.id}` : item.type === 'stack' ? `stack-${item.group.id}` : `glabel-${item.group.id}`
                const connectorEl = connector ? (
                  <span key={`${keyBase}-conn`} className="group/conn relative flex h-[19px] w-[16px] shrink-0 items-center justify-center" aria-hidden={false}>
                    <span className="h-[2px] w-full rounded bg-blue-500 shadow-[0_0_6px_#3b82f6]" />
                    <button type="button" title="Separar tela dividida" aria-label="Separar tela dividida"
                      onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); unlinkSplit() }}
                      className="absolute flex h-3.5 w-3.5 items-center justify-center rounded-full bg-blue-600 text-white opacity-0 shadow transition hover:bg-red-500 group-hover/conn:opacity-100">
                      <Unlink size={8} />
                    </button>
                  </span>
                ) : null
                if (item.type === 'stack') {
                  const { group, members } = item
                  return [(
                    <button
                      key={keyBase}
                      type="button"
                      title={`${group.name} — ${members.length} abas · clique para expandir · arraste uma aba ao centro para adicionar`}
                      onClick={() => { setExpandedGroupId(group.id); cancelPeek() }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onContextMenu={(e) => openTabMenu(e, members[0].id)}
                      onMouseEnter={(e) => schedulePeek(group.name, members, e.currentTarget)}
                      onMouseLeave={cancelPeek}
                      style={{ borderColor: `${group.color}77`, background: `${group.color}14`, boxShadow: `2px 2px 0 0 ${group.color}40, 4px 4px 0 0 ${group.color}22` }}
                      className="relative flex h-[19px] max-w-[118px] shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-semibold"
                    >
                      <span aria-hidden className="absolute inset-0 rounded-md border" style={{ transform: 'translate(2px,2px) rotate(1deg)', borderColor: group.color, opacity: 0.55 }} />
                      <span aria-hidden className="absolute inset-0 rounded-md border" style={{ transform: 'translate(4px,3px) rotate(2deg)', borderColor: group.color, opacity: 0.3 }} />
                      <Layers size={10} className="relative z-10 shrink-0" style={{ color: group.color }} />
                      <span className="relative z-10 truncate">{group.name}</span>
                      <span className="relative z-10 shrink-0 rounded-full px-1 text-[9px] font-bold leading-[13px] text-white" style={{ background: group.color }}>{members.length}</span>
                    </button>
                  ), connectorEl]
                }
                if (item.type === 'group-label') {
                  const { group, members } = item
                  return [(
                    <button
                      key={keyBase}
                      type="button"
                      title={`${group.name} — clique para recolher o grupo`}
                      onClick={() => setExpandedGroupId(null)}
                      onContextMenu={(e) => openTabMenu(e, members[0].id)}
                      style={{ borderColor: `${group.color}77`, background: `${group.color}14` }}
                      className="flex h-[19px] max-w-[118px] shrink-0 cursor-pointer items-center gap-1 rounded-md border px-1.5 text-[10px] font-semibold opacity-80 hover:opacity-100"
                    >
                      <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: group.color }} />
                      <span className="truncate">{group.name}</span>
                      <span className="shrink-0 opacity-60">{members.length}</span>
                    </button>
                  ), connectorEl]
                }
                const t = item.tab
                const isSourceDragged = dragState.phase === 'dragging' && dragState.tabId === t.id
                const isGroupTarget = dragIntent?.kind === 'group' && dragIntent.targetId === t.id
                const reorderBefore = dragIntent?.kind === 'reorder' && dragIntent.targetId === t.id && dragIntent.before
                const reorderAfter = dragIntent?.kind === 'reorder' && dragIntent.targetId === t.id && !dragIntent.before
                const linked = !!splitSolid && (splitSolid.leftId === t.id || splitSolid.rightId === t.id)
                const tgroup = t.groupId ? groupById.get(t.groupId) : undefined
                const prog = tabProgress(t.content)
                const ctxCol = ctxColor(t.contextId ?? 1)
                return [(
                  <div
                    key={keyBase}
                    data-tab-id={t.id}
                    onClick={() => { if (suppressTabClickRef.current) { suppressTabClickRef.current = false; return } switchTab(t.id) }}
                    onPointerDown={(e) => onTabPointerDown(e, t.id)}
                    onMouseDown={(e) => e.stopPropagation()}
                    onContextMenu={(e) => openTabMenu(e, t.id)}
                    title={`${t.title || 'Sem título'}${t.pinned ? ' (fixada)' : ''}${t.isTemplate ? ' (modelo)' : ''}${t.filePath ? ` · arquivo: ${fileDisplayName(t.filePath)}` : ''}${prog !== null ? ` · progresso ${prog}%` : ''} — arraste: bordas reordenam · centro cria grupo · solte no conteúdo para dividir a tela`}
                    style={{
                      ...(isGroupTarget ? { boxShadow: `0 0 0 2px ${tgroup?.color ?? '#3b82f6'}, 0 0 10px ${(tgroup?.color ?? '#3b82f6')}66`, zIndex: 2 } : {}),
                      ...(t.id === activeId ? { boxShadow: `inset 0 -2px 0 ${ctxCol}` } : {}),
                    }}
                    className={`group relative flex h-[19px] shrink-0 cursor-pointer items-center gap-1 overflow-hidden rounded-md px-2 text-[11px] ${t.pinned ? 'max-w-[92px]' : 'max-w-[118px]'} ${t.id === activeId ? 'bg-black/10 font-semibold dark:bg-white/15' : 'opacity-60 hover:bg-black/5 hover:opacity-90 dark:hover:bg-white/10'} ${linked ? 'text-blue-600 dark:text-blue-400' : ''} ${isSourceDragged ? 'opacity-35' : ''} ${isGroupTarget ? 'tab-group-target opacity-100' : ''}`}
                  >
                    {reorderBefore && <span className="tab-drop-line" style={{ left: -4 }} />}
                    {reorderAfter && <span className="tab-drop-line" style={{ right: -4 }} />}
                    {t.pinned && <Pin size={9} className="shrink-0 fill-current" style={{ color: ctxCol }} aria-hidden />}
                    {tgroup && <span className="h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: tgroup.color }} aria-hidden />}
                    {t.isTemplate && <LayoutTemplate size={9} className="shrink-0 text-violet-500" aria-hidden />}
                    {t.filePath && <FileText size={9} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />}
                    {linked && <Link2 size={9} className="shrink-0 text-blue-500" aria-hidden />}
                    <span className="truncate">{t.title || 'Sem título'}</span>
                    {!t.pinned && tabs.length > 1 && (
                      <button type="button" aria-label={`Fechar aba ${t.title || 'Sem título'}`}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => closeTab(t.id, e)}
                        className="shrink-0 rounded p-px opacity-0 transition-opacity hover:bg-black/15 group-hover:opacity-70 dark:hover:bg-white/20">
                        <X size={10} />
                      </button>
                    )}
                    {prog !== null && (
                      <span className="absolute bottom-0 left-1 right-1 h-[2px] overflow-hidden rounded-full bg-black/15 dark:bg-white/20" aria-hidden>
                        <span className="block h-full rounded-full transition-[width]" style={{ width: `${prog}%`, background: prog >= 100 ? '#10b981' : ctxCol }} />
                      </span>
                    )}
                  </div>
                ), connectorEl]
              })}
              <button type="button" title="Nova aba" onClick={() => newTab()} className="flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-md opacity-60 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10">
                <Plus size={12} />
              </button>
              {templateTabs.length > 0 && (
                <span className="relative shrink-0">
                  <button type="button" title="Nova aba a partir de um modelo" aria-label="Nova aba a partir de um modelo" aria-expanded={templateMenuOpen}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => setTemplateMenuOpen((v) => !v)}
                    className={`flex h-[19px] w-[19px] items-center justify-center rounded-md opacity-60 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10 ${templateMenuOpen ? 'bg-black/10 dark:bg-white/15' : ''}`}>
                    <LayoutTemplate size={11} />
                  </button>
                  {templateMenuOpen && (
                    <>
                      <button aria-hidden tabIndex={-1} className="fixed inset-0 z-[84] cursor-default" onClick={() => setTemplateMenuOpen(false)} />
                      <div className="fixed z-[86] mt-1 w-[200px] rounded-xl border border-black/10 bg-white p-1.5 text-zinc-800 shadow-2xl dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-100" onMouseDown={(e) => e.stopPropagation()}>
                        <p className="px-2 pb-1 pt-0.5 text-[9.5px] font-bold uppercase tracking-wider opacity-50">Modelos</p>
                        {templateTabs.map((t) => (
                          <button key={t.id} type="button"
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] hover:bg-black/5 dark:hover:bg-white/10"
                            onClick={() => { setTemplateMenuOpen(false); duplicateTab(t.id, { asTemplateCopy: true }) }}>
                            <LayoutTemplate size={12} className="shrink-0 text-violet-500" />
                            <span className="min-w-0 flex-1 truncate font-medium">{t.title || 'Sem título'}</span>
                            <span className="shrink-0 text-[10px] opacity-50">Ctx {t.contextId ?? 1}</span>
                          </button>
                        ))}
                        <p className="px-2 pb-0.5 pt-1 text-[10px] leading-snug opacity-55">Marque uma aba como modelo no menu dela (botão direito).</p>
                      </div>
                    </>
                  )}
                </span>
              )}
              {ghost && (
                <span className="ml-auto flex shrink-0 items-center gap-1 pr-1 text-[10px] font-medium text-blue-500"><Ghost size={11} /> fantasma</span>
              )}
            </div>
        )}
        {!minWeb && (
          <>
            <div ref={contentRef} className="relative flex min-h-0 flex-1">
              {splitView && split ? (
                <div className="flex min-h-0 flex-1">
                  {renderSplitPane('left', split.leftId)}
                  <div
                    className="relative flex w-[14px] shrink-0 cursor-col-resize items-center justify-center"
                    title="Arraste para ajustar as metades"
                    onPointerDown={onSplitDividerPointerDown}
                  >
                    <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-black/15 dark:bg-white/15" />
                    <button
                      type="button"
                      title={syncScroll ? 'Rolagem sincronizada LIGADA (clique para desligar)' : 'Sincronizar rolagem dos dois lados'}
                      aria-pressed={syncScroll}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setSyncScroll((v) => !v)}
                      className={`absolute left-1/2 top-1/2 z-10 flex h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border shadow ${syncScroll ? 'border-blue-500 bg-blue-600 text-white' : 'border-black/15 bg-white text-zinc-600 opacity-70 hover:opacity-100 dark:border-white/20 dark:bg-zinc-800 dark:text-zinc-300'}`}
                    >
                      {syncScroll ? <Lock size={10} /> : <LockOpen size={10} />}
                    </button>
                  </div>
                  {renderSplitPane('right', split.rightId)}
                </div>
              ) : (
              <div
                ref={scrollRef}
                onMouseDown={dragMouseDown}
                onClickCapture={clickGuard}
                onMouseOver={(e) => {
                  const t = e.target as HTMLElement
                  hoverPreRef.current = (t.closest?.('pre') as HTMLElement | null) ?? null
                  if (editor) computeOverlays(editor)
                }}
                onMouseLeave={() => { hoverPreRef.current = null; if (editor) computeOverlays(editor) }}
                className="scroll-thin relative mr-[3px] min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
              >
                <div className="relative min-h-full" style={{ zoom } as React.CSSProperties}>
                  <EditorContent editor={editor} />

                {editor && (
                  <BubbleMenu
                    editor={editor}
                    options={{ placement: 'top' }}
                    shouldShow={({ editor: ed, state }: any) => ed.isEditable && !state.selection.empty && !ed.isActive('codeBlock') && !ed.isActive('imageBlock')}
                    className="z-[70] flex items-center gap-0.5 rounded-xl border border-black/10 bg-white p-1 text-zinc-800 shadow-xl dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    {linkEditing ? (
                      <span className="flex items-center gap-1" onMouseDown={(e) => e.preventDefault()}>
                        <input
                          autoFocus
                          value={linkUrl}
                          onChange={(e) => setLinkUrl(e.target.value)}
                          onKeyDown={(e) => {
                            e.stopPropagation()
                            if (e.key === 'Enter') applyLink()
                            if (e.key === 'Escape') setLinkEditing(false)
                          }}
                          placeholder="https://… (vazio remove)"
                          className="w-[168px] rounded-md bg-black/5 px-2 py-1 text-[12px] outline-none dark:bg-white/10"
                          aria-label="URL do link"
                        />
                        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={applyLink} className="rounded-md bg-blue-600 px-2 py-1 text-[11px] font-medium text-white">OK</button>
                        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setLinkEditing(false)} className={bb} aria-label="Cancelar"><X size={12} /></button>
                      </span>
                    ) : (
                      <>
                        <button type="button" title="Negrito (Ctrl+B)" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleBold().run()} className={`${bb} ${editor.isActive('bold') ? bbActive : ''}`}><Bold size={13} /></button>
                        <button type="button" title="Itálico (Ctrl+I)" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleItalic().run()} className={`${bb} ${editor.isActive('italic') ? bbActive : ''}`}><Italic size={13} /></button>
                        <button type="button" title="Código inline" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().toggleCode().run()} className={`${bb} ${editor.isActive('code') ? bbActive : ''}`}><Code size={13} /></button>
                        <span className="mx-0.5 h-4 w-px bg-black/10 dark:bg-white/10" />
                        <button type="button" title={editor.isActive('link') ? 'Editar link' : 'Adicionar link'} onMouseDown={(e) => e.preventDefault()}
                          onClick={() => { setLinkUrl(String(editor.getAttributes('link').href ?? '')); setLinkEditing(true) }}
                          className={`${bb} ${editor.isActive('link') ? bbActive : ''}`}><Link2 size={13} /></button>
                        {editor.isActive('link') && (
                          <button type="button" title="Abrir link no navegador" onMouseDown={(e) => e.preventDefault()} onClick={openBubbleLink} className={bb}><ExternalLink size={13} /></button>
                        )}
                      </>
                    )}
                  </BubbleMenu>
                )}

                {tableBar && editor && (
                  <div
                    style={{ left: tableBar.x, top: tableBar.y }}
                    className="fixed z-[70] flex items-center gap-0.5 rounded-lg border border-black/10 bg-white/95 p-0.5 text-[11px] shadow-lg backdrop-blur dark:border-white/15 dark:bg-zinc-900/95"
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <button type="button" title="Adicionar linha abaixo" onClick={() => editor.chain().focus().addRowAfter().run()} className="flex items-center gap-0.5 rounded px-1 py-0.5 hover:bg-black/10 dark:hover:bg-white/10"><Plus size={11} />linha</button>
                    <button type="button" title="Adicionar coluna à direita" onClick={() => editor.chain().focus().addColumnAfter().run()} className="flex items-center gap-0.5 rounded px-1 py-0.5 hover:bg-black/10 dark:hover:bg-white/10"><Columns3 size={11} />coluna</button>
                    <button type="button" title="Remover linha" onClick={() => editor.chain().focus().deleteRow().run()} className="flex items-center rounded px-1 py-0.5 hover:bg-black/10 dark:hover:bg-white/10"><Rows3 size={11} /></button>
                    <button type="button" title="Remover coluna" onClick={() => editor.chain().focus().deleteColumn().run()} className="flex items-center rounded px-1 py-0.5 hover:bg-black/10 dark:hover:bg-white/10"><Minus size={11} /></button>
                    <button type="button" title="Excluir tabela" onClick={() => editor.chain().focus().deleteTable().run()} className="flex items-center rounded px-1 py-0.5 text-red-500 hover:bg-red-500/10"><Trash2 size={11} /></button>
                  </div>
                )}

                {codeBar && (
                  <button
                    type="button"
                    title="Copiar código"
                    style={{ left: codeBar.x, top: codeBar.y }}
                    onMouseDown={(e) => { e.preventDefault(); e.stopPropagation() }}
                    onClick={async () => {
                      try { await navigator.clipboard.writeText(codeBar.text); setCodeCopied(true); window.setTimeout(() => setCodeCopied(false), 1400) } catch { /* clipboard */ }
                    }}
                    className="fixed z-[70] flex items-center gap-1 rounded-md bg-zinc-900/75 px-2 py-1 text-[11px] font-medium text-white shadow-lg backdrop-blur transition hover:bg-zinc-900/90 dark:bg-white/85 dark:text-zinc-900 dark:hover:bg-white"
                  >
                    {codeCopied ? <Check size={11} /> : <Copy size={11} />} {codeCopied ? 'Copiado!' : 'Copiar'}
                  </button>
                  )}
                </div>
              </div>
              )}
              {dragState.phase === 'dragging' && dragIntent?.kind === 'split' && (
                <div className="pointer-events-none absolute inset-0 z-40 flex">
                  {(['left', 'right'] as const).map((side) => {
                    const activeSide = dragIntent.side === side
                    return (
                      <div
                        key={side}
                        className={`flex items-center justify-center ${activeSide ? 'bg-blue-500/20 shadow-[inset_0_0_0_2px_#3b82f6]' : 'bg-black/[0.03] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)] dark:bg-white/[0.03]'}`}
                        style={{ flex: `0 0 ${side === 'left' ? splitRatio : 100 - splitRatio}%` }}
                      >
                        <span className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold shadow ${activeSide ? 'bg-blue-600 text-white' : 'bg-white/70 text-zinc-500 dark:bg-zinc-800/70 dark:text-zinc-400'}`}>
                          <Columns3 size={13} /> {side === 'left' ? 'Metade esquerda' : 'Metade direita'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
              {dragHint && (
                <div className="pointer-events-none absolute bottom-2 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-zinc-900/85 px-2.5 py-1 text-[10.5px] font-medium text-white shadow-lg backdrop-blur dark:bg-white/90 dark:text-zinc-900">
                  {dragHint}
                </div>
              )}
              {searchOpen && (
                <div
                  ref={searchPanelRef}
                  className="absolute right-2 top-2 z-[60] w-[min(404px,calc(100%-16px))] rounded-xl border border-black/10 bg-white/95 p-2 text-zinc-800 shadow-2xl backdrop-blur dark:border-white/10 dark:bg-zinc-900/95 dark:text-zinc-100"
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1">
                    <div className="relative min-w-0 flex-1">
                      <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 opacity-40" />
                      <input
                        ref={findInputRef}
                        value={srch.query}
                        onChange={(e) => patchSrch({ query: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { e.preventDefault(); stepSearch(e.shiftKey ? -1 : 1) }
                          else if (e.key === 'Escape') { e.preventDefault(); closeSearch() }
                        }}
                        placeholder="Localizar"
                        aria-label="Localizar"
                        className={`w-full rounded-md bg-black/5 py-1.5 pl-7 pr-2 text-[12.5px] outline-none ring-blue-500/60 focus:ring-2 dark:bg-white/10 ${searchData.error ? 'ring-2 ring-red-400' : ''}`}
                      />
                    </div>
                    <span className="shrink-0 px-0.5 text-[11px] tabular-nums opacity-60" title={searchTotal ? `${searchTotal} ${searchTotal === 1 ? 'ocorrência' : 'ocorrências'}` : ''}>
                      {srch.query ? (searchData.error ? 'inválida' : `${searchTotal ? searchData.effectiveIdx + 1 : 0}/${searchTotal}`) : ''}
                    </span>
                    <button type="button" title="Anterior (Shift+Enter)" aria-label="Ocorrência anterior" disabled={!searchTotal}
                      className={srchIconBtnCls}
                      onMouseDown={(e) => { e.preventDefault(); stepSearch(-1) }}>
                      <ChevronUp size={14} />
                    </button>
                    <button type="button" title="Próxima (Enter)" aria-label="Próxima ocorrência" disabled={!searchTotal}
                      className={srchIconBtnCls}
                      onMouseDown={(e) => { e.preventDefault(); stepSearch(1) }}>
                      <ChevronDown size={14} />
                    </button>
                    <button type="button" title="Substituir (Ctrl+H)" aria-pressed={replaceMode}
                      className={srchToggleCls(replaceMode)}
                      onMouseDown={(e) => { e.preventDefault(); setReplaceMode((v) => !v); window.setTimeout(() => { if (!replaceMode) { replaceInputRef.current?.focus() } else { findInputRef.current?.focus() } }, 0) }}>
                      <Replace size={13} /> Substituir
                    </button>
                    <button type="button" title="Fechar (Esc)" aria-label="Fechar busca"
                      className={srchIconBtnCls}
                      onMouseDown={(e) => { e.preventDefault(); closeSearch() }}>
                      <X size={14} />
                    </button>
                  </div>

                  {replaceMode && (
                    <div className="mt-1.5 flex items-center gap-1">
                      <div className="relative min-w-0 flex-1">
                        <Replace size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 opacity-40" />
                        <input
                          ref={replaceInputRef}
                          value={srch.replacement}
                          onChange={(e) => patchSrch({ replacement: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') { e.preventDefault(); if (e.ctrlKey || e.metaKey) doReplaceAll(); else replaceCurrent() }
                            else if (e.key === 'Escape') { e.preventDefault(); closeSearch() }
                          }}
                          placeholder="Substituir por"
                          aria-label="Substituir por"
                          className="w-full rounded-md bg-black/5 py-1.5 pl-7 pr-2 text-[12.5px] outline-none ring-blue-500/60 focus:ring-2 dark:bg-white/10"
                        />
                      </div>
                      <button type="button" title="Substituir e avançar (Enter)" disabled={!searchTotal}
                        className={srchToggleCls(false)}
                        onMouseDown={(e) => { e.preventDefault(); replaceCurrent() }}>
                        <Replace size={13} /> Substituir
                      </button>
                      <button type="button" title="Substituir tudo (Ctrl+Enter)" disabled={!searchTotal}
                        className="flex shrink-0 items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-medium text-white shadow transition hover:bg-blue-500 disabled:opacity-35"
                        onMouseDown={(e) => { e.preventDefault(); doReplaceAll() }}>
                        <Check size={13} /> Tudo
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1 pt-1.5">
                    <button type="button" title="Sensível a maiúsculas (Alt+C)" aria-pressed={srch.caseSensitive}
                      className={srchIconBtnCls + (srch.caseSensitive ? ' !bg-blue-600 text-white hover:!bg-blue-500' : '')}
                      onMouseDown={(e) => { e.preventDefault(); patchSrch({ caseSensitive: !srch.caseSensitive }) }}>
                      <CaseSensitive size={15} />
                    </button>
                    <button type="button" title="Palavra inteira (Alt+W)" aria-pressed={srch.wholeWord}
                      className={srchIconBtnCls + (srch.wholeWord ? ' !bg-blue-600 text-white hover:!bg-blue-500' : '')}
                      onMouseDown={(e) => { e.preventDefault(); patchSrch({ wholeWord: !srch.wholeWord }) }}>
                      <WholeWord size={15} />
                    </button>
                    <button type="button" title="Ignorar acentos e diacríticos (ex.: café = cafe)" aria-pressed={srch.ignoreDiacritics}
                      className={srchIconBtnCls + (srch.ignoreDiacritics ? ' !bg-blue-600 text-white hover:!bg-blue-500' : '')}
                      onMouseDown={(e) => { e.preventDefault(); patchSrch({ ignoreDiacritics: !srch.ignoreDiacritics }) }}>
                      <span className="text-[11px] font-bold leading-none">Á</span>
                    </button>
                    <button type="button" title="Expressão regular (Alt+R)" aria-pressed={srch.useRegex}
                      className={srchIconBtnCls + (srch.useRegex ? ' !bg-blue-600 text-white hover:!bg-blue-500' : '')}
                      onMouseDown={(e) => { e.preventDefault(); patchSrch({ useRegex: !srch.useRegex }); window.setTimeout(() => findInputRef.current?.focus(), 0) }}>
                      <Regex size={15} />
                    </button>
                    <span className="mx-0.5 h-4 w-px bg-black/10 dark:bg-white/15" aria-hidden />
                    <button type="button" title="Buscar também nas outras abas" aria-pressed={srch.allTabs}
                      className={srchToggleCls(srch.allTabs)}
                      onMouseDown={(e) => { e.preventDefault(); patchSrch({ allTabs: !srch.allTabs }) }}>
                      <Layers size={13} /> Todas as abas
                    </button>
                    {replaceMode && (
                      <button type="button" title="Manter a caixa do texto encontrado: CASA->NOVO, Casa->Novo, casa->novo" aria-pressed={srch.preserveCase}
                        className={srchToggleCls(srch.preserveCase)}
                        onMouseDown={(e) => { e.preventDefault(); patchSrch({ preserveCase: !srch.preserveCase }) }}>
                        Preservar caixa
                      </button>
                    )}
                  </div>

                  {srch.useRegex && (
                    <p className="px-0.5 pt-1 text-[10px] leading-relaxed opacity-55">
                      {'. qualquer · * + ? repete · ^ $ início/fim da linha · [a-z] classe · \\b palavra · \\d \\w \\s · (grupo) → $1, $2, $& no campo Substituir'}
                    </p>
                  )}
                  {searchData.error && (
                    <p className="px-0.5 pt-1 text-[11px] text-red-500">Expressão inválida: {searchData.error}</p>
                  )}
                  {!searchData.error && srch.query && !searchTotal && (
                    <p className="px-0.5 pt-1 text-[11px] opacity-55">Sem resultados para “{srch.query}”</p>
                  )}
                  {srch.allTabs && srch.query && !searchData.error && searchData.perTab.some((p) => p.count > 0) && (
                    <div className="scroll-thin mt-1.5 max-h-28 overflow-y-auto rounded-md bg-black/[0.04] p-1 dark:bg-white/[0.06]">
                      <p className="px-1 pb-0.5 text-[9.5px] font-bold uppercase tracking-wider opacity-50">Por aba</p>
                      {searchData.perTab.filter((p) => p.count > 0).map((p) => (
                        <button key={p.tabId} type="button"
                          className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-[11.5px] hover:bg-black/5 dark:hover:bg-white/10"
                          onMouseDown={(e) => { e.preventDefault(); goToGlobal(p.firstGlobal) }}>
                          {p.tabId === activeId ? <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-blue-500" /> : <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-black/20 dark:bg-white/25" />}
                          <span className="min-w-0 flex-1 truncate">{p.title}</span>
                          <span className="shrink-0 tabular-nums opacity-60">{p.count}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {replaceFlash && (
                    <p className="px-0.5 pt-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">{replaceFlash}</p>
                  )}
                  <p className="px-0.5 pt-1 text-[10px] opacity-45">
                    {replaceMode ? 'Enter substitui e avança · Ctrl+Enter substitui tudo · Esc fecha · Alt+C/W/R opções' : 'Enter próxima · Shift+Enter anterior · Esc fecha · Alt+C/W/R opções'}
                  </p>
                </div>
              )}
            </div>

            {slash && filteredSlash.length > 0 && (
              <div
                style={{ left: slash.x, top: slash.y, width: menuW, transform: slash.flip ? 'translateY(-100%)' : undefined, maxHeight: 'min(290px, 72vh)' }}
                className="scroll-thin fixed z-[75] overflow-y-auto overflow-x-hidden rounded-xl border border-black/10 bg-white py-1 shadow-2xl dark:border-white/10 dark:bg-zinc-900"
                onMouseDown={(e) => e.preventDefault()}
              >
                {filteredSlash.map((it, i) => (
                  <button
                    key={it.id}
                    type="button"
                    onMouseEnter={() => setSlashIndex(i)}
                    onClick={() => runSlash(it)}
                    className={`flex w-full items-center gap-2.5 px-2.5 py-[7px] text-left text-[13px] ${i === slashIndex ? 'bg-blue-600/10 dark:bg-blue-500/15' : ''}`}
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-black/5 dark:bg-white/10">{it.icon}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{it.label}</span>
                    <span className="shrink-0 font-mono text-[10px] opacity-45">{it.hint}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {!minWeb && !focusMode && (
          <footer
            onMouseDown={dragMouseDown}
            onClickCapture={clickGuard}
            className="flex h-6 shrink-0 select-none items-center gap-2 border-t border-black/10 px-2.5 text-[10.5px] opacity-60 dark:border-white/10"
          >
            <span className="shrink-0 tabular-nums">{words} palavras</span>
            <span aria-hidden>·</span>
            <span className="shrink-0 tabular-nums" title="Quantidade de linhas da nota">{lines} linhas</span>
            <span aria-hidden>·</span>
            <span className="shrink-0 tabular-nums" title={`Tamanho da nota (JSON salvo): ${fileBytes} bytes`}>{formatFileSize(fileBytes)}</span>
            <span aria-hidden>·</span>
            <span className="shrink-0">{saveFailed ? <b className="text-red-500" title="Armazenamento cheio: exporte a nota (Ctrl+S) ou remova imagens">NÃO SALVO</b> : savedAt ? `Salvo ${savedAt}` : 'Salvando…'}</span>
            <button
              type="button"
              title={autoZoom ? 'Zoom automático pela largura (clique para fixar 100%)' : 'Zoom (Ctrl + / Ctrl − / Ctrl+roda). Clique para 100%'}
              onClick={() => applyManualZoom(1)}
              className={`shrink-0 rounded px-1 font-mono tabular-nums hover:bg-black/10 dark:hover:bg-white/10 ${zoom !== 1 ? 'font-semibold text-blue-500 opacity-100' : ''}`}
            >
              {Math.round(zoom * 100)}%{autoZoom ? ' auto' : ''}
            </button>
            {ghost && <span className="flex shrink-0 items-center gap-1 text-blue-500"><Ghost size={11} /> fantasma ativo</span>}
            <span className="ml-auto hidden min-w-0 truncate min-[360px]:block">/ blocos · Ctrl+F buscar · Ctrl+Shift+V rascunho · Ctrl+S salvar · {shortcut}</span>
          </footer>
        )}
          </div>
        </div>

        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={onImageFile} aria-label="Escolher imagem" />

        {tabMenu && (() => {
          const mt = tabs.find((t) => t.id === tabMenu.tabId)
          if (!mt) return null
          const mgroup = mt.groupId ? groupById.get(mt.groupId) : undefined
          const hasOther = tabs.some((t) => t.id !== mt.id && (t.contextId ?? 1) === activeContextId)
          const mi = 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40'
          const closeMenu = () => setTabMenu(null)
          return (
            <>
              <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-[85] cursor-default" onClick={closeMenu} />
              <div
                style={{ left: Math.max(6, Math.min(tabMenu.x, window.innerWidth - 218)), top: Math.max(6, Math.min(tabMenu.y, window.innerHeight - 330)) }}
                className="fixed z-[86] max-h-[calc(100vh-12px)] w-[210px] overflow-y-auto rounded-xl border border-black/10 bg-white p-1.5 text-zinc-800 shadow-2xl dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-100"
                onMouseDown={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.preventDefault()}
              >
                <p className="flex items-center gap-1.5 px-2 pb-1 pt-0.5 text-[11px] font-semibold">
                  {mgroup && <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: mgroup.color }} />}
                  <span className="min-w-0 flex-1 truncate">{mt.title || 'Sem título'}</span>
                </p>
                <button type="button" className={mi} onClick={() => { closeMenu(); switchTab(mt.id) }}>Abrir aba</button>
                <button type="button" className={mi} onClick={() => { closeMenu(); togglePinTab(mt.id) }}>{mt.pinned ? <PinOff size={12} /> : <Pin size={12} />} {mt.pinned ? 'Desafixar aba' : 'Fixar aba (sempre primeiro)'}</button>
                <button type="button" className={mi} onClick={() => { closeMenu(); duplicateTab(mt.id) }}><CopyPlus size={12} /> Duplicar aba</button>
                <button type="button" className={mi} onClick={() => { closeMenu(); toggleTemplateTab(mt.id) }}><LayoutTemplate size={12} /> {mt.isTemplate ? 'Remover dos modelos' : 'Marcar como modelo'}</button>
                <div className="my-1 h-px bg-black/10 dark:bg-white/10" />
                <p className="px-2 pb-0.5 text-[9.5px] font-bold uppercase tracking-wider opacity-50">Arquivo e versões</p>
                {mt.filePath ? (
                  <>
                    <p className="flex items-center gap-1.5 px-2 pb-1 text-[11px] opacity-70" title={mt.filePath}><FileText size={12} className="shrink-0 text-emerald-600 dark:text-emerald-400" /><span className="min-w-0 flex-1 truncate">{fileDisplayName(mt.filePath)}</span></p>
                    <button type="button" className={mi} onClick={() => { const id = mt.id; closeMenu(); const t = tabsRef.current.find((x) => x.id === id); if (t) void saveFileTabNow(t).then((saved) => flashScratch(saved ? 'Arquivo atualizado.' : 'O arquivo já está atualizado.')) }}><Save size={12} /> Salvar no arquivo agora</button>
                    <button type="button" className={mi} onClick={() => { closeMenu(); void openVersions(mt.id) }}><Clock size={12} /> Versões desta nota…</button>
                    <button type="button" className={mi} onClick={() => { closeMenu(); void linkTabToFile(mt.id) }}><FolderOpen size={12} /> Salvar em outro arquivo…</button>
                    <button type="button" className={mi} onClick={() => { closeMenu(); unlinkTabFromFile(mt.id) }}><Unlink size={12} /> Desvincular do arquivo</button>
                  </>
                ) : (
                  <>
                    <button type="button" className={mi} onClick={() => { closeMenu(); void linkTabToFile(mt.id) }}><Save size={12} /> Salvar em arquivo (vincular)…</button>
                    <button type="button" className={mi} disabled onClick={() => {}} title="Vincule a nota a um arquivo para gerar versões"><Clock size={12} /> Versões (só p/ notas em arquivo)</button>
                  </>
                )}
                <button type="button" className={mi} onClick={() => { closeMenu(); applySplitDrop(mt.id, 'left') }}><Columns3 size={12} /> Dividir tela à esquerda</button>
                <button type="button" className={mi} onClick={() => { closeMenu(); applySplitDrop(mt.id, 'right') }}><Columns3 size={12} /> Dividir tela à direita</button>
                <div className="my-1 h-px bg-black/10 dark:bg-white/10" />
                <p className="px-2 pb-0.5 text-[9.5px] font-bold uppercase tracking-wider opacity-50">Grupo (stack)</p>
                {mgroup ? (
                  <>
                    <button type="button" className={mi} onClick={() => { closeMenu(); removeTabFromGroup(mt.id) }}>Remover deste grupo</button>
                    <button type="button" className={`${mi} text-red-500 hover:bg-red-500/10`} onClick={() => { closeMenu(); dissolveTabGroup(mgroup.id) }}>Desfazer grupo (liberar todas)</button>
                  </>
                ) : (
                  <>
                    <button type="button" className={mi} disabled={!hasOther} onClick={() => { closeMenu(); groupTabWithActive(mt.id) }}><Layers size={12} /> Novo grupo com outra aba</button>
                    {groups.map((g) => (
                      <button key={g.id} type="button" className={mi} onClick={() => { closeMenu(); addTabToGroup(mt.id, g.id) }}>
                        <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: g.color }} /> Adicionar ao {g.name}
                      </button>
                    ))}
                  </>
                )}
                <div className="my-1 h-px bg-black/10 dark:bg-white/10" />
                <p className="px-2 pb-0.5 text-[9.5px] font-bold uppercase tracking-wider opacity-50">Mover para contexto</p>
                <div className="flex flex-wrap gap-1 px-2 pb-1">
                  {contexts.map((ctx) => (
                    <button
                      key={ctx} type="button" disabled={ctx === (mt.contextId ?? 1)}
                      onClick={() => { closeMenu(); moveTabToContext(mt.id, ctx) }}
                      className={`flex h-6 w-7 items-center justify-center rounded-md border text-[11px] font-bold tabular-nums transition hover:bg-black/5 disabled:border-blue-500 disabled:bg-blue-600/20 disabled:text-blue-500 dark:hover:bg-white/10 ${ctx === (mt.contextId ?? 1) ? '' : 'border-black/10 dark:border-white/15'}`}
                    >
                      {ctx}
                    </button>
                  ))}
                </div>
                <div className="my-1 h-px bg-black/10 dark:bg-white/10" />
                <button type="button" className={`${mi} text-red-500 hover:bg-red-500/10`} onClick={() => { closeMenu(); closeTab(mt.id) }}><X size={12} /> {mt.pinned ? 'Desafixar (não fecha)' : 'Fechar aba'}</button>
              </div>
            </>
          )
        })()}

        {ctxColorMenu && (
          <>
            <button aria-hidden tabIndex={-1} className="fixed inset-0 z-[85] cursor-default" onClick={() => setCtxColorMenu(null)} />
            <div
              style={{ left: Math.max(6, Math.min(ctxColorMenu.x, window.innerWidth - 196)), top: Math.max(6, Math.min(ctxColorMenu.y, window.innerHeight - 170)) }}
              className="fixed z-[86] w-[188px] rounded-xl border border-black/10 bg-white p-2 text-zinc-800 shadow-2xl dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-100"
              onMouseDown={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
            >
              <p className="px-0.5 pb-1.5 text-[11px] font-semibold">Cor do contexto {ctxColorMenu.ctx}</p>
              <div className="flex flex-wrap gap-1.5">
                {CONTEXT_COLORS.map((c) => (
                  <button key={c} type="button" aria-label={`Cor ${c}`} title={c}
                    onClick={() => setContextColor(ctxColorMenu.ctx, c)}
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-white shadow transition hover:scale-110 ${contextColors[ctxColorMenu.ctx] === c ? 'ring-2 ring-offset-2 ring-zinc-500 dark:ring-offset-zinc-900' : ''}`}
                    style={{ background: c }}>
                    {contextColors[ctxColorMenu.ctx] === c && <Check size={12} />}
                  </button>
                ))}
              </div>
              <button type="button" className="mt-2 w-full rounded-md px-2 py-1 text-left text-[11.5px] hover:bg-black/5 dark:hover:bg-white/10"
                onClick={() => setContextColor(ctxColorMenu.ctx, null)}>
                Automática (padrão {defaultContextColor(ctxColorMenu.ctx)})
              </button>
              <div className="mx-0.5 my-1.5 h-px bg-black/10 dark:bg-white/10" />
              {isDeletableContext(contexts, ctxColorMenu.ctx) ? (
                <button type="button" className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[11.5px] font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
                  onClick={() => removeContext(ctxColorMenu.ctx)}>
                  <Trash2 size={12} /> Remover contexto {ctxColorMenu.ctx}
                </button>
              ) : (
                <button type="button" disabled title="Os contextos 1 a 4 são fixos e não podem ser removidos"
                  className="flex w-full cursor-not-allowed items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[11.5px] opacity-40">
                  <Lock size={11} /> Remover contexto (fixo)
                </button>
              )}
            </div>
          </>
        )}

        {scratchFlash && (
          <div className="pointer-events-none fixed bottom-9 left-1/2 z-[90] max-w-[92vw] -translate-x-1/2 truncate rounded-full bg-zinc-900/90 px-3 py-1.5 text-[11.5px] font-medium text-white shadow-2xl backdrop-blur dark:bg-white/90 dark:text-zinc-900">
            {scratchFlash}
          </div>
        )}

        {folderDrop && (
          <div
            className="fixed z-[92] flex items-center gap-1 rounded-lg border border-black/10 bg-white p-1 shadow-2xl dark:border-white/15 dark:bg-zinc-900"
            style={{
              left: Math.min(folderDrop.position.x, window.innerWidth - 280),
              top: Math.min(folderDrop.position.y + 14, window.innerHeight - 64),
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <span className="max-w-[120px] truncate px-1 text-[11px] font-medium opacity-70" title={folderDrop.path}>
              {folderDrop.path.split(/[\\/]/).filter(Boolean).pop() ?? folderDrop.path}
            </span>
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); insertDroppedPath() }}
              className="flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11.5px] font-medium hover:bg-black/[0.06] dark:hover:bg-white/10"
            >
              <FolderInput size={13} /> Inserir caminho
            </button>
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); insertDroppedTree() }}
              className="flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11.5px] font-medium hover:bg-black/[0.06] dark:hover:bg-white/10"
            >
              <Network size={13} /> Gerar árvore
            </button>
            <button
              type="button"
              aria-label="Fechar"
              onMouseDown={(e) => { e.preventDefault(); setFolderDrop(null) }}
              className="rounded-md p-1 hover:bg-black/[0.06] dark:hover:bg-white/10"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {peek && (
          <div
            style={{ left: peek.x, top: peek.y }}
            className="pointer-events-none fixed z-[88] w-[220px] rounded-xl border border-black/10 bg-white/97 p-2 text-zinc-800 opacity-97 shadow-2xl backdrop-blur dark:border-white/10 dark:bg-zinc-900/97 dark:text-zinc-100"
          >
            <p className="mb-1 truncate text-[11px] font-bold">{peek.title}</p>
            <ul className="space-y-1">
              {peek.items.slice(0, 4).map((it, idx) => (
                <li key={idx} className="min-w-0">
                  <span className="block truncate text-[11px] font-medium leading-tight">{it.title}</span>
                  <span className="block truncate text-[10px] leading-tight opacity-55">{it.preview}</span>
                </li>
              ))}
            </ul>
            {peek.items.length > 4 && <p className="mt-1 text-[10px] opacity-50">+{peek.items.length - 4} mais…</p>}
          </div>
        )}

        {dragState.phase === 'dragging' && dragTab && (
          <div
            style={{ left: dragState.x + 10, top: dragState.y + 10 }}
            className="pointer-events-none fixed z-[100] flex max-w-[160px] rotate-2 items-center gap-1 rounded-md border border-blue-400 bg-white px-2 py-1 text-[11px] font-semibold text-blue-600 shadow-xl dark:bg-zinc-900 dark:text-blue-400"
          >
            <span className="truncate">{dragTab.title || 'Sem título'}</span>
          </div>
        )}

        {versionsFor && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-3" onClick={() => setVersionsFor(null)}>
            <div
              className="flex max-h-[88vh] w-[min(400px,96vw)] flex-col overflow-hidden rounded-2xl border border-black/10 bg-[#fdfdfc] text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-[#17181c] dark:text-zinc-100"
              onClick={(e) => e.stopPropagation()}
              role="dialog" aria-label="Versões da nota"
            >
              <div className="flex h-10 shrink-0 items-center gap-2 border-b border-black/10 px-3 dark:border-white/10">
                <Clock size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">Versões — {versionsFor.title || 'Sem título'}</span>
                <button type="button" onClick={() => setVersionsFor(null)} className="shrink-0 rounded-md p-1 opacity-70 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10" aria-label="Fechar versões"><X size={15} /></button>
              </div>
              <div className="border-b border-black/10 px-3 py-2 text-[11px] leading-snug opacity-70 dark:border-white/10">
                Arquivo: <b className="break-all">{versionsFor.filePath ?? ''}</b>. Cada estado salvo desta nota fica aqui (até 20) — separado do backup genérico. Restaurar troca o conteúdo da aba e atualiza o arquivo.
              </div>
              <div className="scroll-thin overflow-y-auto p-3 text-[12.5px]">
                {versionEntries.length === 0 ? (
                  <p className="opacity-60">Nenhuma versão ainda — a primeira é criada no próximo salvamento automático no arquivo.</p>
                ) : (
                  <ul className="space-y-1">
                    {versionEntries.map((v, i) => (
                      <li key={v.id} className="flex items-center gap-2 rounded-lg bg-black/[0.04] px-2 py-1.5 dark:bg-white/[0.06]">
                        <FileText size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {new Date(v.savedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                            {i === 0 && <span className="ml-1.5 rounded-full bg-emerald-600/15 px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">atual</span>}
                          </span>
                          <span className="block text-[10.5px] opacity-55">.{v.format} · {(v.size / 1024).toFixed(1).replace('.', ',')} KB{v.title && v.title !== versionsFor.title ? ` · “${v.title}”` : ''}</span>
                        </span>
                        <button type="button" onClick={() => void restoreVersion(v)}
                          className={`shrink-0 rounded-md px-2 py-1 text-[11.5px] font-medium text-white ${armVersionId === v.id ? 'bg-red-500 hover:bg-red-400' : 'bg-emerald-600 hover:bg-emerald-500'}`}>
                          {armVersionId === v.id ? 'Confirmar?' : 'Restaurar'}
                        </button>
                        <button type="button" aria-label="Excluir versão"
                          onClick={() => { void deleteVersion(v.tabId, v.id).then(() => listVersions(v.tabId)).then(setVersionEntries) }}
                          className="shrink-0 rounded-md p-1 opacity-60 hover:bg-red-500/15 hover:text-red-500 hover:opacity-100"><Trash2 size={12} /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {selSum && (
          <div
            className="pointer-events-none fixed z-[70] rounded-full border border-black/10 bg-zinc-900/92 px-2.5 py-1 font-mono text-[11px] font-semibold text-white shadow-lg backdrop-blur-sm dark:border-white/20 dark:bg-zinc-800/95"
            style={{ left: selSum.x, top: selSum.y }}
          >
            {selSum.text}
          </div>
        )}

        {copyToast && (
          <div className="np-copy-toast pointer-events-none fixed bottom-5 left-1/2 z-[95] flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-emerald-300/40 bg-emerald-600 px-3 py-1.5 text-[12px] font-semibold text-white shadow-xl">
            <Check size={13} /> {copyToast}
          </div>
        )}

        {indexOpen && <IndexPanel bossShortcut={shortcut} onClose={() => setIndexOpen(false)} />}
        {closePrompt && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4">
            <div role="alertdialog" aria-label="Salvar alterações" className="w-full max-w-xs rounded-xl border border-black/10 bg-white p-4 text-sm shadow-xl dark:border-white/15 dark:bg-zinc-900">
              <p className="mb-3">Há alterações não salvas em {dirtyIds.length === 1 ? 'uma nota' : `${dirtyIds.length} notas`} em arquivo. Salvar antes de sair?</p>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className="rounded px-2 py-1 hover:bg-black/10 dark:hover:bg-white/10" onClick={() => void closeAnswer('cancel')}>Cancelar</button>
                <button type="button" className="rounded px-2 py-1 hover:bg-black/10 dark:hover:bg-white/10" onClick={() => void closeAnswer('discard')}>Fechar sem salvar</button>
                <button type="button" autoFocus className="rounded bg-blue-600 px-2 py-1 text-white" onClick={() => void closeAnswer('save')}>Salvar</button>
              </div>
            </div>
          </div>
        )}

        {settingsOpen && (
          <SettingsModal
            shortcut={shortcut}
            recording={recording}
            onRecord={() => setRecording(true)}
            shortcutError={shortcutError}
            snap={snapEnabled}
            onSnap={setSnapEnabled}
            ghostTimeout={ghostTimeout}
            onGhostTimeout={setGhostTimeout}
            zoom={zoom}
            onZoom={(v) => applyManualZoom(v)}
            autoZoom={autoZoom}
            onAutoZoom={setAutoZoom}
            scratchpadError={scratchpadError}
            backups={backups}
            backupMsg={backupMsg}
            onBackupNow={() => { void doBackupNow(true).then((ok) => setBackupMsg(ok ? 'Backup salvo agora.' : 'Nada mudou desde o último backup.')) }}
            onRestoreBackup={(id) => { void restoreBackupById(id) }}
            onDeleteBackup={(id) => { void deleteBackup(id).then(() => refreshBackups()) }}
            trash={trash}
            onRestore={restoreTrashItem}
            onClearTrash={() => setTrash([])}
            onClose={() => { setSettingsOpen(false); setRecording(false) }}
          />
        )}
      </div>

      {/* Alças de resize vivem na moldura transparente (fora do shell):
          7px fora + ~3px dentro da borda visual — a scrollbar (margem 3px)
          fica totalmente livre. Ocultas quando maximizado (sem resize). */}
      {!(maximized && !webSize) && (
        <div className="pointer-events-none absolute inset-0 z-[60]">
          {RESIZE_DIRS.map((d) => (
            <div
              key={d.dir}
              title="Redimensionar (diagonal nos cantos)"
              style={{ ...d.style, cursor: d.cursor }}
              className="pointer-events-auto absolute"
              onMouseDown={resizeMouseDown(d.dir)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
