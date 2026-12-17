import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { Plugin, PluginKey, Selection } from '@tiptap/pm/state'
import {
  AppWindow, Braces, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Container, Copy, Disc3,
  File, FileArchive, FileBadge, FileBox, FileChartPie, FileCode, FileCog, FileDatabase, FileDiff,
  FileImage, FileJson, FileKey, FileMusic, FileSpreadsheet, FileTerminal, FileText, FileType,
  FileVideoCamera, Folder, FolderOpen, Globe, Lock, Presentation, Search, X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  asciiToTreeLines, extCounts, extOf, formatBytes, linesToText, parseTreeLines, treeLinesToAscii,
  type TreeLine, type TreeSizeInfo,
} from '../lib/tree'
import { openPathNative } from '../lib/paths'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    folderTree: {
      insertFolderTree: (attrs?: { text?: string; rootPath?: string; sizes?: string }) => ReturnType
    }
  }
}

const SAMPLE_TREE = 'meu-projeto/\n\tsrc/\n\t\tApp.tsx # componente principal\n\t\tmain.ts\n\tREADME.md'

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.focus()
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch { return false }
  }
}

const has = (list: string[], ext: string) => list.includes(ext)

/** Ícone por tipo de arquivo — cobre os formatos comuns de uma máquina de usuário. */
function iconFor(name: string, folder: boolean, expanded: boolean) {
  if (folder) {
    return expanded
      ? <FolderOpen size={13} className="text-amber-500/90" />
      : <Folder size={13} className="text-amber-500/80" />
  }
  const lower = name.toLowerCase()
  const ext = extOf(name)
  // Arquivos especiais (sem extensão útil ou nome conhecido)
  if (['dockerfile', 'containerfile'].includes(lower) || lower.includes('docker')) return <Container size={13} className="text-sky-500/90" />
  if (lower.startsWith('makefile')) return <FileTerminal size={13} className="text-zinc-500" />
  if (lower.startsWith('.git') || lower === 'license' || lower.startsWith('license.')) return lower.startsWith('license') ? <FileBadge size={13} className="text-zinc-500" /> : <FileDiff size={13} className="text-orange-500/80" />
  if (lower.startsWith('readme')) return <FileText size={13} className="text-sky-400" />
  if (lower.startsWith('.env')) return <FileKey size={13} className="text-amber-500/90" />
  if (ext === 'lock') return <Lock size={13} className="text-zinc-500" />
  if (ext === 'log') return <FileText size={13} className="text-zinc-400" />

  if (has(['mp3', 'wav', 'flac', 'ogg', 'oga', 'm4a', 'aac', 'opus', 'aiff', 'aif', 'mid', 'midi', 'wma', 'ape'], ext))
    return <FileMusic size={13} className="text-rose-400/90" />
  if (has(['mp4', 'mkv', 'mov', 'avi', 'webm', 'mpeg', 'mpg', 'm4v', '3gp', 'flv', 'wmv', 'f4v'], ext))
    return <FileVideoCamera size={13} className="text-purple-400/90" />
  if (has(['iso', 'img', 'bin', 'cue', 'nrg'], ext)) return <Disc3 size={13} className="text-zinc-400" />
  if (has(['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'lz4', 'cab'], ext))
    return <FileArchive size={13} className="text-amber-600/90" />
  if (has(['exe', 'dll', 'msi', 'com', 'scr', 'sys', 'drv', 'app', 'deb', 'rpm', 'pkg', 'apk'], ext))
    return <FileCog size={13} className="text-zinc-500" />
  if (has(['html', 'htm', 'xhtml', 'shtml'], ext)) return <Globe size={13} className="text-orange-500/90" />
  if (has(['css', 'scss', 'sass', 'less', 'styl'], ext)) return <FileCode size={13} className="text-violet-400/90" />
  if (has(['json', 'jsonc', 'json5'], ext)) return <FileJson size={13} className="text-yellow-500/90" />
  if (has(['yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'properties', 'plist', 'env'], ext))
    return <Braces size={13} className="text-teal-500/80" />
  if (has(['xml', 'svgz', 'plist'], ext)) return <FileCode size={13} className="text-teal-500/80" />
  if (has(['db', 'sqlite', 'sqlite3', 'mdb', 'accdb', 'sql', 'dump'], ext))
    return <FileDatabase size={13} className="text-emerald-500/90" />
  if (has(['pem', 'key', 'crt', 'cer', 'der', 'p12', 'pfx', 'gpg', 'pgp', 'asc', 'kdbx'], ext))
    return <FileKey size={13} className="text-amber-500/90" />
  if (has(['pdf'], ext)) return <FileText size={13} className="text-red-400/90" />
  if (has(['doc', 'docx', 'odt', 'rtf', 'pages', 'tex', 'epub', 'mobi', 'azw3'], ext))
    return <FileText size={13} className="text-blue-400/90" />
  if (has(['ppt', 'pptx', 'odp', 'key'], ext)) return <Presentation size={13} className="text-orange-400/90" />
  if (has(['xls', 'xlsx', 'csv', 'tsv', 'ods', 'numbers'], ext))
    return <FileSpreadsheet size={13} className="text-green-500/90" />
  if (has(['png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'avif', 'tiff', 'tif', 'heic', 'heif', 'raw', 'psd'], ext))
    return <FileImage size={13} className="text-pink-400/80" />
  if (ext === 'svg') return <FileImage size={13} className="text-pink-400/80" />
  if (has(['ttf', 'otf', 'woff', 'woff2', 'eot'], ext)) return <FileType size={13} className="text-zinc-400" />
  if (has(['blend', 'fbx', 'obj', 'stl', '3mf', 'step', 'stp', 'dwg', 'dxf', 'skp'], ext))
    return <FileBox size={13} className="text-cyan-500/80" />
  if (has(['sh', 'bash', 'zsh', 'fish', 'ps1', 'psm1', 'bat', 'cmd'], ext))
    return <FileTerminal size={13} className="text-green-400/90" />
  if (has(['md', 'markdown', 'txt', 'text', 'rst'], ext)) return <FileText size={13} className="text-zinc-400" />
  if (has(['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs', 'rs', 'py', 'pyw', 'go', 'java', 'kt', 'kts', 'scala', 'c', 'h', 'cpp', 'hpp', 'cc', 'cxx', 'hxx', 'cs', 'rb', 'php', 'swift', 'lua', 'pl', 'r', 'jl', 'ex', 'exs', 'erl', 'hs', 'ml', 'fs', 'fsx', 'nim', 'zig', 'sol', 'vue', 'svelte', 'astro'], ext))
    return <FileCode size={13} className="text-sky-500/80" />
  if (has(['csv'], ext)) return <FileChartPie size={13} className="text-green-500/80" />
  if (has(['app'], ext)) return <AppWindow size={13} className="text-zinc-400" />
  return <File size={13} className="text-zinc-400/70" />
}

type EditableLine = { depth: number; name: string; comment: string | null }
type SearchMode = 'name' | 'ext'

const normTxt = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function FolderTreeView({ node, updateAttributes, deleteNode, editor }: ReactNodeViewProps) {
  const text = String(node.attrs.text ?? '')
  const rootPath = String(node.attrs.rootPath ?? '')
  const sizesJson = String(node.attrs.sizes ?? '')
  const sizes = useMemo<Record<string, TreeSizeInfo>>(() => {
    if (!sizesJson) return {}
    try { return JSON.parse(sizesJson) as Record<string, TreeSizeInfo> } catch { return {} }
  }, [sizesJson])
  const parsed = useMemo(() => parseTreeLines(text), [text])
  const relPaths = useMemo(() => {
    const stack: string[] = []
    return parsed.map((l) => {
      if (l.depth === 0) return '' // root abre o basePath direto
      stack[l.depth] = l.name.replace(/[\\/]+$/, '')
      stack.length = l.depth + 1
      return stack.slice(1).join('/')
    })
  }, [parsed])
  // Guardado no próprio nó: sobrevive a trocar de aba e reabrir o app.
  const collapsed: number[] = (node.attrs.collapsed as number[] | undefined) ?? []
  const setCollapsed = (next: number[] | ((prev: number[]) => number[])) =>
    updateAttributes({ collapsed: typeof next === 'function' ? next(collapsed) : next })
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<SearchMode>('name')
  const nameRefs = useRef<Array<HTMLInputElement | null>>([])
  const commentRefs = useRef<Array<HTMLInputElement | null>>([])
  const rowRefs = useRef<Array<HTMLDivElement | null>>([])
  const pending = useRef<{ idx: number; field: 'name' | 'comment' } | null>(null)
  const lastScrolled = useRef(-1)

  useEffect(() => {
    const p = pending.current
    if (!p) return
    pending.current = null
    const el = p.field === 'name' ? nameRefs.current[p.idx] : commentRefs.current[p.idx]
    if (el) {
      el.focus()
      const len = el.value.length
      try { el.setSelectionRange(len, len) } catch { /* noop */ }
    }
  })

  const strip = (l: TreeLine): EditableLine => ({ depth: l.depth, name: l.name, comment: l.comment })
  const commit = (next: EditableLine[]) => {
    const rows = next.length ? next : [{ depth: 0, name: '', comment: null }]
    updateAttributes({ text: linesToText(rows) })
  }

  const hasChildren = (i: number) => {
    const next = parsed[i + 1]
    return !!next && next.depth > parsed[i].depth
  }
  const folderIdxs = useMemo(
    () => parsed.flatMap((_, i) => (hasChildren(i) ? [i] : [])),
    // hasChildren depende de parsed; recalcular quando parsed muda
    [parsed],
  )
  const allCollapsed = folderIdxs.length > 0 && folderIdxs.every((i) => collapsed.includes(i))

  /* ---- Busca dentro do bloco (nome ou extensão) ---- */
  const searching = searchOpen && query.trim() !== ''
  const matches = useMemo<boolean[]>(() => {
    if (!searching) return parsed.map(() => false)
    const q = mode === 'ext' ? query.trim().replace(/^\./, '').toLowerCase() : normTxt(query.trim())
    if (!q) return parsed.map(() => false)
    return parsed.map((l) => (mode === 'ext' ? extOf(l.name) === q : normTxt(l.name).includes(q)))
  }, [parsed, query, mode, searching])
  const matchCount = matches.filter(Boolean).length

  const visible = useMemo<boolean[]>(() => {
    if (searching) {
      // Mostra os acertos + ancestrais deles (ignora recolhidos).
      const show = new Set<number>()
      const stack: number[] = []
      parsed.forEach((l, i) => {
        if (matches[i]) {
          show.add(i)
          for (const a of stack) show.add(a)
        }
        stack[l.depth] = i
        stack.length = l.depth + 1
      })
      return parsed.map((_, i) => show.has(i))
    }
    const out: boolean[] = []
    let hidden = false
    let minHiddenDepth = Infinity
    parsed.forEach((l, i) => {
      if (hidden && l.depth > minHiddenDepth) {
        out.push(false)
      } else {
        out.push(true)
        hidden = false
        if (collapsed.includes(i)) {
          hidden = true
          minHiddenDepth = l.depth
        }
      }
    })
    return out
  }, [parsed, collapsed, searching, matches])

  const scrollToMatch = (idx: number) => {
    lastScrolled.current = idx
    rowRefs.current[idx]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  useEffect(() => {
    if (!searching) return
    const first = matches.indexOf(true)
    if (first >= 0) {
      const id = window.requestAnimationFrame(() => scrollToMatch(first))
      return () => window.cancelAnimationFrame(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, mode, searching])

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      const idxs = matches.flatMap((m, i) => (m ? [i] : []))
      if (!idxs.length) return
      const next = idxs.find((i) => i > lastScrolled.current) ?? idxs[0]
      scrollToMatch(next)
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setQuery('')
      setSearchOpen(false)
    }
  }

  const exts = useMemo(() => extCounts(parsed), [parsed])
  const folderCount = parsed.filter((l) => l.folder).length
  const fileCount = parsed.length - folderCount
  const rootInfo = sizes['']

  const maxName = Math.max(10, ...parsed.map((l) => l.name.length))

  const focusSibling = (fromIdx: number, dir: 1 | -1, field: 'name' | 'comment') => {
    let i = fromIdx + dir
    while (i >= 0 && i < parsed.length && !visible[i]) i += dir
    if (i >= 0 && i < parsed.length) pending.current = { idx: i, field }
  }

  const onLineKey = (e: React.KeyboardEvent<HTMLInputElement>, idx: number, field: 'name' | 'comment') => {
    const lines = parsed.map(strip)
    if (e.key === 'Tab') {
      e.preventDefault()
      e.stopPropagation()
      const d = Math.max(0, Math.min(8, lines[idx].depth + (e.shiftKey ? -1 : 1)))
      if (d === lines[idx].depth) return
      lines[idx] = { ...lines[idx], depth: d }
      pending.current = { idx, field }
      commit(lines)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      lines.splice(idx + 1, 0, { depth: lines[idx].depth, name: '', comment: null })
      pending.current = { idx: idx + 1, field: 'name' }
      commit(lines)
      return
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); focusSibling(idx, 1, field); return }
    if (e.key === 'ArrowUp') { e.preventDefault(); focusSibling(idx, -1, field); return }
    if (e.key === 'Backspace' && field === 'name' && e.currentTarget.value === '' && e.currentTarget.selectionStart === 0 && lines.length > 1) {
      e.preventDefault()
      e.stopPropagation()
      lines.splice(idx, 1)
      pending.current = { idx: Math.max(0, idx - 1), field: 'name' }
      commit(lines)
    }
  }

  const onNameChange = (idx: number, v: string) => {
    const lines = parsed.map(strip)
    const cm = /^(.*?)\s+#(\s.*|\s*)$/.exec(v)
    if (cm) {
      lines[idx] = { ...lines[idx], name: cm[1], comment: (cm[2] ?? '').replace(/^\s+/, '') }
      pending.current = { idx, field: 'comment' }
      commit(lines)
      return
    }
    lines[idx] = { ...lines[idx], name: v }
    commit(lines)
  }

  const onCommentChange = (idx: number, v: string) => {
    const lines = parsed.map(strip)
    lines[idx] = { ...lines[idx], comment: v }
    commit(lines)
  }

  const toggleCollapsed = (idx: number) => {
    setCollapsed((prev) => (prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]))
  }

  const toggleAll = () => setCollapsed(allCollapsed ? [] : folderIdxs)

  const copyAscii = () => {
    void copyText(treeLinesToAscii(text)).then((ok) => {
      if (ok) window.dispatchEvent(new CustomEvent('noteplus:copied'))
    })
  }
  const copyMarkdown = () => {
    const ascii = treeLinesToAscii(text)
    if (!ascii) return
    void copyText(`\`\`\`text\n${ascii}\n\`\`\``).then((ok) => {
      if (ok) window.dispatchEvent(new CustomEvent('noteplus:copied'))
    })
  }

  const inputCls = 'min-w-0 bg-transparent font-mono outline-none placeholder:opacity-40'
  const stop = { onMouseDown: (e: React.MouseEvent) => e.stopPropagation() }
  const hdrBtn = 'flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium hover:bg-black/10 dark:hover:bg-white/10'

  return (
    <NodeViewWrapper
      data-folder-tree=""
      className="np-tree-block group relative mb-1 mt-1 rounded-lg border border-black/10 bg-black/[0.03] px-2 py-1.5 dark:border-white/10 dark:bg-white/[0.04]"
      contentEditable={false}
    >
      <div className="absolute bottom-full right-0 z-20 hidden items-center gap-0.5 whitespace-nowrap rounded-t-lg border border-black/10 bg-white px-1 py-0.5 shadow-md group-focus-within:flex group-hover:flex dark:border-white/15 dark:bg-zinc-900">
        <button
          type="button"
          title={searchOpen ? 'Fechar busca na árvore' : 'Buscar na árvore (nome ou extensão)'}
          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setSearchOpen((v) => !v) }}
          className={`${hdrBtn} ${searchOpen ? 'bg-black/10 dark:bg-white/15' : ''}`}
        >
          <Search size={12} />
        </button>
        <button
          type="button"
          title={allCollapsed ? 'Expandir todas as pastas' : 'Recolher todas as pastas'}
          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); toggleAll() }}
          className={hdrBtn}
        >
          {allCollapsed ? <ChevronsUpDown size={12} /> : <ChevronsDownUp size={12} />}
        </button>
        <button
          type="button"
          title="Copiar como Markdown (bloco ```text) para o README"
          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); copyMarkdown() }}
          className={hdrBtn}
        >
          <Copy size={12} /> MD
        </button>
        <button
          type="button"
          title="Copiar como ASCII (├── └──) para o README"
          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); copyAscii() }}
          className={hdrBtn}
        >
          <Copy size={12} /> ASCII
        </button>
        {editor.isEditable && (
          <button
            type="button"
            title="Remover árvore"
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); deleteNode() }}
            className="rounded p-0.5 opacity-70 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {searchOpen && (
        <div className="mb-1.5 mr-0 rounded-md bg-black/[0.04] p-1.5 dark:bg-white/[0.05]" {...stop}>
          <div className="flex items-center gap-1">
            <Search size={12} className="shrink-0 opacity-50" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder={mode === 'ext' ? 'extensão (ex.: tsx)' : 'buscar por nome…'}
              aria-label="Buscar na árvore"
              className="min-w-0 flex-1 bg-transparent font-mono text-[12px] outline-none placeholder:opacity-40"
            />
            <span className="flex shrink-0 overflow-hidden rounded-md border border-black/10 text-[10px] font-medium dark:border-white/15">
              {(['name', 'ext'] as SearchMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setMode(m) }}
                  className={`px-1.5 py-0.5 ${mode === m ? 'bg-black/15 dark:bg-white/20' : 'hover:bg-black/5 dark:hover:bg-white/10'}`}
                >
                  {m === 'name' ? 'Nome' : 'Extensão'}
                </button>
              ))}
            </span>
            {searching && <span className="shrink-0 text-[10px] opacity-60">{matchCount} resultado{matchCount === 1 ? '' : 's'} · Enter alterna</span>}
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {exts.map(({ ext, count }) => (
              <button
                key={ext}
                type="button"
                title={`Mostrar só .${ext} (${count} arquivo${count === 1 ? '' : 's'})`}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setMode('ext'); setQuery(ext) }}
                className={`flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[10px] ${mode === 'ext' && query.toLowerCase() === ext ? 'border-blue-500/50 bg-blue-500/15' : 'border-black/10 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10'}`}
              >
                {iconFor(`arquivo.${ext}`, false, false)}
                <span>.{ext}</span>
                <span className="opacity-50">×{count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="font-mono text-[12.5px] leading-[1.75]">
        {parsed.map((l, idx) => {
          if (!visible[idx]) return null
          const kids = hasChildren(idx)
          const isCollapsed = !searching && collapsed.includes(idx)
          const isMatch = searching && matches[idx]
          const info = sizes[relPaths[idx]]
          const base = rootPath.replace(/[\\/]+$/, '')
          const targetPath = rootPath ? (relPaths[idx] ? `${base}\\${relPaths[idx].replace(/\//g, '\\')}` : base) : ''
          return (
            <div
              key={idx}
              ref={(el) => { rowRefs.current[idx] = el }}
              className={`np-tree-row rounded px-0.5 ${isMatch ? 'bg-amber-400/20 dark:bg-amber-400/15' : ''}`}
            >
              {l.ancestorLasts.map((last, lvl) => (
                <span key={lvl} className="np-tree-cell" aria-hidden>
                  {!last && <span className="np-tree-vline" />}
                </span>
              ))}
              {l.depth > 0 && (
                <span className="np-tree-cell" aria-hidden>
                  <span className="np-tree-hline" />
                  <span className="np-tree-vline" style={{ height: l.isLast ? '50%' : '100%' }} />
                </span>
              )}
              {kids ? (
                <button
                  type="button"
                  aria-label={isCollapsed ? 'Expandir pasta' : 'Recolher pasta'}
                  title={isCollapsed ? 'Expandir' : 'Recolher'}
                  onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); toggleCollapsed(idx) }}
                  className="np-tree-chevron"
                >
                  {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                </button>
              ) : (
                <span className="np-tree-chevron" aria-hidden />
              )}
              <span className="flex shrink-0 items-center px-0.5" aria-hidden>
                {iconFor(l.name, l.folder, kids && !isCollapsed)}
              </span>
              <input
                ref={(el) => { nameRefs.current[idx] = el }}
                value={l.name}
                style={{ width: `${Math.min(38, maxName + 1)}ch` }}
                onChange={(e) => onNameChange(idx, e.target.value)}
                onKeyDown={(e) => onLineKey(e, idx, 'name')}
                onMouseDown={(e) => {
                  e.stopPropagation()
                  if ((e.ctrlKey || e.metaKey) && rootPath) {
                    e.preventDefault()
                    void openPathNative(targetPath)
                  }
                }}
                title={targetPath ? `${targetPath} — Ctrl+clique abre no Explorer` : undefined}
                aria-label="Nome do arquivo ou pasta"
                placeholder={parsed.length === 1 && idx === 0 ? 'pasta/ — Enter cria linha · Tab indenta · # comentário' : ''}
                className={`${inputCls} flex-[0_1_auto] ${isMatch ? 'font-bold' : ''}`}
              />
              {l.comment !== null && (
                <input
                  ref={(el) => { commentRefs.current[idx] = el }}
                  value={l.comment}
                  size={Math.max(6, l.comment.length + 1)}
                  onChange={(e) => onCommentChange(idx, e.target.value)}
                  onKeyDown={(e) => onLineKey(e, idx, 'comment')}
                  {...stop}
                  aria-label="Comentário da linha"
                  placeholder="comentário"
                  className={`${inputCls} np-tree-comment`}
                />
              )}
              {info && (
                <span className="np-tree-size ml-auto whitespace-nowrap pl-3 font-mono text-[10.5px] opacity-50" title={l.folder ? `${info.files} arquivo(s) dentro — ${info.size} bytes` : `${info.size} bytes`}>
                  {l.folder && info.files > 0 ? `${info.files} arq · ` : ''}{formatBytes(info.size)}
                </span>
              )}
            </div>
          )
        })}
      </div>

      {parsed.length > 1 && (
        <div className="mt-0.5 flex items-center gap-2 px-0.5 text-[10px] opacity-45">
          <span>{folderCount} pasta{folderCount === 1 ? '' : 's'} · {fileCount} arquivo{fileCount === 1 ? '' : 's'}</span>
          {rootInfo && <span>· {formatBytes(rootInfo.size)} no total</span>}
          {exts.length > 0 && <span>· {exts.length} tipo{exts.length === 1 ? '' : 's'} de arquivo</span>}
          {rootPath && <span className="ml-auto min-w-0 truncate" title={rootPath}>{rootPath}</span>}
        </div>
      )}
    </NodeViewWrapper>
  )
}

export const FolderTree = Node.create({
  name: 'folderTree',
  group: 'block',
  // Sem conteúdo (o texto vive em attrs): um bloco folha não cria a área oculta acima da árvore.
  atom: true,

  addAttributes() {
    return {
      text: { default: '' },
      rootPath: { default: '' },
      sizes: { default: '' },
      collapsed: { default: [], rendered: false },
    }
  },

  parseHTML() {
    return [{
      tag: 'pre[data-folder-tree]',
      getAttrs: (el) => ({ text: (el as HTMLElement).textContent ?? '' }),
    }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['pre', { 'data-folder-tree': '', ...HTMLAttributes }, String(node.attrs.text ?? '')]
  },

  addNodeView() {
    return ReactNodeViewRenderer(FolderTreeView)
  },

  addCommands() {
    return {
      insertFolderTree:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { text: attrs?.text ?? SAMPLE_TREE, rootPath: attrs?.rootPath ?? '', sizes: attrs?.sizes ?? '' },
          }),
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('folderTreePaste'),
        props: {
          handlePaste(view, event) {
            const text = event.clipboardData?.getData('text/plain') ?? ''
            const lines = asciiToTreeLines(text)
            if (!lines) return false
            const { selection, schema } = view.state
            if (selection.$from.parent.type.name === 'folderTree') return false
            const node = schema.nodes.folderTree.create({ text: lines })
            const tr = view.state.tr.replaceWith(selection.from, selection.to, node)
            try {
              tr.setSelection(Selection.near(tr.doc.resolve(selection.from + 1)))
            } catch { /* cursor fica onde der */ }
            view.dispatch(tr)
            view.focus()
            return true
          },
        },
      }),
    ]
  },
})
