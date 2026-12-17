import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { Pause, Play, RotateCcw, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    focusTimer: {
      insertFocusTimer: (attrs?: { label?: string; mode?: 'timer' | 'stopwatch'; minutes?: number }) => ReturnType
    }
  }
}

type TimerMode = 'timer' | 'stopwatch'

function fmtMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const t0 = ctx.currentTime
    for (const off of [0, 0.22]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, t0 + off)
      gain.gain.exponentialRampToValueAtTime(0.18, t0 + off + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.18)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t0 + off)
      osc.stop(t0 + off + 0.2)
    }
  } catch { /* áudio indisponível */ }
}

function FocusTimerView({ node, updateAttributes, selected, deleteNode, editor }: ReactNodeViewProps) {
  const mode = (String(node.attrs.mode ?? 'timer') as TimerMode) === 'stopwatch' ? 'stopwatch' : 'timer'
  const minutes = Math.min(999, Math.max(1, Number(node.attrs.minutes ?? 25) || 25))
  const label = String(node.attrs.label ?? 'Foco')
  const [draft, setDraft] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [finished, setFinished] = useState(false)
  const [displayMs, setDisplayMs] = useState(mode === 'timer' ? minutes * 60_000 : 0)
  const remainRef = useRef(minutes * 60_000)
  const elapsedRef = useRef(0)
  const endAtRef = useRef(0)
  const startedAtRef = useRef(0)
  const beepedRef = useRef(false)

  // Reinicia o estado quando o modo muda (botões Timer/Cronômetro ou outro painel).
  useEffect(() => {
    setRunning(false)
    setFinished(false)
    beepedRef.current = false
    remainRef.current = minutes * 60_000
    elapsedRef.current = 0
    setDisplayMs(mode === 'timer' ? minutes * 60_000 : 0)
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!running) return
    const t = window.setInterval(() => {
      if (mode === 'timer') {
        const rem = endAtRef.current - Date.now()
        if (rem <= 0) {
          remainRef.current = 0
          setDisplayMs(0)
          setRunning(false)
          setFinished(true)
          if (!beepedRef.current) { beepedRef.current = true; beep() }
        } else {
          remainRef.current = rem
          setDisplayMs(rem)
        }
      } else {
        const el = elapsedRef.current + (Date.now() - startedAtRef.current)
        setDisplayMs(el)
      }
    }, 200)
    return () => window.clearInterval(t)
  }, [running, mode])

  const reset = () => {
    setRunning(false)
    setFinished(false)
    beepedRef.current = false
    remainRef.current = minutes * 60_000
    elapsedRef.current = 0
    setDisplayMs(mode === 'timer' ? minutes * 60_000 : 0)
  }

  const toggle = () => {
    if (finished) { reset(); return }
    if (running) {
      if (mode === 'timer') remainRef.current = Math.max(0, endAtRef.current - Date.now())
      else elapsedRef.current += Date.now() - startedAtRef.current
      setRunning(false)
    } else {
      if (mode === 'timer') endAtRef.current = Date.now() + remainRef.current
      else startedAtRef.current = Date.now()
      setRunning(true)
    }
  }

  const switchMode = (next: TimerMode) => {
    if (next === mode) return
    updateAttributes({ mode: next })
  }

  const btnCls = 'flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-white transition'
  const smallBtn = (active: boolean) =>
    `shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition ${active ? 'bg-blue-600 text-white' : 'bg-black/[0.07] opacity-70 hover:opacity-100 dark:bg-white/12'}`

  return (
    <NodeViewWrapper
      data-focus-timer=""
      className={`focus-timer-node group flex flex-wrap items-center gap-2 py-1 pr-1 ${selected ? 'is-selected' : ''}`}
      contentEditable={false}
    >
      <button
        type="button"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={toggle}
        title={finished ? 'Terminou — clique para reiniciar' : running ? 'Pausar' : mode === 'timer' ? 'Iniciar timer' : 'Iniciar cronômetro'}
        aria-label={running ? 'Pausar' : 'Iniciar'}
        className={`${btnCls} ${finished ? 'bg-red-500' : running ? 'bg-amber-500 hover:bg-amber-400' : 'bg-emerald-600 hover:bg-emerald-500'}`}
      >
        {running ? <Pause size={13} /> : <Play size={13} className="translate-x-[1px]" />}
      </button>
      <span
        className={`shrink-0 font-mono text-[15px] font-semibold tabular-nums ${finished ? 'focus-timer-finished text-red-500' : ''}`}
        title={finished ? 'Terminou!' : mode}
      >
        {finished ? 'Terminou!' : fmtMs(displayMs)}
      </span>
      <input
        value={draft ?? label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => { updateAttributes({ label: e.target.value || 'Foco' }); setDraft(null) }}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
        onMouseDown={(e) => e.stopPropagation()}
        aria-label="Rótulo do timer"
        className="min-w-[70px] flex-1 bg-transparent text-[13px] font-medium outline-none placeholder:opacity-40"
        placeholder="Foco"
      />
      {mode === 'timer' && !running && !finished && (
        <label className="flex shrink-0 items-center gap-1 text-[11px] opacity-60">
          <input
            type="number"
            min={1}
            max={999}
            value={minutes}
            onChange={(e) => {
              const v = Math.min(999, Math.max(1, Number(e.target.value) || 1))
              updateAttributes({ minutes: v })
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            aria-label="Duração em minutos"
            title="Duração em minutos"
            className="w-[52px] rounded-md border border-black/10 bg-transparent px-1 py-0.5 text-center text-[12px] outline-none dark:border-white/15"
          />
          min
        </label>
      )}
      <button type="button" className={smallBtn(mode === 'timer')} onMouseDown={(e) => e.stopPropagation()} onClick={() => switchMode('timer')} title="Contagem regressiva até zerar (alerta sonoro)">Timer</button>
      <button type="button" className={smallBtn(mode === 'stopwatch')} onMouseDown={(e) => e.stopPropagation()} onClick={() => switchMode('stopwatch')} title="Conta para cima até pausar">Cronômetro</button>
      <button
        type="button"
        title="Reiniciar"
        aria-label="Reiniciar"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={reset}
        className="shrink-0 rounded-full p-1 opacity-60 transition hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
      >
        <RotateCcw size={13} />
      </button>
      {editor.isEditable && (
        <button
          type="button"
          title="Remover timer"
          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); deleteNode() }}
          className="shrink-0 rounded p-0.5 opacity-0 transition-opacity hover:bg-black/10 group-hover:opacity-60 dark:hover:bg-white/10"
        >
          <X size={13} />
        </button>
      )}
    </NodeViewWrapper>
  )
}

export const FocusTimer = Node.create({
  name: 'focusTimer',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      label: { default: 'Foco' },
      mode: { default: 'timer' },
      minutes: { default: 25 },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-focus-timer]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-focus-timer': '', ...HTMLAttributes }]
  },

  addNodeView() {
    return ReactNodeViewRenderer(FocusTimerView)
  },

  addCommands() {
    return {
      insertFocusTimer:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              label: attrs?.label ?? 'Foco',
              mode: attrs?.mode ?? 'timer',
              minutes: attrs?.minutes ?? 25,
            },
          }),
    }
  },
})
