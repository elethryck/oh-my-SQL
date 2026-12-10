# Debugger — dock inferior e editor (plano de UI)

**Status:** Fase 1 implementada (dock não-modal, abas, resize, recolher e
espaço reservado no layout). A Fase 2 começou pelo debug iniciado na aba de
edição ou pela árvore com a aba da mesma rotina aberta: linha atual destacada,
aba somente leitura durante a sessão (volta ao concluir) e atalhos de execução/
salvamento/formatação bloqueados.
Faltam frames de `CALL` no editor, abertura automática de aba para debug pela
árvore e o restante do checklist (fechar aba/conexão e workspace; dump/cópia já
ficam bloqueados enquanto a dock está aberta).

Este documento registra o próximo passo de UI do debugger. O engine, os
breakpoints, a cópia temporária, o break on `SIGNAL` e os testes de integração
já estão fechados; o objetivo aqui é sair do painel modal sem regredir o editor
nem os fluxos vizinhos.

## Princípios

1. O engine não muda: `debug.ts`, `debug-sql.ts` e o instrumentador continuam
   sendo a fonte da verdade.
2. A primeira fase **não** coloca o debug dentro do editor principal. O código
   continua em um visualizador próprio, agora em uma dock não-modal.
3. Nenhuma sessão de debug é persistida no workspace. Ao restaurar o app, a
   dock abre fechada e a limpeza de órfãs cuida de eventuais sobras.
4. Toda proteção de editor (atalhos, save, formatação) fica para a fase 2.

## Fase 1 — dock inferior não-modal

### Estado

Hoje o `DialogoDebug` é dono de sessão, polling, watcher, eval, resultados,
breakpoints e frame selecionado. Para a dock sobreviver à troca de abas, esse
estado sai do componente e vira um objeto de sessão no `App` (ou em um hook
`useSessaoDebug`).

Sugestão de forma:

```ts
interface SessaoDebugAberta {
  id: string                    // sessaoId do engine
  perfilId: string              // conexão
  banco: string
  rotina: string
  temporaria: boolean
  estado: EstadoDebug | null
  pontoCursor: { modulo: string; linha: number } | null
  frameSelecionado: string | null
  breakpoints: Map<string, BreakpointDebug>
  pontos: PontoInstrumentacao[]
  fontes: Record<string, string>
  abaDock: 'locais' | 'watches' | 'pilha' | 'breakpoints' | 'resultados'
  altura: number
}
```

O hook concentra `iniciar`, `enviar`, `avaliar`, `reiniciar`, `encerrar` e o
polling de 150 ms. O `App` só guarda a sessão e decide quando a dock aparece.

### Layout

- Dock fixa no rodapé, acima da barra de status, com `z-50`.
- Sem backdrop e sem fechar ao clicar fora.
- Altura inicial ~46vh, arrastável entre 220 px e 72vh; persiste em
  `localStorage` (`oh-my-sql:debug-dock-altura`).
- Cabeçalho: bug, rotina, banco, status, linha atual, botão de fechar.
- Corpo em duas colunas:
  - esquerda: visualizador de código (o atual, com gutter, breakpoints e
    destaque da linha);
  - direita: abas **Locals / Watch / Call Stack / Breakpoints / Results**.
- Rodapé: a barra de ícones atual (restart, stop, resume, pause, passos, run to
  cursor, mute) e o break on `SIGNAL`.
- Em telas estreitas (< 900 px), as abas viram uma faixa superior e o código
  ocupa a largura toda.

### Ciclo de vida

- Abrir pela árvore ou pelo botão de bug preenche a sessão; se já houver uma
  dock para a mesma rotina, ela é reativada.
- Trocar de aba de conexão/consulta **não** encerra a sessão; a dock continua
  visível e mostra a rotina depurada.
- Fechar a dock com sessão pausada pede confirmação; confirmar envia `stop`,
  aguarda a restauração e fecha.
- Fechar a aba de conexão da sessão encerra o debug antes de descartar a sessão.
- `before-quit` continua usando `encerrarTodasSessoesDebug`.
- Workspace: `AbaConsulta` não ganha estado de debug; o salvamento ignora a
  dock.

### Resultados, grade e árvore

- A dock não substitui a grade; ela ocupa a área inferior e pode ser recolhida.
- Result sets/warnings continuam nas abas da dock, não na grade.
- A árvore e o autocomplete devem filtrar rotinas `__ohmy_dbg_...` (cópias
  temporárias) enquanto a sessão existir.
- Dump, cópia de banco e importação: bloquear enquanto houver debug ativo **ou**
  filtrar a cópia temporária e usar a DDL original.
- Revisões de árvore disparadas por DDL não devem reabrir nem remover a dock.

### Tabs da dock

- **Locals**: variáveis do frame selecionado, com mudanças destacadas.
- **Watch**: watches fixados + evaluate.
- **Call Stack**: frames; clicar troca o código e os locais.
- **Breakpoints**: lista com condição, hit, log, enabled, temporary; editar
  reusa o formulário atual.
- **Results**: result sets, warnings, `OUT`/`INOUT` e erro/restauração.

### Testes da fase 1

- Unitários: hook de sessão (comandos, polling, troca de frame) sem Electron.
- Integração: abrir dock, pausar, trocar de aba, fechar com confirmação e
  verificar restauração.
- Manual: sessão longa, várias abas, resize, tema claro/escuro, breakpoints
  temporários e break on `SIGNAL`.

## Fase 2 — editor principal em modo debug

Somente a aba da rotina depurada entra em modo read-only.

### O que muda no editor

- Linha atual, gutter de breakpoints, run-to-cursor e destaque do frame.
- Código exibido é o original; a cópia temporária não é aberta como aba.
- Source map para o `DROP`/`CREATE` de edição e para a cópia temporária.
- Editar o SQL depois de definir breakpoints invalida/avisa sobre o deslocamento
  de linhas.
- Clicar na pilha abre o frame correspondente na mesma aba (ou em aba nova,
  se o frame ainda não estiver aberto).

### Proteções obrigatórias

| Área | Regra durante a sessão |
| --- | --- |
| Digitação/undo/colar | bloqueados na aba em debug |
| `F9`, `F8`, `Ctrl+Enter`, `Ctrl+Shift+F9` | viram comandos de debug |
| `F12` | bloqueado (formatação desloca linhas) |
| `Ctrl+S`, salvar como, favorito | bloqueados ou redirecionados para a DDL original |
| Abrir/salvar arquivo e inserir SQL | bloqueados na aba em debug |
| Fechar aba/conexão | confirmação + stop + restauração |
| Workspace | não persiste a aba em modo debug |
| Árvore/autocomplete | filtram `__ohmy_dbg_` e rotinas instrumentadas |
| Dump/cópia/importação | bloqueados ou com snapshot da DDL original |
| Temas/zoom | continuam funcionando |

### Ordem de implementação

1. Dock inferior com o visualizador atual (fase 1).
2. Estado da sessão no `App`/hook e proteções de ciclo de vida.
3. Aba do editor em read-only, linha atual e breakpoints.
4. Atalhos de debug no editor e bloqueio dos atalhos de execução/edição.
5. Frames de `CALL` no editor e source map da cópia temporária.
6. Testes E2E do editor normal e do modo debug.

## Perguntas em aberto

- A dock deve começar com qual aba? Locals (padrão) ou Breakpoints?
- Ao fechar a dock com sessão pausada, manter a sessão viva em segundo plano
  ou sempre encerrar?
- O editor em modo debug deve abrir uma aba própria da rotina ou reutilizar a
  aba de edição existente?
