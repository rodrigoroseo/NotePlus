# Note+ — Scratchpad desktop minimalista

Aplicativo de anotações rápidas estilo Bloco de Notas, com blocos estruturais
(checklist, slider de progresso, tabelas, títulos, divisor, código, citação),
auto-save silencioso e modo "canto de tela" para Windows 10/11.

## Arquitetura

| Camada | Tecnologia |
|---|---|
| Desktop | **Tauri v2** (Rust só para janela/FS) — binário leve, WebView2 do sistema |
| Frontend | React 19 + TypeScript + Vite 8 |
| Estilo | Tailwind CSS v4 + Lucide React |
| Editor | TipTap 3 (`@tiptap/react`, StarterKit, TaskList/TaskItem, Table*) |
| Persistência | `localStorage` com debounce de 300ms (funciona web + Tauri, sem plugin extra) |
| Janela | `decorations: false`, `transparent: true`, min 280×300px, `data-tauri-drag-region` |

> Opacidade: o Tauri v2 não expõe `setOpacity` oficial na API JS; a janela é
> transparente (`transparent: true`) e o app aplica `opacity` via CSS no shell —
> o conteúdo atrás aparece corretamente em modo overlay.

## Pré-requisitos (Windows 10)

1. **Node.js LTS** (https://nodejs.org) — já validado aqui: v26 / npm 11.
2. **Rust** (https://rustup.rs):
   ```powershell
   winget install Rustlang.Rustup
   rustup default stable
   ```
3. **Microsoft Edge WebView2 Runtime** (já vem no Windows 10/11 atual).
4. **Visual Studio C++ Build Tools** (só para compilar o binário):
   ```powershell
   winget install Microsoft.VisualStudio.2022.BuildTools
   # marque "Desktop development with C++"
   ```

## Comandos

```powershell
# --- reproduzir o scaffold do zero (o projeto já está gerado) ---
npm create vite@latest noteplus-app -- --template react-ts
cd noteplus-app
npm install
npm install @tauri-apps/api @tiptap/react @tiptap/starter-kit `
  @tiptap/extension-task-list @tiptap/extension-task-item `
  @tiptap/extension-table @tiptap/extension-table-row `
  @tiptap/extension-table-header @tiptap/extension-table-cell `
  @tiptap/extension-placeholder lucide-react
npm install -D tailwindcss @tailwindcss/vite @tauri-apps/cli@^2
npx tauri init --ci --app-name noteplus --window-title "Note+" `
  --frontend-dist "../dist" --dev-url "http://localhost:1420" `
  --before-dev-command "npm run dev" --before-build-command "npm run build" -f

# --- uso diário ---
npm run dev          # só o frontend web (http://127.0.0.1:1420)
npm run tauri:dev    # app desktop completo (requer Rust instalado)
npm run tauri:build  # instalador .exe/.msi em src-tauri/target/release/bundle/
npm run build        # valida TS + gera dist/
```

## Uso

- **Zero atrito:** abre focado no editor; salva sozinho (rodapé mostra "Salvo HH:MM").
- **Digite `/`** para o menu de blocos (↑↓ + Enter): Texto, Título, Subtítulo,
  Checklist, Progresso, Tabela, Divisor, Código, Citação.
- **Markdown:** `# `, `## `, `- [ ] `, `> `, `---`, ` ``` ` funcionam direto.
- **Progresso:** slider inline 0–100% com rótulo editável e botão ✕ no hover.
- **Tabela:** com o cursor dentro dela, mini-barra flutuante (+linha, +coluna,
  remover linha/coluna, excluir). Quebra suave — nunca scroll horizontal.
- **Alfinete:** `setAlwaysOnTop(true/false)` via `@tauri-apps/api/window`.
- **Exportar:** botão ↓ ou `Ctrl+S` (.md) / menu (.json). Nova nota pede 2 cliques.
- **280px:** titlebar de 32px espreme o título; o resto dos ícones permanece.
- **Maximizar:** botão ⛶ no topo (vira Minimizar quando maximizado, voltando ao
  tamanho anterior) ou duplo clique na área vazia do topo. `F11` = modo foco
  (oculta Contextos e Abas).
- **Colunas (divisória vertical):** duas colunas independentes com divisória
  arrastável; texto selecionado + `/` → "Duas colunas" joga o texto na esquerda.
  `Ctrl+Enter` dentro das colunas sai para um parágrafo em largura total abaixo.
- **Automáticos:** última linha sempre vazia (permite clicar/setas no fim e não
  conta nas linhas); listas adjacentes do mesmo tipo se fundem sozinhas.
- **Resize:** alças vivem numa moldura transparente de 7px fora do shell
  (+~3px dentro) — a scrollbar direita nunca fica sob a zona de resize.
  A barra de Contextos também arrasta a janela pela tela.

## Estrutura

```
src/App.tsx                  titlebar, slash menu, toolbar de tabela, autosave
src/extensions/ProgressSlider.tsx   node TipTap customizado (ReactNodeView)
src/lib/serialize.ts         doc JSON -> Markdown + download .md/.json
src/lib/tauriWindow.ts       wrappers seguros (no-op fora do Tauri)
src-tauri/tauri.conf.json    janela 280px, sem decoração, transparente
src-tauri/capabilities/default.json  allow-start-dragging/close/minimize/set-always-on-top
```

## Status

Aplicativo desktop compilado e validado: `src-tauri\target\release\app.exe`
(8,4 MB) + instaladores NSIS/MSI em `src-tauri\target\release\bundle\`.
Abertura de um clique: **`Note+.lnk`** (pasta ou Área de Trabalho),
`Abrir-Note+.bat` (com logs) ou `Abrir-Note+.vbs` (silencioso) — o
inicializador detecta o `.exe` compilado e abre o app desktop direto;
sem binário, usa `tauri:dev`; sem Rust, cai para o modo web.
Recompilar: `npm run tauri:build` (requer Rust + MSVC Build Tools instalados).
