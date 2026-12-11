# Debugger — pendências e próximos passos

Atualizado em 10/12/2026.

Este documento concentra o que falta no debugger e o que precisa ser preservado
quando mexermos no editor inline. O estado da UI está em
`docs/debugger-ui.md`; limites e histórico ficam em
`docs/debugger-limites-e-melhorias.md`.

## Estado atual

- Engine `ohmy_dbg` v8, compatível com MySQL 5.1+ (validado em 5.1.37 real,
  5.5.62, 8.0.46 e MariaDB 11.8).
- Debugger em **janela separada**, maximizada. A janela principal continua
  livre para consultar dados, editar outros scripts e trocar de banco.
- Layout em **abas** ou **colunas**; no layout em colunas a timeline é uma
  coluna direita, redimensionável e recolhível para um botão no canto inferior
  direito.
- Breakpoints com condição, hit count, logpoint, ativar/desativar, temporário e
  pausa antes de `SIGNAL`/`RESIGNAL`.
- Cópia temporária a partir do editor, restauração com verificação de hash,
  restauração manual e encerramento gracioso.
- Alternância editor ↔ debugger pela `StatusBar` e pelo botão `Monitor`.
- Breakpoints do gutter vão no payload da janela; alterações na janela de debug
  voltam para a janela principal via IPC/localStorage.
- O botão de bug e os breakpoints usam o banco da aba ativa
  (`procedureDaAba.banco ?? abaAtiva.banco ?? bancoAtivo`), então a remoção de
  `AbaConsulta.seguranca` não mudou o alvo da rotina.
- Uma sessão por vez (decidido): enquanto a janela está preparada ou em
  `running`/`paused`, a conexão e o banco do debug ficam travados. O `Monitor`
  reativa a conexão e a aba da rotina; outras conexões continuam livres para
  consultar dados. O botão de debug e o `Trace procedure` da árvore ficam
  bloqueados enquanto houver sessão/janela ativa; sessões finalizadas liberam.
- `npm test`: 31 testes, 30 passando, 1 integração pulada por padrão. O CI roda
  unitários e a integração do engine em MySQL 8 e MariaDB.

## Pendências

### P0 — estabilidade e segurança

- **Guard de produção**: não há confirmação/allowlist de host antes de
  instrumentar uma rotina. Como o debugger pode executar DML, isso precisa de
  uma proteção explícita antes de uso em servidores reais.
- **Testes E2E automatizados da UI**: abrir/fechar janela, pausar, layouts,
  timeline, alternância editor/debugger, breakpoints e restauração ainda são
  manuais (scripts E2E locais não fazem parte da suíte).
- **Matriz MySQL 5.1/5.7 em CI**: 5.1 foi validado manualmente; o CI cobre
  MySQL 8 e MariaDB. Não há imagem oficial simples de 5.1 para CI.
- **Análise de dados não confirmados**: o runner faz `ROLLBACK` por padrão.
  Consultas na janela principal veem o estado confirmado; alterações da
  rotina/trigger ainda na transação não aparecem. Falta expor opção de
  **não fazer rollback** ou consulta `READ UNCOMMITTED`, com aviso claro.
- **Exportar/copiar trace**: a timeline tem filtro e contador, mas não copia
  nem exporta os eventos. Também falta duração por evento.
- **Conflito de restauração**: a verificação de hash evita sobrescrever
  alterações feitas no editor, mas a UI ainda mostra o conflito como erro
  genérico; falta um fluxo guiado de “manter minha versão”/“restaurar original”.
- **Uma sessão por vez**: decidido manter uma janela/sessão. Com a janela
  preparada ou a sessão `running`/`paused`, a conexão e o banco do debug ficam
  travados; outras conexões podem ser usadas para consulta. O `Monitor` volta
  para a conexão/aba da rotina.

### P1 — funcionalidades de debugger maduro

- **Functions, triggers e events**: hoje o instrumentador aceita procedures.
  Functions exigem `trace_fn`/retorno; triggers precisam de `NEW`/`OLD` e
  disparo controlado; events exigem outro modelo de execução.
- **Break on exception de runtime**: o break on `SIGNAL`/`RESIGNAL` existe, mas
  erros como duplicate key/deadlock não pausam no ponto exato.
- **Cursores, handlers e SQL dinâmico**: continuam recusados pelo instrumentador.
- **Step into sob demanda** em `CALL` caixa-preta: hoje só entra em callees já
  instrumentados.
- **Pause em statement longo**: a pausa só ocorre no próximo checkpoint; para
  um `UPDATE`/`SELECT` longo não há interrupção suave.
- **Editar variáveis / Immediate Window** com histórico e watches de expressão
  persistentes.
- **Breakpoint de dados** (parar quando uma variável mudar).
- **SQLSTATE/stack trace** nos erros e leitura incremental de result sets.
- **Tema/idioma ao vivo** na janela já aberta; hoje ela carrega tema/idioma no
  arranque.
- **Persistir posição/tamanho da janela** de debug; hoje a altura restaurada
  acompanha a principal, mas não há memória de posição/tamanho.

### P2 — avançado

- Múltiplas sessões/dashboard, debug remoto via SSH, “Just My Code”.
- Time travel/replay e step back aproximado.
- Coverage/profiling: hit counts, tempo por instrução, linhas não executadas.
- Edit and continue (recompilar/reiniciar de um checkpoint; sem estado nativo).
- Debug Console completo, inspeção de JSON/BLOB.
- Source map do código instrumentado para o original e valores inline no gutter.
- Result sets em grids com exportação/comparação.

## Próximos passos recomendados

1. **Melhorias no editor inline** (prioridade atual), respeitando os guardrails
   abaixo.
2. Depois do editor: **testes E2E da UI** do debugger e **guard de produção**.
3. Opção de análise de dados não confirmados (`no rollback`/`READ UNCOMMITTED`).
4. Exportação/cópia da timeline e duração dos eventos.
5. Functions/triggers/events e break on exception de runtime.
6. Múltiplas sessões/dashboard e source map no editor, se fizer sentido.

## Guardrails para o editor inline

O debugger compartilha com o editor apenas o gutter de breakpoints e a extração
do `CREATE PROCEDURE`; o restante vive na janela separada. Ao mexer no editor:

- **Não quebrar o gutter**:
  - `EditorSQL` recebe `linhasBreakpoint`, `aoAlternarBreakpoint` e
    `mostrarBreakpoints`;
  - `PainelConexao` calcula as linhas com `inicioLinha` e
    `rotinaAba`;
  - persistência em `oh-my-sql:debug-breakpoints`, por
    `perfil:banco:rotina`;
  - `BreakpointDebug` precisa manter `modulo`, `linha`, `condicao`,
    `ignorarAte`, `log`, `ativo`, `temporario`.
- **Não quebrar a cópia temporária**: o botão de bug usa
  `extrairProcedureDeSql`, `renomearProcedure` e `gerarNomeTemporario`; o
  payload da janela usa `perfilId`, `banco`, `rotina`, `ddlOriginal`,
  `fonteExibicao`, `temporaria`, `rotuloOriginal` e `chaveBreakpoints`.
- **Mapa de linhas**: o debug aberto pela árvore só destaca/associa a aba
  quando a aba da mesma rotina está ativa; se o editor inline mudar a forma
  como `DROP/CREATE`/comentários entram no documento, revisar o mapa
  `CREATE PROCEDURE` → linha do debug.
- **Editor principal X debugger**: o debugger é uma janela separada; não
  reintroduzir overlay modal/read-only no editor sem uma decisão explícita.
- **Seleção/execução**: mudanças inline não podem alterar o contrato de
  `EditorSQLHandle` (`selecionar`, `inserir`, `focar`) usado por
  `PainelConexao`.
- **Fechamento**: a janela de debug pede confirmação/restaura ao fechar com
  sessão ativa; o `before-quit` encerra todas as sessões. Preservar esses
  caminhos.

## Checklist antes de fechar a rodada do editor inline

- `npm test`, `npm run typecheck`, `npm run build`.
- Debug pela árvore e pelo botão de bug; pausa, F9, step, breakpoint
  condicional/temporário/logpoint.
- Breakpoints definidos antes e durante a sessão; fechar/reabrir a janela;
  conferir o gutter do editor principal.
- Layout em abas e em colunas; timeline recolhida/expandida/redimensionada.
- Consulta de dados na janela principal com o debug pausado.
- Restauração normal e conflito de hash (editar/salvar a rotina no editor
  durante o debug).
