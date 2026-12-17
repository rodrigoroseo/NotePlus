# Note+ — regras permanentes do projeto

## Índice de funcionalidades (obrigatório)

Ao final de TODA adição ou mudança de funcionalidade, ANTES de concluir a
tarefa e pedir o próximo prompt, atualize o Índice do app:

- Arquivo: `src/components/IndexPanel.tsx` (`buildIndexSections`)
- Adicione/ajuste a entrada da funcionalidade na seção correta
  (Janela, Abas e contextos, Editor, Busca e rascunho rápido,
  Arquivos/backup e ajuda), com nome, descrição curta e atalho se houver.
- Nunca conclua uma tarefa com funcionalidade nova sem atualizar o índice.

## Build

- `npm run build` (tsc + vite)
- `npm run lint` (oxlint; warnings pré-existentes de refs/fast-refresh são esperados)
- `npm run tauri:build` (exige `%USERPROFILE%\.cargo\bin` no PATH)
