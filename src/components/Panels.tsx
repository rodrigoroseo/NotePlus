import { Bug, ClipboardPaste, Database, Droplet, Download, Eraser, Eye, FileCode, Ghost, ImagePlus, Lightbulb, Moon, RotateCcw, Settings2, Sun, TriangleAlert, Undo2, Upload, X } from 'lucide-react'
import { BackgroundOptions } from './BackgroundOptions'
import type { TrashItem } from '../lib/store'
import type { BackupEntry } from '../lib/backup'

const itemCls = 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] hover:bg-black/5 dark:hover:bg-white/10'
const sep = <div className="my-1 h-px bg-black/10 dark:bg-white/10" />

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <span role="switch" aria-checked={on} aria-label={label} title={label}
      onClick={(e) => { e.stopPropagation(); onClick() }}
      onMouseDown={(e) => e.stopPropagation()}
      className={`relative inline-block h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${on ? 'bg-blue-600' : 'bg-zinc-400/40 dark:bg-zinc-600'}`}>
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
    </span>
  )
}

export type GearMenuProps = {
  dark: boolean
  onToggleTheme: () => void
  opacity: number
  onOpacity: (v: number) => void
  ghost: boolean
  onToggleGhost: () => void
  focusMode: boolean
  onToggleFocus: () => void
  trashCount: number
  onExportMd: () => void
  onExportJson: () => void
  onExportHtml: () => void
  onImportText: () => void
  onInsertImage: () => void
  onClear: () => void
  armClear: boolean
  onOpenSettings: () => void
}

export function GearMenu(p: GearMenuProps) {
  return (
    <div className="absolute right-0 top-8 z-[66] w-[min(232px,94vw)] rounded-xl border border-black/10 bg-white p-1.5 text-zinc-800 shadow-2xl dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-100"
      onMouseDown={(e) => e.stopPropagation()}>
      <button type="button" onClick={p.onToggleTheme} className={itemCls}>
        {p.dark ? <Sun size={14} /> : <Moon size={14} />} Tema {p.dark ? 'claro' : 'escuro'}
        <span className="ml-auto text-[10px] font-medium uppercase tracking-wide opacity-50">{p.dark ? 'Escuro' : 'Claro'}</span>
      </button>
      <div className="px-2 py-1.5">
        <label className="mb-1 flex items-center justify-between text-[11px] font-medium opacity-70">
          <span className="flex items-center gap-1.5"><Droplet size={12} /> Opacidade</span>
          <span className="font-mono">{p.opacity}%</span>
        </label>
        <input type="range" min={45} max={100} value={p.opacity} onChange={(e) => p.onOpacity(Number(e.target.value))}
          className="w-full accent-blue-600" aria-label="Opacidade" />
      </div>
      <button type="button" onClick={p.onToggleGhost} className={itemCls} aria-pressed={p.ghost}>
        <Ghost size={14} className={p.ghost ? 'text-blue-500' : ''} /> Modo fantasma (clicar através)
        <span className="ml-auto"><Toggle on={p.ghost} onClick={p.onToggleGhost} label="Modo fantasma" /></span>
      </button>
      <button type="button" onClick={p.onToggleFocus} className={itemCls} aria-pressed={p.focusMode}>
        <Eye size={14} className={p.focusMode ? 'text-blue-500' : ''} /> Modo foco (oculta abas/contextos)
        <span className="ml-auto font-mono text-[10px] opacity-50">F11</span>
      </button>
      {sep}
      <button type="button" onClick={p.onExportMd} className={itemCls}><Download size={14} /> Exportar .md <span className="ml-auto font-mono text-[10px] opacity-50">Ctrl+S</span></button>
      <button type="button" onClick={p.onExportHtml} className={itemCls}><FileCode size={14} /> Exportar .html <span className="ml-auto text-[10px] font-medium opacity-50">imagens embutidas</span></button>
      <button type="button" onClick={p.onExportJson} className={itemCls}><Download size={14} /> Exportar .json</button>
      <button type="button" onClick={p.onImportText} className={itemCls}><Upload size={14} /> Importar nota… <span className="ml-auto font-mono text-[10px] opacity-50">.md/.txt/.json</span></button>
      <button type="button" onClick={p.onInsertImage} className={itemCls}><ImagePlus size={14} /> Inserir imagem…</button>
      <button type="button" onClick={p.onClear} className={`${itemCls} ${p.armClear ? 'bg-red-500/15 font-medium text-red-500' : ''}`}>
        <Eraser size={14} /> {p.armClear ? 'Confirmar limpeza? (vai p/ lixeira)' : 'Limpar nota atual'}
      </button>
      {sep}
      <button type="button" onClick={p.onOpenSettings} className={itemCls}>
        <Settings2 size={14} /> Configurações
        {p.trashCount > 0 && <span className="ml-auto rounded-full bg-zinc-500/20 px-1.5 text-[10px] font-medium">{p.trashCount} na lixeira</span>}
      </button>
    </div>
  )
}

export type SettingsProps = {
  shortcut: string
  recording: boolean
  onRecord: () => void
  shortcutError: string
  snap: boolean
  onSnap: (v: boolean) => void
  ghostTimeout: number
  onGhostTimeout: (v: number) => void
  zoom: number
  onZoom: (v: number) => void
  autoZoom: boolean
  onAutoZoom: (v: boolean) => void
  scratchpadError: string
  backups: BackupEntry[]
  backupMsg: string
  onBackupNow: () => void
  onRestoreBackup: (id: string) => void
  onDeleteBackup: (id: string) => void
  trash: TrashItem[]
  onRestore: (item: TrashItem) => void
  onClearTrash: () => void
  onClose: () => void
}

function fmtBackupSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`
}

export function SettingsModal(p: SettingsProps) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-3" onClick={p.onClose}>
      <div className="flex max-h-[88vh] w-[min(360px,96vw)] flex-col overflow-hidden rounded-2xl border border-black/10 bg-[#fdfdfc] text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-[#17181c] dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-black/10 px-3 dark:border-white/10">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold"><Settings2 size={14} /> Configurações</span>
          <button type="button" onClick={p.onClose} className="rounded-md p-1 opacity-70 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10" aria-label="Fechar"><X size={15} /></button>
        </div>
        <div className="scroll-thin overflow-y-auto p-3 text-[12.5px]">
          <section>
            <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider opacity-50">Atalho global (boss key)</h3>
            <p className="mb-2 leading-snug opacity-70">Traz o Note+ para frente ou esconde de qualquer programa. Se o modo fantasma estiver ativo, o atalho primeiro desliga o fantasma.</p>
            <div className="flex items-center gap-2">
              <kbd className="rounded-md border border-black/15 bg-black/5 px-2 py-1 font-mono text-[12px] font-semibold dark:border-white/20 dark:bg-white/10">{p.shortcut}</kbd>
              <button type="button" onClick={p.onRecord}
                className={`rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-white ${p.recording ? 'animate-pulse bg-red-500' : 'bg-blue-600 hover:bg-blue-500'}`}>
                {p.recording ? 'Pressione as teclas… (Esc cancela)' : 'Gravar novo atalho'}
              </button>
            </div>
            {p.shortcutError && <p className="mt-1.5 text-[11.5px] text-red-500">{p.shortcutError}</p>}
            <div className="mt-3 flex items-center gap-2">
              <ClipboardPaste size={14} className="shrink-0 opacity-60" />
              <span className="min-w-0 flex-1 leading-snug">Rascunho rápido: <kbd className="rounded border border-black/15 bg-black/5 px-1 py-0.5 font-mono text-[11px] font-semibold dark:border-white/20 dark:bg-white/10">Ctrl+Shift+V</kbd> cola a área de transferência como citação no fim da aba ativa (de qualquer app).</span>
            </div>
            {p.scratchpadError && <p className="mt-1.5 text-[11.5px] text-red-500">{p.scratchpadError}</p>}
          </section>

          <section className="mt-4">
            <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider opacity-50">Janela</h3>
            <div className="flex items-center justify-between gap-2 py-1">
              <span>Encaixe magnético nas bordas<span className="block text-[11px] opacity-60">Gruda nas bordas/cantos do monitor ao arrastar</span></span>
              <Toggle on={p.snap} onClick={() => p.onSnap(!p.snap)} label="Encaixe magnético" />
            </div>
            <div className="flex items-center justify-between gap-2 py-1">
              <span>Modo fantasma desliga sozinho</span>
              <select value={p.ghostTimeout} onChange={(e) => p.onGhostTimeout(Number(e.target.value))}
                className="rounded-md border border-black/15 bg-transparent px-1.5 py-1 text-[12px] dark:border-white/20 dark:[&>option]:bg-zinc-900" aria-label="Modo fantasma desliga em">
                <option value={0}>Manual (atalho)</option>
                <option value={60}>Em 1 minuto</option>
                <option value={300}>Em 5 minutos</option>
              </select>
            </div>
            <BackgroundOptions />
            <div className="flex items-center gap-2 py-1">
              <span className="shrink-0">Zoom</span>
              <input type="range" min={70} max={160} value={Math.round(p.zoom * 100)} onChange={(e) => p.onZoom(Number(e.target.value) / 100)}
                className="min-w-0 flex-1 accent-blue-600" aria-label="Zoom" />
              <span className="w-10 shrink-0 text-right font-mono text-[11.5px]">{Math.round(p.zoom * 100)}%</span>
              <button type="button" onClick={() => p.onZoom(1)} className="shrink-0 rounded-md bg-black/5 px-1.5 py-0.5 text-[11px] dark:bg-white/10">100%</button>
            </div>
            <p className="text-[11px] opacity-55">Ctrl + / Ctrl − ou Ctrl + roda do mouse também ajusta o zoom (e desliga o automático).</p>
            <div className="flex items-center justify-between gap-2 py-1">
              <span>Zoom automático pela largura<span className="block text-[11px] opacity-60">Janela estreita diminui, janela larga aumenta</span></span>
              <Toggle on={p.autoZoom} onClick={() => p.onAutoZoom(!p.autoZoom)} label="Zoom automático pela largura" />
            </div>
          </section>

          <section className="mt-4">
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider opacity-50">Backup automático ({p.backups.length})</h3>
              <button type="button" onClick={p.onBackupNow} className="flex items-center gap-1 text-[11px] font-medium text-blue-500 hover:underline"><RotateCcw size={11} /> Salvar agora</button>
            </div>
            <p className="mb-2 flex items-start gap-1.5 text-[11px] leading-snug opacity-60">
              <Database size={12} className="mt-px shrink-0" />
              <span>Um backup por nota na pasta de dados do app (AppData): salvar a mesma nota de novo substitui o arquivo dela. No máximo 20 backups, por 7 dias, até 25 MB — as imagens são guardadas só pelo endereço (caminho no PC ou link), e voltam pelo endereço ao restaurar; imagem colada sem endereço fica embutida para não se perder. Notas salvas em arquivo têm versões próprias (menu de botão direito da aba) e não entram aqui.</span>
            </p>
            {p.backupMsg && <p className="mb-1.5 text-[11.5px] font-medium text-emerald-600 dark:text-emerald-400">{p.backupMsg}</p>}
            {p.backups.length === 0 ? (
              <p className="opacity-60">Nenhum backup ainda — o primeiro é salvo automaticamente em instantes.</p>
            ) : (
              <ul className="space-y-1">
                {p.backups.slice(0, 8).map((b) => (
                  <li key={b.id} className="flex items-center gap-2 rounded-lg bg-black/[0.04] px-2 py-1.5 dark:bg-white/[0.06]">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{b.title || 'Sem título'}</span>
                      <span className="block text-[10.5px] opacity-55">{new Date(b.savedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {fmtBackupSize(b.size)} · imagens por caminho/link</span>
                    </span>
                    <button type="button" onClick={() => p.onRestoreBackup(b.id)} className="flex shrink-0 items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[11.5px] font-medium text-white hover:bg-blue-500">
                      <Undo2 size={11} /> Restaurar
                    </button>
                    <button type="button" onClick={() => p.onDeleteBackup(b.id)} aria-label="Excluir backup" className="shrink-0 rounded-md p-1 opacity-60 hover:bg-red-500/15 hover:text-red-500 hover:opacity-100"><X size={12} /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-4">
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider opacity-50">Lixeira temporária ({p.trash.length}/5)</h3>
              {p.trash.length > 0 && (
                <button type="button" onClick={p.onClearTrash} className="text-[11px] font-medium text-red-500 hover:underline">Esvaziar</button>
              )}
            </div>
            {p.trash.length === 0 ? (
              <p className="opacity-60">Notas limpas ou abas fechadas aparecem aqui para recuperação.</p>
            ) : (
              <ul className="space-y-1">
                {p.trash.map((it) => (
                  <li key={it.id} className="flex items-center gap-2 rounded-lg bg-black/[0.04] px-2 py-1.5 dark:bg-white/[0.06]">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{it.title || 'Sem título'}</span>
                      <span className="block text-[10.5px] opacity-55">{it.reason} · {new Date(it.deletedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                    </span>
                    <button type="button" onClick={() => p.onRestore(it)} className="flex shrink-0 items-center gap-1 rounded-md bg-blue-600 px-2 py-1 text-[11.5px] font-medium text-white hover:bg-blue-500">
                      <Undo2 size={11} /> Restaurar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-4 flex items-start gap-2 rounded-lg bg-black/[0.04] p-2 text-[11px] leading-snug opacity-70 dark:bg-white/[0.06]">
            <span className="flex shrink-0 gap-1 pt-0.5">
              <Lightbulb size={12} className="text-blue-500" /><TriangleAlert size={12} className="text-yellow-500" /><Bug size={12} className="text-red-500" />
            </span>
            <span>Dicas: digite <b>/</b> para blocos (progresso, imagem, duas colunas, avisos). <b>Ctrl+clique</b> num link abre no navegador. Em títulos, a setinha recolhe a seção abaixo. Na calculadora embutida, <b>2+3*4</b> mostra o fantasma e <b>Tab/Enter</b> aceita. Clique direito no número do contexto troca a cor dele.</span>
          </section>
        </div>
      </div>
    </div>
  )
}
