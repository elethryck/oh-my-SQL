# Debugger — janela separada e layouts

**Status:** o debugger abre em uma **janela própria**, maximizada. A janela
principal continua livre para editar SQL, consultar dados em outras conexões,
usar dump/backup e demais recursos; a única integração é o gutter de
breakpoints. A conexão/banco de origem do debug fica travado durante a sessão.
Em janelas largas há um layout em **colunas**; em janelas menores, o layout em
**abas**. A escolha alterna por um botão no cabeçalho e persiste em
`oh-my-sql:debug-layout`.

## Por que uma janela separada

- Ganha espaço e foco: o código e os painéis ocupam a janela inteira.
- Não é preciso bloquear edição, execução, abertura de bancos nem dump/cópia na
  janela principal.
- O editor principal não precisa ser coberto nem virar superfície de debug.
- O debugger pode ficar aberto em outro monitor enquanto o app segue em uso.

## Layouts

### Abas (padrão em janelas estreitas)

- Código no centro/esquerda.
- Abas à direita: **Locais / Breaks / Watch / Pilha / Trace**.
- **Saída** troca o código por result sets/warnings; os result sets aparecem
  assim que chegam, inclusive com a sessão pausada.
- Linha do tempo com filtro, contador e limpeza.

### Colunas (padrão em janelas >= 1400 px)

- Esquerda: **Parâmetros** e **Breakpoints**.
- Centro: **Código** (com Código/Saída).
- Direita: **Locals/Watcher**, **Watches**, **Immediate window** e **Pilha**.
- Coluna direita fixa (depois de Locals/Watches/Pilha): **Cobertura** empilhada
  acima da **timeline**, redimensionável. Cada seção se retrai sozinha para uma
  faixa clicável e a outra assume a coluna; ambas expandidas dividem a altura
  meio a meio. Com as duas recolhidas, a coluna fica retraída estilo Vivaldi —
  só ícones clicáveis no canto, sem botão flutuante separado. A largura é
  arrastável (a alça fica invisível em repouso e visível no hover) e persistida
  em `oh-my-sql:debug-timeline-width`; o estado recolhido fica em
  `oh-my-sql:debug-timeline-collapsed`. Não há toggle interno de
  mostrar/ocultar eventos: retrair a seção cumpre esse papel.
- A barra de controles (restart, stop, play/resume, pause, passos, run to
  cursor, mute e **Monitor**) é um card centralizado no rodapé do painel de
  código — não fica no rodapé da janela. O rodapé da janela só aparece quando
  há avisos/erros da sessão. Os espaçamentos do layout em colunas seguem uma
  medida única de 8 px.

Os atalhos seguem o preset de Configurações → Debugger: **Clássico**
(F7/F8/Shift+F8/F9/F10) ou **estilo VS** (F11/F10/Shift+F11/F5/Ctrl+F10).

O botão de layout fica no cabeçalho, ao lado de fechar. A escolha é salva no
`localStorage` compartilhado e vale para as próximas aberturas.

## Alternância e análise de dados

- Enquanto a janela de debug existe, a janela principal mostra uma **faixa**
  abaixo da barra superior com a rotina, o estado (`Aguardando`, `Pausada`,
  `Executando`, `Concluída`, `Erro`), a linha pausada e o botão **Voltar ao
  depurador**. Pausada, a faixa fica âmbar.
- A `StatusBar` da janela principal também mostra um chip clicável com a
  rotina e o estado.
  - Clicar no chip ou no botão da faixa foca a janela de debug.
- Na barra de controles do rodapé do painel de código, o botão **Monitor**
  alterna para o editor e cai direto na rotina: reativa a conexão, foca/ativa a
  aba da rotina (se ela ainda não existe — debug aberto pela árvore — abre a
  aba de edição automaticamente) e rola o editor até a linha pausada, que já
  vem destacada.
- Com a sessão pausada, o editor principal continua disponível para consultas
  (`SELECT`), inspeção de dados, triggers, tabelas etc. em outra conexão/aba.
- Com status `running`/`paused`, o botão de depurar da janela principal fica
  desabilitado; só uma janela/sessão fica ativa por vez.
- O engine verifica o hash da DDL instrumentada antes de restaurar; se a rotina
  tiver sido alterada na janela principal, a restauração não sobrescreve
  silenciosamente e reporta o conflito.

## Contexto travado (sessão única)

- Enquanto a janela de debug está preparada ou a sessão está `running`/`paused`,
  a conexão e o banco de origem ficam travados.
- Na conexão travada, trocar o banco, fechar ou reconectar mostra
  `debug.lockDatabase`/`debug.lockConnection` e não altera o alvo.
- A árvore mostra **Banco travado durante o debug** e os outros bancos ficam
  desabilitados; a `BarraConexoes` marca a conexão com o ícone de bug.
- Outras conexões continuam livres para consulta; ao terminar, cancelar ou
  falhar a sessão, o travamento é liberado automaticamente.

## Guard e opções de execução

- Antes de abrir uma sessão, hosts remotos (banco, SSH ou jump) **ou conexão
  marcada como produção** (mesmo em loopback) pedem confirmação, com a lista
  de endpoints quando remotos e o texto de produção quando marcada. O aviso
  aparece uma vez por servidor/perfil em cada execução.
- O painel de parâmetros oferece **Não fazer ROLLBACK no final**, com aviso.
  Sem ele, o runner faz `ROLLBACK`; com ele, o DML da rotina é confirmado ao
  encerrar.
- **Ler dados não confirmados (READ UNCOMMITTED)** ajusta a conexão principal
  e as conexões de aba para ver o que a rotina ainda não confirmou; o isolamento
  é reposto ao encerrar/parar.
- Procedure com cursor: `DECLARE CURSOR`, `OPEN`, `FETCH`, `CLOSE`,
  `DECLARE CONDITION` e handlers são aceitos. O corpo do handler não recebe
  breakpoints/checkpoints.
- Functions e triggers exibem um aviso de **modo trace** no disparo real: os
  eventos, hits e logpoints são registrados, mas a sessão não pausa (condição
  de breakpoint e Evaluate ficam desabilitados). Triggers pedem o **SQL de
  teste** que dispara o trigger.
- **Function como procedure**: em uma function, marque **Debug as procedure
  (step by step)** no painel de parâmetros. O corpo é convertido em uma
  procedure temporária (retorno em `OUT`) e passa a pausar/F7/F8; a function
  original não é alterada e o retorno aparece em Parameters.
- **Trigger como procedure**: a mesma opção converte o corpo do trigger em uma
  procedure temporária. Cada `NEW.col`/`OLD.col` usado no corpo vira um
  parâmetro `IN` com o tipo real da coluna (o nome interno aparece como
  `NEW.col`/`OLD.col` em Parâmetros). O campo **Preencher a partir do DML** aceita INSERT/UPDATE/DELETE: INSERT
  preenche `NEW.*` com literais/defaults; UPDATE usa o WHERE para ler a linha
  atual (`OLD.*`) e avalia o SET para `NEW.*`; DELETE preenche `OLD.*` com a
  linha atual. O SQL não é executado. O trigger original não é alterado nem
  disparado; o disparo real continua em modo trace.
- Events usam o corpo como procedure temporária; a fonte exibida continua sendo
  o `CREATE EVENT` e o event original não é alterado.
- **Break on exceptions** (opt-in, desligado por padrão; exige suporte a
  `SIGNAL`): quando ligado, em MySQL 5.6+ cada statement ganha um `EXIT
  HANDLER FOR SQLEXCEPTION`; o debugger pausa no erro, mostra a mensagem e
  reemite a exceção com `RESIGNAL`.
- O E2E da UI fica em `tests/e2e/debug-ui.mjs` (`npm run test:debug-ui`) e roda
  no CI com MariaDB + xvfb. Sem `OHMY_DEBUG_TEST_PORT` definido, o script é
  pulado e sai com código 0 (verde falso em máquina sem servidor descartável).

## Dados e watches

- **Breakpoint de dados**: no painel **Locals**, o ícone de atividade ao lado
  do valor observa a variável; a sessão pausa quando o valor serializado muda.
  O valor atual é semeado ao ligar, então a primeira mudança já dispara.
- **Watches de expressão**: o painel **Watches** aceita nome de variável ou
  expressão; a lista fica em `localStorage` por rotina e as expressões são
  reavaliadas a cada pausa. Variáveis simples continuam lendo o snapshot do
  frame; expressões usam o frame atual. No painel **Locals**, o ícone de olho
  ao lado de cada variável adiciona/remove o watch fixo sem digitar o nome; o
  campo digitável continua disponível para expressões ou nomes digitados.

## Binlog e replicação

- O debug suprime o binlog **somente na sessão** (`SET SESSION sql_log_bin = 0`)
  das conexões usadas pelo debug/engine. As conexões normais do cliente
  continuam gravando o binlog; nada é desligado no servidor inteiro.
- Com isso, o schema `ohmy_dbg`, a cópia temporária da rotina e o restore da
  rotina original não são replicados. O badge **Session binlog off** indica
  que a supressão funcionou.
- A operação exige `SUPER` (MySQL 5.7/MariaDB) ou `SYSTEM_VARIABLES_ADMIN`
  (MySQL 8). Sem privilégio, o debug continua e a janela mostra
  **Binlog on — metadata may replicate** com o erro no tooltip.
- O DML da rotina roda na conexão de debug. Com o **ROLLBACK padrão**, ele não
  persiste. Com **Não fazer ROLLBACK no final**, as alterações mantidas ficam
  fora do binlog; a janela avisa que elas não serão replicadas nem recuperáveis
  via binlog.
- Nunca é usado `SET GLOBAL sql_log_bin`: o binlog do cliente para as conexões
  normais e a recuperação point-in-time continuam intactos.

## Time travel de inspeção

- Clicar em um evento da timeline abre o **snapshot daquele instante**: o código
  vai para a linha/módulo do evento, o painel **Locals** mostra as variáveis
  gravadas no evento e o cabeçalho ganha o selo **Historical**.
- As setas **↑/↓** no cabeçalho da timeline navegam pelos eventos visíveis; o
  **X** (ou **Back to current**) volta ao estado atual.
- Enquanto o histórico está ativo, edição de variável, breakpoint de dados e
  avaliação de expressões ficam desabilitados; os **Watches** continuam
  mostrando os valores atuais, com um aviso. A linha histórica aparece no
  código como `Historical line: N`.
- É **playback**, não rewind: a execução real continua pausada no ponto atual.
  Continuar, dar passo, pausar ou reiniciar volta ao modo live.
- O snapshot vem de `events.variables_json`, já gravado pelo checkpoint; não há
  reexecução nem alteração de estado.

## Editar código e reiniciar (Edit code & restart)

- Com a sessão pausada, o botão **Edit code** no cabeçalho do código troca o
  painel de código (somente leitura) por um editor **no mesmo lugar** — não há
  mais janela/modal separada de edição. Enquanto edita, o cabeçalho mostra
  **Cancelar** e **Reiniciar com edições**.
- Confirmar reinicia a sessão **do início** com o texto editado (o MySQL não
  troca o código de uma rotina em execução, então não é continuação no ponto):
  os valores atuais dos parâmetros são reaproveitados e as variáveis locais
  voltam aos valores do `DECLARE`.
- A definição original do servidor continua sendo a restaurada ao encerrar
  (`ddlEditado` no pedido de início), mesmo com o código editado em sessão.
- Triggers ficam fora do Edit code na 1ª versão. A assinatura deve ser
  mantida; a nova execução pode divergir de efeitos não determinísticos.

## Replay de evento (step-back por reexecução)

- Com um evento selecionado no modo histórico, o botão de replay na timeline
  encerra a sessão e reexecuta a rotina do início, restaurando parâmetros e
  variáveis locais do snapshot daquele evento (locais injetados logo após os
  `DECLARE`s) e pausando na N-ésima ocorrência da instrução (`run_cursor` com
  `cursor_occurrence`/`cursor_seen` no engine v17; v18 endureceu o engine contra
tabelas removidas).
- Não é rewind do ponteiro da sessão anterior: é uma nova execução a partir do
  início. Efeitos não determinísticos (`NOW()`, `RAND()`, escritas de outras
  conexões) podem divergir do replay — o diálogo avisa antes.

## Just My Code / caixa-preta

- O painel **Breakpoints** tem o campo **Black box**, com um padrão por linha:
  `banco.rotina` (exato), `banco.*` (todo o schema) ou `rotina` (qualquer
  schema). A comparação ignora maiúsculas/minúsculas.
- Quando o **F7** cai num `CALL` que casa com um padrão, a chamada é executada
  inteira (step over), sem instrumentar o callee nem abrir o frame; o próximo
  checkpoint do chamador pausa normalmente.
- A lista fica em `localStorage` (`oh-my-sql:debug-blackbox`) e vai no início da
  sessão; alterações durante a pausa são aplicadas no próximo F7.
- A caixa-preta só vale para `CALL` de procedures; funções dentro de expressões
  continuam sem instrumentação, como antes.

## Valores inline

- Na linha pausada, o painel mostra chips `variável = valor` para as variáveis
  que aparecem naquela linha; no mock de trigger, usa o rótulo `NEW.col`/
  `OLD.col`.
- O botão **Inline** no cabeçalho do código alterna a exibição; a preferência
  fica em `localStorage` (`oh-my-sql:debug-inline-values`).
- O instrumentador preserva as linhas, então o painel exibe a fonte original.
  O mapa é por linha; não há source map separado para o fluxo atual.

## Inspeção de valores

- O ícone de lupa ao lado do valor em **Locals**/**Watches**, o resultado do
  **Immediate window**, os chips inline e cada célula da aba **Saída** abrem o
  inspetor de valor.
- O inspetor mostra o valor completo (sem o truncamento de 160 caracteres da
  lista) em três abas: **Texto**, **JSON** (quando o valor é um objeto/array
  JSON válido, já formatado) e **Hex** (dump dos bytes UTF-8).
- Valores binários (bytes de controle ou caractere de substituição do HEX
  inválido) abrem direto no **Hex**, com aviso. O dump é limitado aos primeiros
  32 KB para não travar a janela; o botão **Copiar** copia a aba ativa.
- O inspetor não altera a variável; a edição continua no lápis do **Locals**.
- A expansão em árvore de objetos JSON aninhados ainda não existe: o JSON é
  exibido formatado, não navegável.

## Cobertura

- A aba **Cobertura** agrega os eventos do trace por instrução instrumentada:
  linha, hits, tempo aproximado (precisão de segundos dos eventos) e status
  **Executado**/**Não executado**. No layout em colunas, ela é uma seção da
  coluna direita, empilhada acima da timeline (ver Layouts).
- A barra superior mostra `X/Y` instruções executadas e quantas não foram
  executadas; a lista é agrupada por módulo e atualiza durante a sessão.
- Os hits são cumulativos mesmo com o limite de 600 eventos da timeline; o tempo
  é uma aproximação, não um profiler de CPU.

## Trace e restauração

- A timeline copia/exporta os eventos em JSON e mostra o intervalo desde o
  evento anterior. `em` vem do MySQL com precisão de segundos.
- Na aba **Saída**, cada result set tem **Copy** (TSV para o clipboard),
  **Export CSV** e **Export JSON**; a exportação usa o diálogo de salvar do app.
- **Comparação de result sets**: marque dois resultados e clique em **Compare
  results**. A janela alinha as colunas por nome, permite escolher a chave
  (coluna ou ordem das linhas), destaca alteradas/adicionadas/removidas e pode
  ocultar as linhas iguais. Colunas exclusivas de um lado e chaves duplicadas
  aparecem como aviso.
- **F7 sob demanda**: se o `CALL` atual ainda é caixa-preta, o main instrumenta
  o callee em uma conexão auxiliar; a janela troca a fonte e os pontos para o
  módulo novo e a pilha mostra o frame do callee.
- **Editar variável**: no painel Locals, clique no valor de um local (frame
  atual e sessão pausada) para abrir o editor; o valor ou expressão é aplicado
  quando a execução continua. Functions/triggers em modo trace não editam.
- **Pilha**: o cabeçalho do painel copia o stack trace em texto ou exporta JSON
  com rotina, status, linha atual, frames e erro (`errno`/`SQLSTATE`).
- **Editor principal**: enquanto a sessão está pausada, a linha atual da rotina
  aparece destacada no editor, se a aba da mesma rotina/banco/conexão estiver
  ativa. O destaque some ao continuar ou encerrar. Na janela de debug, a linha
  pausada tem uma seta amarela (`#FFCC00`) no gutter.
- **Logpoint**: a mensagem aceita `{variavel}` e é gravada na timeline com o
  valor do snapshot (por exemplo `v={v}`); não pausa a execução.
- **Immediate window / console**: cada expressão avaliada entra num log com a
  expressão, o resultado e o erro, em ordem de execução; clicar na expressão
  reutiliza no campo, clicar no resultado abre o inspetor e **Clear** limpa o
  log. O campo aceita **várias expressões por envio** (uma por linha ou
  separadas por `;`), avaliadas em ordem; a primeira com erro interrompe o lote.
  `Shift+Enter` quebra a linha e `↑`/`↓` continua percorrendo o histórico
  persistido no `localStorage`. Statements SQL completos (`SELECT ... FROM`)
  não são executados no console; para consultas, use o editor.
- **Erros estruturados**: eventos de exceção trazem `errno`/`SQLSTATE` na
  timeline e no rodapé, junto da mensagem e da pilha de chamadas.
- **SQL dinâmico**: `PREPARE`/`EXECUTE`/`DEALLOCATE` aparecem como pontos
  normais; a janela avisa que a SQL gerada roda como caixa-preta (sem
  breakpoints/snapshots dentro dela).
- Se a rotina mudar durante o debug, a janela abre um diálogo de conflito com
  **Manter minha versão**, **Restaurar original** e **Cancelar**.

## Janela e aparência

- Posição/tamanho da janela ficam em `debug-janela.json`, com clamp para um
  monitor visível; a janela abre maximizada até o primeiro ajuste.
- Tema e idioma mudam ao vivo na janela já aberta (`storage` compartilhado).

## Início da sessão

A sessão nasce com a ação `step_in` no `control` do engine: o primeiro
checkpoint instrumentado pausa mesmo sem breakpoint marcado (entrada da
rotina, comportamento de debugger clássico). **Continue** (`F9`) segue até o
próximo breakpoint; funções e triggers disparados em modo trace
(`checkpoint_fn`) não pausam.

## Breakpoints e o editor principal

- O gutter de breakpoints continua no editor principal.
- Ao abrir o debugger, os pontos da rotina vão no payload da janela.
- Breakpoints criados/alterados na janela de debug são enviados por IPC para a
  janela principal e gravados na mesma chave `oh-my-sql:debug-breakpoints` do
  `localStorage`; a janela principal atualiza o gutter.
- Não há bloqueio de edição, salvamento, formatação, execução nem gerenciamento
  de banco na janela principal.

## Ciclo de vida

- Abrir pela árvore ou pelo botão de bug cria/reaproveita a janela de debug.
- Uma sessão ativa por vez: enquanto houver janela preparada ou sessão ativa, o
  botão de debug e **Trace routine** ficam bloqueados e qualquer segunda
  abertura mostra um aviso.
- Fechar a janela com sessão pausada pede confirmação no main e restaura a
  rotina antes de destruir a janela.
- Fechar a janela principal não encerra o debug; a janela de debug continua
  independente (o app só encerra quando todas fecham).
- No quit do app, `encerrarTodasSessoesDebug` restaura as rotinas.

## Pendências

A lista completa, priorizada, está em `docs/debugger-pendencias.md`. Resumo:
P0 concluído (guard remoto, E2E da UI, MySQL 5.7/5.5 no CI, no-rollback/READ
UNCOMMITTED, trace, conflito e sessão única). P1 concluído: functions e
triggers podem ser depurados passo a passo via conversão para procedure
(triggers com `NEW`/`OLD` como parâmetros); atalhos, lock, `sql_mode`/charset e
result sets incrementais também. O disparo real de triggers continua em trace,
por limite do MySQL.
