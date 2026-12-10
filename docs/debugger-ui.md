# Debugger — tela cheia e integração futura no editor

**Status:** o debug agora abre em **tela cheia**, cobrindo todo o app. A dock
inferior foi descartada: como o debug ainda precisa do seu próprio visualizador
de código, manter o editor principal visível ao mesmo tempo só duplicava o
código e reduzia a área útil. A infraestrutura de `linhaDebug`/`somenteLeitura`
continua no código como base para uma futura integração no editor, mas fica
coberta no modo atual.

## Por que tela cheia

- O debug tem um visualizador próprio, com gutter, tokens do tema, linha atual
  e breakpoints; ele precisa de espaço.
- O editor principal não é a superfície de debug hoje. Mostrá-lo atrás da dock
  não acrescentava controle: a edição ficava bloqueada e o mesmo código
  aparecia duas vezes.
- Em tela cheia, o código, as abas, a saída e a barra de ferramentas ganham a
  altura toda do app, sem competir com a grade ou com o editor.
- O contexto da árvore/abas não é perdido: ao fechar o debug, o app volta
  exatamente como estava.

## Layout atual

- Overlay `fixed inset-0 z-[60]`, com fundo do tema; cobre inclusive a
  `StatusBar`.
- Cabeçalho: bug, rotina, resumo, status, dica de atalhos e fechar.
- Corpo:
  - esquerda: código com gutter, breakpoints, linha atual e marcador `SIGNAL`;
  - direita: abas **Locais / Breaks / Watch / Pilha / Trace**.
- Aba **Saída** dentro do painel de código: troca o código por result sets e
  warnings.
- Linha do tempo com filtro, contador e limpeza.
- Rodapé: barra de ícones (restart, stop, resume, pause, passos, run to cursor,
  mute) e **Fechar**.
- `Esc` fecha; com sessão ativa, pede confirmação e restaura a rotina.

## Ciclo de vida

- Abrir pela árvore ou pelo botão de bug cobre o app; fechar volta ao estado
  anterior.
- Trocar de aba/consulta por baixo não é possível enquanto a tela cobre o app;
  a sessão continua viva até o fechamento.
- Criar banco, backup, importar e copiar banco ficam desabilitados enquanto a
  tela de debug está aberta.
- O workspace não persiste a sessão de debug; a limpeza de órfãs e a
  restauração continuam no engine.

## Base para a futura integração no editor

O código já tem:

- `linhaDebug` no `EditorSQL`, com decoração de linha e scroll;
- `somenteLeitura` na aba de edição, bloqueando digitação, `F8`/`F9`,
  `Ctrl+Enter`, `Ctrl+S`, `F12` e os botões de execução/salvamento;
- mapa de linha pelo `CREATE PROCEDURE` da aba e invalidação quando o SQL muda;
- associação da aba de edição ao debug aberto pela árvore quando a rotina já
  está aberta.

Isso não aparece no modo tela cheia. Se o debug for levado para o editor
principal, os pontos pendentes são:

1. Abrir automaticamente a aba da rotina quando o debug vier da árvore.
2. Levar frames de `CALL` para o editor.
3. Definir a estratégia de edição durante a pausa (read-only permanente ou
   edição com remapeamento).
4. Proteger fechamento de aba/conexão e dump/cópia/importação.
5. Testes E2E do fluxo no editor.
