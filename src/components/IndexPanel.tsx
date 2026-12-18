import { BookOpen, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'

export type IndexEntry = { name: string; desc: string; shortcut?: string }
export type IndexSection = { title: string; entries: IndexEntry[] }

/**
 * ÍNDICE GERAL DO NOTE+
 * Regra permanente: ao final de toda adição/mudança de funcionalidade,
 * atualizar esta lista ANTES de concluir a tarefa (ver AGENTS.md).
 */
export function buildIndexSections(bossShortcut: string): IndexSection[] {
  return [
    {
      title: 'Janela',
      entries: [
        { name: 'Arrastar a janela', desc: 'Segure e arraste pelo topo, pela moldura, pelo título ou pelos botões maximizar/índice; o espaçador ao lado do título também arrasta' },
        { name: 'Maximizar / restaurar', desc: 'Botão no topo (segurar arrasta a janela) ou duplo-clique no topo', shortcut: 'Duplo-clique' },
        { name: 'Minimizar / fechar', desc: 'Botões no topo direito; o × encerra o app, ou só o oculta se o segundo plano estiver ligado' },
        { name: 'Redimensionar', desc: 'Arrastar as bordas e cantos da janela' },
        { name: 'Fixar por cima (Always on Top)', desc: 'Botão de alfinete no topo' },
        { name: 'Encaixe magnético (snap)', desc: 'Gruda nas bordas e cantos do monitor ao arrastar — liga/desliga nas Configurações' },
        { name: 'Posição lembrada', desc: 'Ao abrir, a janela volta à posição e ao tamanho de quando fechou (inclusive maximizada); se o monitor dela não existir mais, volta para a tela principal' },
        { name: 'Boss key (atalho global)', desc: 'Esconde/mostra a janela de qualquer programa; primeiro desliga o fantasma se ele estiver ativo', shortcut: bossShortcut },
        { name: 'Modo fantasma', desc: 'Cliques atravessam a janela, que mantém a opacidade escolhida e só fica transparente com o mouse por cima — Menu ou atalho global; pode desligar sozinho após 1 min/5 min/bloco', shortcut: 'Menu ☰' },
        { name: 'Modo foco', desc: 'Oculta barra de abas, contextos e rodapé; fica só o conteúdo', shortcut: 'F11' },
        { name: 'Opacidade / tema', desc: 'Menu ☰: opacidade da janela e tema claro/escuro' },
        { name: 'Zoom manual e automático', desc: 'Automático pela largura da janela ou fixo; mexer no zoom desliga o automático', shortcut: 'Ctrl + · Ctrl − · Ctrl+0 · Ctrl+roda' },
        { name: 'Índice', desc: 'Este painel — todas as funcionalidades e atalhos; atualizado a cada nova funcionalidade', shortcut: 'Ícone no topo' },
      ],
    },
    {
      title: 'Abas e contextos',
      entries: [
        { name: 'Abrir arquivo salvo pelo Note+', desc: 'Cada nota tem um ID único gravado no arquivo. Ao abrir (arrastar ou "abrir com"), se a nota já está aberta o app só foca a aba; senão abre a aba já vinculada ao arquivo. Arquivos .md sem ID abrem como cópia' },
        { name: 'Estado lembrado', desc: 'Pastas recolhidas, tela dividida, grupo expandido e rolagem de cada aba voltam ao reabrir' },
        { name: 'Nova aba', desc: 'Botão + na barra de abas' },
        { name: 'Fechar aba', desc: '× ao passar o mouse sobre a aba; vai para a lixeira (recuperável) — aba vazia não vai para a lixeira' },
        { name: 'Fixar aba', desc: 'Menu de botão direito: aba fixada fica sempre primeiro, compacta, sem ×; fechar só desafixa' },
        { name: 'Duplicar aba', desc: 'Menu de botão direito: cópia logo após a original, já aberta' },
        { name: 'Modelo (template)', desc: 'Menu de botão direito marca como modelo; o botão de modelo (ao lado do +) cria abas novas a partir deles' },
        { name: 'Reordenar / agrupar (stack)', desc: 'Arrastar aba: bordas reordenam, centro cria grupo, soltar na barra vazia desfaz; arrastar para o conteúdo divide a tela' },
        { name: 'Grupos (stacks)', desc: 'Agrupar pelo arraste ou pelo menu da aba; clicar expande/recolhe; menu desfaz tudo' },
        { name: 'Dividir tela (split)', desc: 'Arrastar aba para o conteúdo ou menu da aba (esquerda/direita); arrastar a divisória ajusta a proporção; rolar sincroniza os dois lados' },
        { name: 'Contextos 1–4+', desc: 'Trilho lateral: cada contexto tem suas abas; + cria contexto novo ocupando primeiro a vaga livre (ex.: o 5 volta a ser 5); botão direito troca a cor e (só do 5º em diante) remove o contexto — abas com conteúdo vão para o contexto 1, abas vazias são apagadas; contextos 1 a 4 são fixos; contexto seu vazio é apagado sozinho ao fechar/abrir o app' },
        { name: 'Cor do contexto (camaleão)', desc: 'Botão direito no número do contexto escolhe a cor: o número fica sempre colorido; a caixa colorida ao redor só aparece no contexto ativo (e o anel ao soltar uma aba)' },
        { name: 'Prévia ao passar o mouse', desc: 'Segurar sobre stack/contexto mostra os títulos das abas e o começo do texto' },
        { name: 'Micro-barra de progresso', desc: 'Linha de 2px sob a aba com o % concluído (checklists marcadas ou barras de progresso)' },
      ],
    },
    {
      title: 'Editor',
      entries: [
        { name: 'Arquivos .md enxutos', desc: 'Cada bloco é gravado uma vez: texto comum em Markdown; blocos especiais (imagem, timer, árvore...) em dados que só o Note+ exibe' },
        { name: 'Compressão de imagens', desc: 'Imagens grandes (PNG, JPG, BMP) viram WebP de até 1920 px quando isso reduz o tamanho' },
        { name: 'Segundo plano', desc: 'Ajustes: o × oculta na bandeja (ícones ocultos) e o app pode iniciar oculto com o Windows. Clique no ícone abre; botão direito: abrir, ocultar, fechar' },
        { name: 'Sorteios', desc: '!dado, !moeda ou !escolher A, B, C + Enter; clique na pílula para sortear de novo' },
        { name: 'Conta-gotas', desc: '!cor + Enter, ou o ícone 💧 ao lado de um código #HEX: clique em qualquer pixel da tela para inserir a cor' },
        { name: 'Texto ao redor da imagem', desc: 'Com a imagem à esquerda ou direita, listas, citações e demais blocos se ajustam ao lado; a divisória sempre separa' },
        { name: 'Resgate da janela', desc: 'Se a janela abrir fora da tela, ela é centralizada automaticamente' },
        { name: 'Gaveta na borda', desc: 'Liga/desliga nas Configurações. Arraste até metade da janela sair da tela: fica só uma aba de 6 px; encoste o mouse para abrir; recolhe ao afastar o mouse ou clicar fora. Arraste para o meio para soltar' },
        { name: 'Fios entre ideias', desc: 'Segure Alt e passe o mouse numa palavra para ligar as menções visíveis', shortcut: 'Alt' },
        { name: 'Vários dados', desc: '!3d20 + Enter rola 3 dados de 20 faces e mostra cada um e o total' },
        { name: 'Data e hora', desc: '!agora + Tab ou Enter insere [dd/mm hh:mm]' },
        { name: 'Dados fictícios', desc: '!cpf, !nome, !email ou !json + Tab ou Enter, para testes' },
        { name: 'Baixar imagem', desc: 'Ícone ⤓ na barra da imagem' },
        { name: 'Indentar', desc: 'Recua o texto ou as linhas selecionadas; em listas, muda o nível', shortcut: 'Tab · Shift+Tab' },
        { name: 'Áudio e vídeo', desc: 'Arraste o arquivo para a nota: player com progresso, volume, ±10 s, velocidade e repetição, que lembra onde parou. A nota guarda só o caminho' },
        { name: 'Snippets', desc: ';;try, ;;fetch, ;;lorem + espaço ou Tab. ;;add nome=texto cria, ;;del nome apaga, ;;list lista', shortcut: ';;' },
        { name: 'Monitor de arquivo', desc: 'Digite /watch C:\\caminho\\app.log e Enter: últimas 12 linhas, atualizadas a cada segundo' },
        { name: 'Corretor ortográfico', desc: 'Sem sublinhado; sugestões no botão direito sobre a palavra' },
        { name: 'Menu de blocos', desc: 'Texto, títulos, checklist, progresso, imagem, duas colunas, avisos, tabela, código, citação, divisor, calculadora', shortcut: '/ ' },
        { name: 'Checklist', desc: 'Itens marcáveis; barras de progresso logo acima se vinculam automaticamente' },
        { name: 'Barra de progresso', desc: 'Slider 0–100% com rótulo editável; vinculado às checklists abaixo quando houver' },
        { name: 'Imagem', desc: 'Upload, colar ou ARRASTAR a imagem para dentro da nota (do PC ou do navegador): enquanto arrasta, uma barra azul marca na nota exatamente onde ela será solta; layouts em linha, flutuante (esq./dir.) e cheia; arrastar o canto redimensiona; copiar/remover na barra' },
        { name: 'Duas colunas', desc: 'Divisória vertical arrastável dentro da nota' },
        { name: 'Avisos (callouts)', desc: 'Ideia (azul), aviso (amarelo) e problema (vermelho), com título editável e pontinhos para trocar o tipo' },
        { name: 'Títulos recolhíveis', desc: 'Setinha no título recolhe/expande a seção abaixo' },
        { name: 'Links', desc: 'Ctrl+clique abre no navegador' },
        { name: 'Colar fiel', desc: 'Colar texto preserva parágrafos e quebras (inclusive HTML de editores que usam divs)' },
        { name: 'Calculadora embutida', desc: 'Digite a expressão e veja o resultado fantasma; aceita trocando a expressão pelo número', shortcut: 'Tab ou Enter' },
        { name: 'Conversor de unidades', desc: 'Digite 24px -> rem, 500mb = gb ou 100usd = brl (câmbio fixo 5,40): o valor convertido aparece em cinza; aceita trocando a expressão', shortcut: 'Tab ou Enter' },
        { name: 'Contagem regressiva (prazo)', desc: 'Bloco via /: rótulo + data com etiqueta automática ("em 5 dias", "amanhã", "hoje"); data passada fica em vermelho ("passou há…"); atualiza sozinha a cada dia' },
        { name: 'Timer / Cronômetro', desc: 'Bloco via /: ▶ inicia/pausa; no modo Timer conta para baixo do tempo definido (minutos editáveis) e apita ao terminar; no Cronômetro conta para cima até pausar; dá para alternar o modo no bloco' },
        { name: 'Soma da seleção', desc: 'Selecione qualquer trecho com números: pílula flutuante mostra Soma (e Média, se houver mais de um valor) logo ABAIXO da seleção — sem cobrir a bolha de negrito/itálico, que fica acima; some ao tirar a seleção' },
        { name: 'Aviso de cópia', desc: 'Pílula temporária "Copiado"/"Recortado" aparece ao copiar qualquer coisa dentro da nota — Ctrl+C, Ctrl+X, menu de contexto ou Ctrl+clique em código inline' },
        { name: 'Tecla [[Ctrl+K]]', desc: 'Texto entre colchetes duplos ganha visual de tecla física, só na tela — o texto salvo continua igual' },
        { name: 'Texto secreto ||…||', desc: 'Entre barras duplas o texto fica borrado (senha/chave temporária); passar o mouse ou pressionar revela — só visual, o texto salvo é o original' },
        { name: 'Símbolos automáticos', desc: 'Ao digitar espaço: -> vira →, <- vira ←, != vira ≠, >= vira ≥, <= vira ≤, (c) vira ©, (ok) vira ✔' },
        { name: 'Copiar código inline', desc: 'Ctrl+clique num trecho entre crases copia só aquele comando', shortcut: 'Ctrl+clique' },
        { name: 'Timestamp Unix', desc: 'Passe o mouse sobre um número de 10/13 dígitos (ex.: unix: 1734300000): balão mostra a data legível correspondente' },
        { name: 'Prévia de cor', desc: 'Digite um hexadecimal (#RGB, #RGBA, #RRGGBB, #RRGGBBAA) ou rgb()/rgba() e um quadradinho da cor aparece ao lado, persistente enquanto o código existir' },
        { name: 'Badges de código decodificado', desc: 'Binário (2+ blocos de 8 bits), código Morse (2+ grupos), Base64 (b64:... ou token com =) e códigos de caractere (0x41, \\u2764, &#65;) ganham etiqueta → "texto" ao lado, só visual; clicar substitui pelo texto e ⧉ copia' },
        { name: 'Inspetor de bases numéricas', desc: 'Mouse parado 300ms sobre 0xFF, 0b1010 ou número em código mostra DEC | HEX | BIN; clicar num valor copia aquele formato' },
        { name: 'Conversores rápidos por gatilho', desc: 'bin: texto, morse: texto, hex: texto, b64: texto ou rot13: texto + Tab converte na hora (só com o prefixo; Tab normal continua igual); !uuid + Espaço insere um UUID', shortcut: 'Tab / Espaço' },
        { name: 'Pílulas de caminho local', desc: 'Caminhos como C:\\projetos\\nota ou src/components/Editor.tsx viram pílula discreta com ícone; clicar copia o caminho inteiro, Ctrl+clique abre no Explorer/programa padrão. Caminhos absolutos que não existem ganham contorno tracejado; caminhos longos mostram início…fim sem perder nada na cópia', shortcut: 'Clique / Ctrl+clique' },
        { name: 'Árvore de pastas', desc: 'Bloco interativo (menu / → Árvore de pastas): escreva como lista com Tab/Shift+Tab para indentar; vira árvore com conectores ├── └── e ícones por tipo de arquivo (áudio, vídeo, zip, exe, html, planilha, PDF, banco de dados, fontes e mais). Nome terminado em / é pasta (seta recolhe/expande; botão no topo recolhe/expande tudo); comentários após # ou // ficam numa coluna à direita, discreta. Botões copiam como ASCII ou Markdown (```text) para o README; colar uma árvore ASCII converte sozinho. Árvores geradas ao soltar uma pasta mostram tamanho de cada arquivo (e total + nº de arquivos nas pastas) à direita, e Ctrl+clique numa linha abre o caminho real no Explorer', shortcut: '/arvore ou /tree' },
        { name: 'Busca dentro da árvore', desc: 'Lupa no topo do bloco: busca por nome ou por extensão; as extensões presentes aparecem como selos com ícone e contagem (ex.: .tsx ×12) — clicar filtra. Acertos ficam destacados, a tela rola até o primeiro e Enter alterna entre eles', shortcut: 'Lupa no bloco · Enter' },
        { name: 'Arrastar arquivo ou pasta', desc: 'Solte sobre a nota: imagem entra como foto; .md/.txt abre como nova aba editável; arquivo comum vira o caminho completo (pílula clicável); pasta abre a escolha rápida [Inserir caminho] / [Gerar árvore] (lê o disco ignorando node_modules/.git/target)', shortcut: 'Arrastar e soltar' },
        { name: 'Abrir .md/.txt pelo Windows', desc: 'Duplo clique num .md/.txt/.log abre no Note+ (instalador registra a associação; app já aberto recebe numa nova aba, sem abrir segunda janela). Soltar um .md/.txt sobre a nota faz o mesmo', shortcut: 'Duplo clique no arquivo' },
        { name: 'Importar nota', desc: 'Menu ☰ → Importar nota…: escolhe .md/.txt/.log (vira aba de texto editável) ou .json exportado pelo Note+ (restaura título e documento originais)', shortcut: 'Menu ☰' },
        { name: 'Selecionar formata formatação', desc: 'Negrito/itálico/link e afins na bolha de seleção' },
        { name: 'Limpar nota atual', desc: 'Menu ☰ (confirma em dois cliques; vai para a lixeira)' },
      ],
    },
    {
      title: 'Busca e rascunho rápido',
      entries: [
        { name: 'Localizar', desc: 'Busca com destaque, contador e navegação: a tela já salta para a ocorrência enquanto você digita, e as setas/Enter movem a tela entre ocorrências', shortcut: 'Ctrl+F · Enter · Shift+Enter · Esc' },
        { name: 'Localizar e substituir', desc: 'Um por vez (a tela avança para a próxima ocorrência a cada substituição) ou tudo; $1/$& em regex; preserva a caixa (CASA→NOVO)', shortcut: 'Ctrl+H · Ctrl+Enter (tudo)' },
        { name: 'Opções de busca', desc: 'Sensível a maiúsculas, palavra inteira, ignorar acentos, expressão regular, todas as abas', shortcut: 'Alt+C · Alt+W · Alt+R' },
        { name: 'Rascunho rápido', desc: 'Copia de qualquer app vira citação no fim da aba ativa e traz a janela para frente', shortcut: 'Ctrl+Shift+V (global)' },
      ],
    },
    {
      title: 'Arquivos, backup e ajuda',
      entries: [
        { name: 'Exportar Markdown', desc: 'Menu ☰: gera uma cópia .md com imagens embutidas; não vincula a aba' },
        { name: 'Exportar HTML', desc: 'Página autossuficiente com imagens embutidas (web incluídas quando possível) — Menu ☰; também é só uma cópia' },
        { name: 'Exportar JSON', desc: 'Documento completo (imagens embutidas) para fins técnicos — Menu ☰; também é só uma cópia' },
        { name: 'Salvar (Ctrl+S)', desc: 'Botão à esquerda do índice. Nota sem arquivo: abre a janela Salvar como do Windows e vincula a aba. Nota em arquivo: atualiza o arquivo (botão âmbar = há alterações não salvas). Cada salvamento cria uma versão', shortcut: 'Ctrl+S' },
        { name: 'Aviso ao fechar', desc: 'Com notas em arquivo alteradas e não salvas, pergunta: Salvar, Fechar sem salvar ou Cancelar (não pergunta se o segundo plano estiver ligado)' },
        { name: 'Salvar em arquivo (nota vinculada)', desc: 'Botão Salvar ou menu da aba → .md/.html/.json com o ID da nota; imagens sempre embutidas; a nota sai do backup genérico. Só grava ao salvar' },
        { name: 'Versões da nota', desc: 'Botão direito na aba → “Versões desta nota…”: histórico próprio da nota em arquivo (até 20), separado do backup genérico; restaurar volta o conteúdo e atualiza o arquivo; aba vazia não gera versão' },
        { name: 'Backup automático (por nota)', desc: 'Um arquivo por nota (pelo código único da aba) na pasta de dados do app: salvar de novo substitui o antigo; máx. 20 backups, 7 dias, 25 MB. Imagens ficam só pelo endereço (caminho no PC ou link) e voltam pelo endereço ao restaurar — imagem colada sem endereço fica embutida para não se perder. Aba vazia não gera backup' },
        { name: 'Lixeira temporária', desc: 'Notas limpas/abas fechadas por 5 itens — restaura em Configurações' },
        { name: 'Configurações', desc: 'Atalho global, snap, fantasma automático, segundo plano, iniciar com o Windows, zoom automático/manual, backups e lixeira', shortcut: 'Menu ☰ → Configurações' },
        { name: 'Rodapé', desc: 'Contagem de palavras/linhas, tamanho, “salvo em”, zoom e dicas rápidas' },
      ],
    },
  ]
}

export function IndexPanel({ bossShortcut, onClose }: { bossShortcut: string; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const sections = useMemo(() => buildIndexSections(bossShortcut), [bossShortcut])
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const q = norm(query.trim())
  const filtered = q
    ? sections
        .map((sec) => ({
          title: sec.title,
          entries: sec.entries.filter((e) => norm(`${e.name} ${e.desc} ${e.shortcut ?? ''}`).includes(q)),
        }))
        .filter((sec) => sec.entries.length > 0)
    : sections

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-3" onClick={onClose}>
      <div
        className="flex max-h-[88vh] w-[min(440px,96vw)] flex-col overflow-hidden rounded-2xl border border-black/10 bg-[#fdfdfc] text-zinc-900 shadow-2xl dark:border-white/15 dark:bg-[#17181c] dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
        role="dialog" aria-label="Índice de funcionalidades e atalhos"
      >
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-black/10 px-3 dark:border-white/10">
          <BookOpen size={14} className="shrink-0 text-blue-500" />
          <span className="text-[13px] font-semibold">Índice</span>
          <span className="hidden text-[10.5px] opacity-50 min-[420px]:inline">funcionalidades e atalhos</span>
          <button type="button" onClick={onClose} className="ml-auto rounded-md p-1 opacity-70 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10" aria-label="Fechar índice"><X size={15} /></button>
        </div>
        <div className="border-b border-black/10 px-3 py-2 dark:border-white/10">
          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 opacity-40" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar funcionalidade ou atalho…"
              aria-label="Buscar no índice"
              className="w-full rounded-md bg-black/5 py-1.5 pl-7 pr-2 text-[12.5px] outline-none ring-blue-500/60 focus:ring-2 dark:bg-white/10"
            />
          </div>
        </div>
        <div className="scroll-thin overflow-y-auto p-3 text-[12.5px]">
          {filtered.length === 0 && <p className="opacity-60">Nada encontrado para “{query}”.</p>}
          {filtered.map((sec) => (
            <section key={sec.title} className="mb-4 last:mb-1">
              <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider opacity-50">{sec.title}</h3>
              <ul className="space-y-1">
                {sec.entries.map((e) => (
                  <li key={e.name} className="flex items-start gap-2 rounded-lg bg-black/[0.04] px-2 py-1.5 dark:bg-white/[0.06]">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium leading-snug">{e.name}</span>
                      <span className="block text-[11.5px] leading-snug opacity-65">{e.desc}</span>
                    </span>
                    {e.shortcut && (
                      <kbd className="shrink-0 rounded-md border border-black/15 bg-black/5 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold dark:border-white/20 dark:bg-white/10">
                        {e.shortcut}
                      </kbd>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="pt-1 text-[10.5px] leading-snug opacity-50">
            Este índice é atualizado ao fim de cada nova funcionalidade. Atalho global atual do Note+: <b>{bossShortcut}</b>.
          </p>
        </div>
      </div>
    </div>
  )
}
