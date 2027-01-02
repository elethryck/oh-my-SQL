# AGENTS.md — oh-my-SQL

## Visão geral

Cliente SQL desktop para **MySQL e MariaDB**, com versões para **Windows** e
**Linux**. Interface em inglês (padrão) ou português. Tema padrão oh-my-SQL
(claro, paleta One Light), com importação de temas do VS Code/VSCodium.

## Stack

- Electron 45 + React 19 + TypeScript + Vite (via `electron-vite`) + Tailwind 4
- `mysql2` no processo principal; CodeMirror 6 no editor; TanStack Virtual na grade
- Empacotamento: `electron-builder` (NSIS/portable no Windows, AppImage, `.deb`
  e `.rpm` no Linux)

## Estrutura

```
src/main/        processo principal (Node)
  index.ts       janela, menu, ciclo de vida
  ipc.ts         handlers IPC
  perfis.ts      conexões salvas, pastas/cores + cifra de senha (safeStorage)
  db/            sessoes.ts, metadados.ts, consulta.ts, edicao.ts,
                 designer.ts, debug.ts, debug-sql.ts, ssh.ts,
                 auth-old-password.ts
  exportar/      grade.ts, insercoes.ts
  temas/         repositorio.ts, conversor.ts, cores.ts, jsonc.ts
src/preload/     ponte contextBridge → window.ohMySql
src/shared/      tipos compartilhados (tipos.ts, temas.ts)
src/renderer/    React + Tailwind
  src/componentes/
    BarraConexoes.tsx   abas de conexão (primeiro nível)
    PainelConexao.tsx   sub-abas de consulta, editor e grade
    TelaConexoes.tsx    lista de conexões com filtro e pastas (Ctrl+K)
    BarraLateral.tsx    árvore de objetos da conexão ativa
    TelaInicial.tsx     estado vazio com o botão de nova conexão
  src/temas.ts, src/editor-tema.ts
```

## Convenções

- **Idioma da interface**: todo texto visível passa por `t('chave')` de
  `useI18n()`; nada de string solta em componente. As chaves e as duas versões
  (inglês padrão e português) ficam em `src/shared/i18n.ts` — ao criar uma chave,
  preencha `en` e `pt-BR` (o tipo `ChaveI18n` obriga).
- **Idioma do código**: nomes de domínio seguem em PT-BR (`perfis`, `sessoes`,
  `consulta`, `executando`); prefixos de infraestrutura seguem o ecossistema
  (`ipcMain`, `useState`).
- **IPC**: todo handler devolve `Resposta<T>` (`{ ok: true, dados }` ou
  `{ ok: false, erro }`) via o helper `responder()`. No renderer, sempre
  desembrulhar com `desembrulhar()` de `lib/api.ts`.
- **Senhas** nunca cruzam a ponte: o renderer recebe apenas `temSenha`.
- **Cores**: nunca hardcode cor em componente. Use os tokens do Tailwind
  (`bg-fundo`, `bg-painel`, `text-suave`, `border-borda`, `bg-marca`, `text-erro`…)
  definidos em `src/renderer/src/index.css` e alimentados por `src/shared/temas.ts`.
  Botão preenchido usa `text-[var(--texto-marca)]` para funcionar em tema claro.
- **Temas**: paletas da interface e da sintaxe vivem em `src/shared/temas.ts`.
  Aplicação em `src/renderer/src/temas.ts`; sintaxe do editor em
  `src/renderer/src/editor-tema.ts`. Tema novo nativo = entrada nessa lista.
  O **editor interno** (`DialogoEditorTema`) abre como **painel lateral direito**
  (sem backdrop escuro; `Configurações` fecha ao abrir), duplica um tema
  nativo/importado, expõe os 13 tokens da interface e os 13 da sintaxe, aplica
  prévia ao vivo via `temaPrevia` no `App` (sem gravar o id provisório) e salva
  em `temas.json` como `personalizado:<slug>` (`personalizado: true`, `base` =
  id do tema usado). Editar um tema personalizado (lápis no `SeletorTema`)
  preserva o `id` e sobrescreve; **Salvar como novo** gera outro id. O
  `SeletorTema` separa **Custom** de **Imported**; o backup leva os temas
  personalizados.
- **Editor**: extensões reconfiguradas por `Compartment` (tema, linguagem,
  frases), para não recriar o documento nem perder cursor/histórico. Ao digitar
  um delimitador, `inputHandler`/`updateListener` usam `maiusculaPalavraSql`
  (`formatador-sql.ts`) para colocar a palavra-chave anterior em maiúsculas;
  `syntaxTree` evita strings, comentários e identificadores entre crases. O
  closeBrackets do `basicSetup` intercepta `(`; um segundo updateListener
  maiusculiza a função depois do `()` automático. O autocomplete usa fontes
  próprias em `autocompletion({ override })`: `fonteEsquema` (`EditorSQL`) +
  `completarSql` (`shared/completar-sql.ts`) + `keywordCompletionSource(MySQL,
  true)`; `fonteEsquema` descarta nós de string/comentário/identificador citado
  pelo `syntaxTree` e delega ao analisador puro, que sugere **campos sem
  qualificador** das tabelas do FROM/JOIN (ou de todo o schema quando o FROM
  ainda não existe), resolve `alias.`/`tabela.`/`banco.tabela.` sem caixa
  exata (inclusive aliases de `db.tabela` e subconsultas, ignorando `FROM` de
  funções como `EXTRACT` e consultas sem tabela conhecida caem no fallback),
  sugere tabelas após `FROM`/`JOIN`/`UPDATE`/`INSERT INTO` (a
  `schemaCompletionSource` do `lang-sql` só completava depois do ponto e era
  case-sensitive) e escapa nomes com espaço entre crases.
  `tests/completar-sql.test.ts` cobre os casos; `completar-sql.ts` importa
  `./sql.ts` (por isso `allowImportingTsExtensions` no `tsconfig.node.json`).
  Com as rotinas, `fonteRotinas` (`EditorSQL`): após `CALL` sugere só
  procedures do banco da
  aba, antes de `(` só functions e no restante com prioridade menor; as
  rotinas vêm de `schema.complementos` buscados pelo `PainelConexao` (cache
  de 60 s do processo principal, propagadas como prop `rotinas`). Aceitar a
  sugestão insere a assinatura (`sp_ola(p_nome)`, via `completar-rotina.ts`)
  com o primeiro parâmetro selecionado para digitar por cima — os nomes vêm
  de `schema:parametrosRotinas` (`metadados.listarParametrosRotinas`, JOIN
  ROUTINES×PARAMETERS pela `ROUTINE_SCHEMA`); com `(` já digitado ou sem
  parâmetros conhecidos, insere só o nome. O painel
  de busca do CodeMirror é traduzido via `EditorState.phrases` (`frasesEditor`,
  chaves `editor.search.*`); `Ctrl+H` abre a busca focando o campo de
  substituição. O visual do painel (`.cm-panel.cm-search`) é estilizado em
  `editor-tema.ts`: cartão flutuante no rodapé com `width: max-content`, flex e
  wrap, campos/botões de 24 px, checkboxes alinhados e o `<br>` original
  oculto. **Ctrl/Cmd+clique** numa chamada `rotina(` usa `palavraChamada`
  (`EditorSQL`) e chama `aoEditarRotina`: o `App` consulta
  `schema:rotina` → `metadados.localizarRotina` (linha de `ROUTINES` +
  `SHOW GRANTS` para `ALL PRIVILEGES` ou `ALTER ROUTINE` + `CREATE ROUTINE`) e,
  com permissão, abre a aba de edição via `abrirEdicao`. Sem permissão mostra
  `editor.noRoutinePermission`; papéis que ocultam privilégios do `SHOW GRANTS`
  podem gerar falso negativo.
- **Diálogos de mensagem no tema**: `ProvedorMensagem` (montado no `App` e na
  janela de debug) mostra confirmações locais (`confirmar()` de
  `ProvedorMensagem.tsx`, substitui `window.confirm`) e pedidos do processo
  principal via IPC `mensagem:pedir`/`mensagem:responder`
  (`main/mensagem-app.ts:perguntarMensagem`, com fallback nativo só sem
  janela): sair pelo X, chave SSH (`ssh-known-hosts`), dump parcial e fechar
  a janela de debug. Nada de `showMessageBox`/`window.confirm` novos.
- **Diálogos nativos**: `src/main/dialogo-nativo.ts` mantém uma trava global e
  `dialogo-nativo-electron.ts` envolve `showOpenDialog`/`showSaveDialog` e
  passa a janela ativa como pai (diálogo modal). Abrir/salvar/importar/backup/
  tema/TLS/SSH usam os wrappers; chamadas concorrentes recebem `canceled` e não
  abrem outra janela do SO. O salvar anexa a extensão do `defaultPath` quando
  o caminho digitado não tem nenhuma (`garantirExtensaoPadrao`) — o diálogo
  nativo (Linux) devolvia o nome cru e o arquivo saía sem extensão.
  Por padrão os wrappers mostram o seletor próprio no tema (`DialogoArquivo`,
  via `main/seletor-arquivo.ts`: IPC `seletorArquivo:pedir/responder/listar/
  existe/resolver/criarPasta`; o campo de nome/caminho no abrir (e o caminho
  editável) aceita nome na pasta, caminho absoluto/relativo ou `~`; modal de verdade (clique fora ignorado — só
  Cancelar/X/Esc fecha; pedido novo cancela pendente e traz a janela
  principal à frente via `registrarJanelaPrincipal` em `mensagem-app.ts`, sem
  o que um pedido à janela de debug travaria a fila para sempre); listagem
  só de metadados no processo principal, filtros
  por extensão, caminho editável, ordenação clicável por nome/data/tamanho
  (`modificadoEm` na listagem; contagem pluralizada), botão Nova pasta no
  salvar/selecionar
  pasta, botão maximizar/restaurar, colunas Modificado/Tamanho
  redimensionáveis com largura em `localStorage` (Modificado no formato de
  data/hora do sistema, `toLocaleString` sem locale), sobrescrita confirmada no
  tema, janela fixa em
  80% da largura × 70% da altura do modal de Dump, até `51.2rem` × `63vh`);
  o nativo do SO
  é o fallback com `OHMY_DIALOGO_NATIVO=1` ou sem janela.
- **Arquivos SQL**: `src/main/arquivo.ts` lê/grava `.sql` via
  `abrirDialogoNativo`/`salvarDialogoNativo` (IPC
  `arquivo:abrir`/`arquivo:salvar`). Abrir cria uma aba com `titulo` = nome do
  arquivo e `arquivo` = caminho — ou reutiliza a aba ativa se ela for de
  consulta e estiver vazia (`abrirTextoEmAba`, mesma regra do favorito);
  arrastar arquivos `.sql` para dentro da janela também abre aba(s) (drop
  capturado na janela com overlay, conteúdo lido via `File.text()`, caminho
  via `File.path` do Electron quando disponível; vários arquivos: só o
  primeiro pode reusar a aba vazia). Arquivo acima de 5 MB (`LIMITE_ARQUIVO_EDITOR_BYTES`
  em `shared/arquivo.ts`) pergunta antes de ler (Cancelar / Abrir mesmo assim;
  também no arrastar/soltar e no inserir), indicando o Importar script SQL em
  streaming.
  A aba truncada usa o `truncate`/`max-w` do título. Salvar reusa o caminho da aba (ou abre o save dialog na primeira vez),
  grava o conteúdo e **passa a usar o nome do arquivo como título** (inclusive
  quando a aba ainda se chamava `Query N`); `AbaConsulta.arquivo` e
  `AbaSalva.arquivo` são persistidos no workspace. Inserir abre o arquivo e
  chama `EditorSQLHandle.inserir` na seleção/cursor, sem criar aba. Os botões
  ficam no rodapé do editor (`botaoRodape`); o keymap `Mod-s` do CodeMirror
  chama `salvarAba`, que prioriza `arquivo`, depois `favoritoId` (via
  `favoritos:atualizarSql`, preservando título/observações) e, sem nenhum,
  abre o save dialog. `favoritoId` é preenchido ao carregar um favorito e ao
  salvar a aba como favorito; carregar um favorito limpa `arquivo`.
- **Abas com alterações**: `AbaConsulta.sqlSalvo` guarda o texto do último
  save/abertura. `PainelConexao` mostra `*` quando `sql` difere (comparação sem
  CRLF); fechar a aba ou a conexão com alterações abre `DialogoFecharAbas`
  (Salvar/Não salvar/Cancelar), salvando todas as abas sujas no fechamento da
  conexão. Salvar em arquivo/favorito atualiza `sqlSalvo`; abrir arquivo/
  favorito e criar aba definem a base. `Ctrl+W` passa pelo mesmo fluxo. O
  descarte de workspace fecha direto, sem perguntar por aba. `sqlSalvo` é de
  sessão: ao restaurar o workspace, o SQL carregado vira a base (aba limpa).
- **EXPLAIN visual**: o item **Explicar** do menu de contexto do editor
  (depois de **Format script**, longe dos itens de executar — escorregão
  ali não pode rodar a instrução analisada) e o atalho **Ctrl+Shift+E**
  (Ctrl/Cmd+F1 segue como apelido; ambientes gráficos capturam Ctrl+F1) no
  editor (o F1 puro continua sendo a ajuda; o handler global a ignora com
  modificador) e, com o foco fora do editor, por um listener global no
  `App` que reaproveita o contexto lembrado (`contexto`), como o F9
  (`EditorSQL.aoExplain` → `PainelConexao` → `App.explicarEstavel`) converte
  a seleção/instrução com `converterParaExplain` (`shared/explain.ts`) e
  tenta o **EXPLAIN nativo da instrução original primeiro** (`EXPLAIN
  FORMAT=JSON` via `consulta.executar` da aba, limite 0): no servidor
  moderno o plano do UPDATE/DELETE difere do SELECT convertido em
  casos-limite (o SELECT prova WHERE impossível lendo a tabela const; o
  DELETE nativo estima 1 linha). Recusado (pré-5.6, ex.: MySQL 5.1), cai
  para o `SELECT *` equivalente (mesmas referências/JOIN/WHERE, sem
  SET/ORDER/LIMIT; INSERT…SELECT explica só a origem) e depois para o
  tabular — a instrução **nunca executa**, então não passa pelo gate de
  produção nem suja grade/histórico. O `table.message` do JSON (WHERE
  impossível) vira `NoExplain.mensagem` e o `DialogoExplain` o destaca num
  aviso no topo, em vez do nó enxuto `table/message=…`; o diálogo mostra
  ainda se o plano foi nativo ou convertido. No JSON, `markCartesianos`
  marca acessos posteriores ao primeiro com `access_type=ALL` e nenhuma
  condição (`ref`/`attached_condition`/`index_condition`) como provável
  **produto cartesiano** (banner citando a tabela; BNL com condição —
  `join_type=BNL`/`trigcond` do LEFT JOIN sem índice — vira selo
  “join buffer”, não cartesiano); o custo aceita `cost_info.query_cost`
  (MySQL) e `cost` direto (MariaDB), e os escalares do wrapper
  `block-nl-join` são mesclados ao nó de acesso. Confronto E2E contra base
  realista (`explain_real` no MariaDB descartável: 2k clientes, 20k
  pedidos, 40k itens) conferiu INNER/LEFT/CROSS/range contra o EXPLAIN do
  cliente, custos inclusos. A apresentação é **tabela na ordem do join**
  (Tabela/Acesso/Chave/Linhas/Ref/Extra, como o EXPLAIN nativo, com
  `possible_keys` sob a chave e o custo total estimado acima) — o excedente
  do JSON (`filtered`, `loops`, `cost`, condições) fica nos detalhes
  expansíveis por linha — só os campos que a tabela **não** usou
  (`detalhesOcultos`: `used_key_parts`, variantes de linhas/condição
  preteridas etc.; sem sobra, nem o botão aparece); `Using
  temporary`/`Using filesort` de `filesort`/`grouping_operation`/
  `ordering_operation` são anotados no acesso dono (`operacoesExtra` no
  parser, com o `sort_key` no detalhe) para aparecerem no Extra da linha
  como selos (filesort em erro, temporary em alerta, e o acesso sobe para
  alerta); a tabela usa a fonte da interface (`var(--tamanho-ui)`) — o
  compacto é o espaçamento das células, não a fonte;
  Validado contra MySQL 5.5.62 descartável (porta 3309, seed
  equivalente em `/tmp/opencode/explain55.sql`): sem `FORMAT=JSON` e sem
  EXPLAIN de UPDATE/DELETE (erro 1064 nos dois), o recurso caiu para
  tabular + SELECT convertido nos DML multi-tabela, selos de
  temporary/filesort a partir do Extra tabular (separado por `;`) e
  subselect dependente na ordem do plano — 6/6 no E2E dirigido. Arrays de escalares (`possible_keys`,
  `used_key_parts`, `ref`) viram detalhes no parser. Sem IPC novo.
- **Execução**: a ordem é seleção → instrução sob o cursor → documento.
  Com várias instruções, o main executa **uma a uma** na conexão da aba e
  **continua após erros** (`montarResultado` com `erros[]`/`restantes` em
  `ResultadoConsulta`): o renderer mapeia cada falha para a origem
  (`errosExecucao` na aba) e mostra o painel de resumo acima da grade;
  cancelar via KILL (`ER_QUERY_INTERRUPTED`) ou queda de conexão
  interrompe e o renderer descarta o parcial. Scripts seguros (DDL)
  também continuam instrução a instrução; havendo erro com objetos de
  rotina/view tocados, restauram-nos ao final e devolvem o resultado com
  `erros[]` (falha na restauração lança o erro composto de antes);
  `ALTER … ADD COLUMN` duplicada (1060) e `DROP COLUMN` inexistente (1091)
  são alertadas no painel como qualquer erro, mas não param o lote nem
  disparam restauração (`ehAlterIdempotente` só tira o erro do gatilho de
  restauração). Valores DECIMAL/BIGINT chegam como texto
  (`bigNumberStrings` na conexão) e são reconvertidos a número por tipo de
  campo (`numeroDeCelula` em `shared/sql.ts`, só quando seguros) para
  alinhar/ordenar na grade e sair numéricos no XLSX e nos INSERTs.
  Seleções/scripts com várias instruções que devolvem linhas abrem uma aba por
  result set (`query.resultSet`), cada uma com a origem própria (`L<n>`/prévia)
  e somente leitura. O main monta `ResultadoConsulta.resultados` com
  `indiceComando`; o `App` calcula `resultadosOrigem` com
  `dividirDeclaracoes` e o `PainelConexao` alterna as abas.
  `Ctrl+Enter`/`F9` seguem essa ordem; `Shift+F9` executa o script
  inteiro. O corte de instruções fica em `src/shared/sql.ts` e respeita
  strings, comentários e blocos `BEGIN ... END`. `F9` no editor usa
  `stopPropagation`; fora dele, `PainelConexao` escuta o atalho e reaproveita o
  último contexto (seleção/instrução) do editor ativo. Ao iniciar uma execução
  (inclusive recarga/paginação/limite), `resultado`/`resultadosOrigem` da aba
  são limpos e o painel de resultados mostra **Running…** com o botão
  **Cancel** centralizados (além do botão de parar da `BarraSuperior`). Em lotes (total > 1)
  `consulta.executar` e `consulta.executarScriptSeguro` emitem
  `ProgressoLoteConsulta` (`inicio`/`fim` por instrução, com prévia em uma linha,
  `duracaoMs`, `executadas`/`sucessos`/`falhas` e `tempoTotalMs`) via IPC
  `consulta:lote-progresso`, correlacionado por `PedidoConsulta.execucaoId`
  (`String(token)`). O `App` só aceita eventos da execução atual da aba ainda
  executando e aplica `aplicarEventoProgressoLote` (`shared/progresso-lote.ts`,
  que guarda as últimas 200 instruções concluídas em `aba.progressoLote`);
  `ProgressoLote.tsx` (na área de resultados, `data-lote-progresso`) mostra
  `Running X de Y`, contagens, **Total** decorrido (relógio local de 100 ms),
  prévia e relógio do script atual e os tempos das **2 últimas** instruções
  concluídas (rotação; a lista não rola). O
  progresso é limpo ao concluir/cancelar/errar (inclusive em
  `reexecutarComPaginacao`/`reexecutarComLimite`). O relatório final exibe o
  tempo total (`query.batchTotalTime`): no resumo de falhas do lote
  (`data-lote-tempo-final` no painel de erros) e no estado sem retorno da grade
  e do modo texto. Cada execução recebe
  um token (`execucoes` por conexão/aba) e resultados/erros de execuções
  substituídas são descartados — cancelar e rodar outra consulta não deixa o
  erro antigo sobrescrever o novo resultado. Com a conexão fechada, `F9` mostra
  `conn.reconnectToRun`. Cada aba de script executa numa **conexão MySQL
  própria** (`conexoesAba` em `sessoes.ts`), criada sob demanda com o banco da
  aba; abas diferentes rodam em paralelo. `cancelarAba` chama
  `consulta:cancelar(perfilId, abaId)` → `KILL QUERY` na thread da conexão
  daquela aba; as outras continuam. Se o KILL não puder ser enviado (rede caiu),
  só a conexão da aba é destruída e recriada na próxima execução — a sessão
  principal e as demais abas ficam. Se o servidor encerra a conexão ociosa da
  aba (`wait_timeout`, restart, rede), os eventos `error`/`end` a expulsam do
  `conexoesAba` e a próxima execução a recria; se a corrida vencer o evento, o
  erro de enfileiramento em conexão fechada (`ehConexaoFechada` em
  `shared/sql-versao.ts`) faz `consulta.executar` descartar e repetir uma vez
  — seguro porque o mysql2 falha antes de enviar. Scripts seguros/DDL não
  repetem. `sessoes.cancelar` (KILL na sessão
  principal) segue para dump/importação. Fechar a aba chama
  `consulta:fecharAba` → `fecharConexaoAba` destrói a conexão dedicada. O
  loading é por aba: a barra **Running…/Cancel** só aparece na aba que está
  executando, e `canceladas` evita que o erro do `KILL` apareça como falha.
- **Navegação**: conexões são abas de primeiro nível (`BarraConexoes`); cada uma
  guarda suas sub-abas de consulta (`PainelConexao`). As abas dos dois níveis
  podem ser reordenadas arrastando uma sobre a outra (`moverItem` em
  `shared/lista.ts`); a ordem é salva no workspace e a aba ativa é preservada.
  A preferência `conexoesLateral` (Configurações → Geral, padrão `false`, em
  `config.json`) renderiza a `BarraConexoes` na variante `lateral`: uma sidebar
  vertical ao lado da árvore de objetos, com filtro por nome/usuário/host/PROD/
  SSH, nomes truncados com tooltip, ícone `Plug` de SSH (abre o túnel quando a
  sessão existe), selo de produção e **Nova conexão** no rodapé; a `BarraLateral`
  continua só de objetos. A borda direita da
  `BarraLateral` tem uma alça de resize (200–560 px) persistida em
  `localStorage` (`oh-my-sql:largura-sidebar`). A barra de sub-abas tem apenas
  as abas e o botão **+**; favorito, abrir/salvar/inserir arquivo e expandir
  editor ficam no **rodapé do editor** (`botaoRodape`), com o expandir alinhado
  à direita. Assim esses controles não somem quando as abas passam a rolar.
  **Duplo clique na aba de conexão** (`BarraConexoes`) chama `aoEditar` e abre o
  `ModalPerfil` daquele perfil; salvar segue o fluxo normal (reconecta as
  instâncias abertas). A área clicável das abas (conexão e sub-abas) é o `div`
  inteiro que acende no hover — clique e duplo clique valem fora do texto
  também, exceto sobre `button`/`input` (túnel, fechar, renomear), que decidem
  sozinhos.
- **Histórico**: o `App` mantém `historicos` por **perfil** (a chave é o
  `perfil.id`, resolvido do id da instância em `perfilIdDe`), persistido em
  `historico.json` pelo processo principal (`main/historico.ts`, escrita
  atômica em fila; lógica pura em `shared/historico.ts`) com retenção de
  **500 entradas e 7 dias por conexão salva** — aplicada no saneamento da
  carga e na inserção; **fora do backup** de propósito. Cada entrada pode
  ser reaberta numa consulta nova (**Open in query**, `abrirSqlDoHistorico`).
  O botão de
  relógio da `BarraSuperior` (`aoHistorico`) cria/ativa uma aba
  `AbaConsulta.tipo = 'historico'` (sem SQL nem grade). `PainelConexao` renderiza
  `HistoricoOperacoes`; fechar a aba não apaga os registros e reabrir reativa a
  mesma lista. `registrarHistorico` é chamado por `executarAba` (sucesso/erro;
  `registrar=false` na recarga automática após edição) e por `aplicarEdicao`
  (que envia `ResultadoEdicao.comandos`, o SQL real já interpolado pela
  `conexao.format`, e `avisos`). A lista usa linhas compactas de console, sem
  cartões. **Localizar**: `Ctrl+F` com a aba de histórico ativa abre o painel
  flutuante de localização (estilo find do editor, sem substituição): campo +
  contador `atual/total` + anterior/próxima (`Enter`/`Shift+Enter`), com os
  trechos correspondentes destacados (`mark`; o atual em `bg-marca`) em
  SQL/comandos, erro e avisos, e rolagem até a operação da ocorrência. Não
  filtra a lista. **Clear history**
  (`limparHistorico`) zera a lista imediatamente (memória + arquivo), sem
  confirmação. A aba de histórico continua de sessão:
  `montarWorkspace` filtra as abas `historico` e o `limparWorkspace` zera
  o mapa em memória (o arquivo só volta a crescer com novas execuções).
- **Formatação**: `F12` usa `src/shared/formatador-sql.ts` (tokenizador + regras)
  e o mesmo alvo do `F9` (seleção ou instrução do cursor). Consultas usam o
  layout Oracle (`FROM`/`WHERE` recuados, `JOIN` sob a primeira tabela, listas
  alinhadas, `AND`/`OR` no início da linha). `INSERT [IGNORE] INTO` tem a lista
  de colunas quebrada uma por linha por `quebrarColunasInsert` (parâmetros de
  funções continuam intactos); linhas de `VALUES` ficam alinhadas. `CREATE
  TABLE` (inclusive `TEMPORARY`/`IF NOT EXISTS`) quebra a lista de colunas,
  chaves e constraints uma por linha via `quebrarColunasCreateTable`, com os
  parâmetros de tipo colados e sem espaço (`INT(8)`, `DOUBLE(10,2)`) por
  `normalizarDefinicaoColuna` (baseado em tokens, sem tocar strings); sem
  lista entre parênteses (AS SELECT/LIKE) ou com uma só coluna, não mexe.
  Rotinas usam
  4 espaços por bloco
  (`BEGIN`, `IF/ELSEIF/ELSE`, `LOOP`, `WHILE`, `REPEAT`), com cada instrução
  do corpo recebendo o layout de cláusulas/lista do INSERT via
  `formatarConsulta`+`quebrarColunasInsert` (o recuo relativo compõe com o do
  bloco e a primeira linha perde o recuo de cláusula), e scripts múltiplos
  ficam separados por uma linha em branco. `dividirDeclaracoes` reconhece
  `IF (...)`/`WHILE (...)` no início da instrução para o `F9`/`F12` pegarem a
  rotina inteira. Dentro de parênteses nada quebra de linha, mas cláusulas
  compostas (`GROUP BY`, `ORDER BY`, `UNION ALL`, `INNER JOIN`) são preservadas
  inteiras; `tests/formatador.test.ts` cobre subconsultas, as fixtures
  douradas de `tests/fixtures/formatacao/` (`<nome>.entrada.sql` →
  `<nome>.esperado.sql`, com idempotência obrigatória, em
  `tests/formatador-fixtures.test.ts`) travam a saída aceita — mudança de
  formatação falha mostrando esperado × atual e só é aceita com
  `ATUALIZAR_FIXTURES=1 npm test`, após revisar o diff — e
  `tests/formatador-separador.test.ts` cobre linhas em branco/quebra entre
  instruções. Variáveis `@nome`/`@@nome` são um token só (sem virar `@ @`),
  e o `@` de `DEFINER=\`u\`@\`h\`` cola dos dois lados. Funções conhecidas,
  desconhecidas e reservadas (`LEFT`, `DATE`, `CURRENT_TIMESTAMP`, `DATABASE`)
  ficam coladas ao `(`; palavras de cláusula (`IN`, `VALUES`, `EXISTS`) mantêm
  o espaço. `separadorEntreInstrucoes` repõe as quebras de linha iniciais do
  trecho e, se a instrução vem logo depois de um `;` na mesma linha, acrescenta
  uma quebra; as linhas em branco existentes são preservadas.
- **Renomear variável (F2)**: `editor-renomear.ts` identifica o
  identificador sob o cursor (mascarando strings/comentários com
  `mascararSql`), aceita apenas nomes declarados na aba (`DECLARE`,
  inclusive vários por linha, e parâmetros `IN/OUT/INOUT`) e substitui todas
  as ocorrências de código numa única transação (um `Ctrl+Z` desfaz).
  Valida nome (`nomeValido`) e colisão com outra declaração; o campo inline
  fica sobre o editor (Enter aplica, Esc cancela). Objetos de banco
  (tabela/coluna/rotina) não são renomeados. `tests/renomear.test.ts` cobre
  máscara, declarações e ocorrências.
- **Sem quebra automática**: o editor não usa `EditorView.lineWrapping`; linhas
  longas rolam horizontalmente e mantêm o alinhamento.
- **Tab no editor**: keymap próprio (`Prec.highest`) com `indentUnit` de 4
  espaços no lugar do `indentWithTab`: `Tab` chama primeiro `acceptCompletion`
  (aceita a sugestão do autocomplete aberto, como Enter); sem sugestão, só
  indenta (`indentMore`) quando há seleção ativa (ranges não vazios) ou todos
  os cursores estão no início da linha (inclusive dentro de espaços/tabulações
  iniciais — `podeTabularLinha`); no meio da linha sem seleção, consome o
  evento sem alterar o texto. `Shift+Tab` remove recuo (`indentLess`) sob a
  mesma condição.
- **Zoom do editor**: `Ctrl`/`Cmd` + roda sobre o editor chama
  `aoAjustarZoom` (`EditorSQL` → `PainelConexao` → `App`), que altera
  `tamanhoEditor` entre `TAMANHO_EDITOR.minimo` e `maximo`; o valor persiste no
  `config.json`. Sem o modificador, a roda continua rolando o texto.
- **Zoom da interface na árvore**: `Ctrl`/`Cmd` + roda em `ArvoreObjetos` chama
  `aoAjustarZoom` (`BarraLateral` → `App`) e altera `tamanhoInterface` entre
  `TAMANHO_INTERFACE.minimo` e `maximo`, com a mesma persistência.
- **Editor em tela cheia**: `PainelConexao` guarda `editorExpandido`; a seção
  vira `fixed inset-0` (z-40), a grade/resizer somem e o editor ocupa
  `flex-1`, com a barra de ações no rodapé. O botão fica alinhado à direita do
  rodapé e devolve o foco ao CodeMirror; o documento não é remontado. Duplo
  clique no espaço vazio do rodapé (fora de `button`/`input`/`select`/`textarea`)
  chama a mesma função `alternarEditorExpandido`; `data-rodape-editor` e
  `data-editor-expandido` apoiam o E2E. O menu de contexto do editor
  (`MenuContexto` no botão direito, handler `contextmenu` do CodeMirror)
  traz Recortar/Copiar/Colar/Selecionar tudo, Desfazer/Refazer, Executar
  (F9)/script (Shift+F9), Formatar seleção/instrução (F12) e script,
  Localizar e Expandir/Restaurar — primeiro item da lista, atalho **F11**
  puro no editor (`Ctrl+F11` segue o fullscreen do app no menu principal) —
  (`expandido`/`aoAlternarExpandir` vindos do
  `PainelConexao`, mesma função do botão do rodapé).
- **Configurações**: `TelaConfiguracoes.tsx` (aberta pela engrenagem da
  `BarraSuperior`). Idioma, **confirmar saída** (`confirmarSaida`: o X da janela
  pede confirmação; `before-quit` do menu/atualizador não pergunta), fontes (interface e editor, aplicadas como variáveis
  CSS `--fonte-ui`/`--tamanho-ui`/`--fonte-editor`/`--tamanho-editor`),
  **atalhos do debugger** (`atalhosDebug`: `classico`/`vs`, lidos pela janela
  de debug; `shared/atalhos-debug.ts`) e preferências de workspace ficam em
  `config.json`
  (processo principal, IPC `config:*` e `idioma:*`); o renderer usa o valor do
  config como fonte da verdade no arranque e só começa a gravar depois de
  hidratar.
- **Favoritos**: `src/main/favoritos.ts` grava `favoritos.json` em `userData`
  com `favoritos` + `pastas` (título, observações, SQL, `pastaId`, datas). IPC
  `favoritos:*` (inclui `pastas`, `salvarPasta`, `removerPasta` e `mover`). A
  `TelaFavoritos` tem a lista lateral de pastas (Todas/Sem pasta), criação,
  renomeação e exclusão; excluir uma pasta move os favoritos para sem pasta.
  Cada linha tem um `select` de pasta e o diálogo de salvar também escolhe a
  pasta. `Ctrl+S` atualiza o favorito preservando a pasta. Carregar favorito
  tem um botão só (**Load**/duplo clique na linha): reutiliza a aba ativa
  somente se ela for de consulta **e estiver vazia**; ocupada ou de histórico,
  abre nova aba (protege o script em andamento, sem confirmação — gravar SQL
  na aba de histórico sumia com o favorito); abas são renomeadas com duplo clique. A **estrela no
  rodapé do editor** (`data-estrela`) indica o estado da aba ativa: preenchida
  na cor da marca quando o script veio de um favorito, âmbar com um ponto
  quando o `sql` da aba difere do favorito (`favoritos` é passado ao
  `PainelConexao` para comparar) e vazada quando não é favorito. `Ctrl+S`/o
  disquete atualizam o favorito e apagam o aviso. Clicar na estrela com
  `favoritoId` abre o `DialogoFavorito` em edição (título/observações/pasta
  preenchidos) e salva com o mesmo `id`; sem vínculo, cria um favorito novo.
  Em edição, o rodapé do diálogo mostra **Excluir favorito** à esquerda
  (`excluirFavoritoDoDialogo`), que confirma, remove o registro, limpa o
  `favoritoId` da aba e recarrega a lista. O botão **+** ao lado do seletor de
  pasta (`aoCriarPasta` → `criarPastaFavorito`) cria a pasta sem fechar o
  diálogo, valida nome vazio/duplicado e já seleciona a nova pasta. O `EditorSQL` tem um efeito que troca
  o documento quando `valor` muda sem remontar a aba (carregar favorito na aba
  atual). Ao trocar de aba (`key` por id), a view é remontada com
  `chavePosicao`: `EditorSQL` guarda por aba o `scrollSnapshot()` (rolagem
  vertical/horizontal) e a seleção no cleanup de layout, restaura ambos na
  montagem usando o bloco da linha salvo (`lineBlockAt` menos a margem do
  snapshot, não o pixel absoluto — a altura do documento ainda é estimada antes
  da primeira medição) e reemite o contexto do cursor restaurado (o `App` zera
  o contexto na troca de aba).
- **Debug/POC de rotinas**: `src/main/db/debug.ts` cria o schema `ohmy_dbg`
  (sessões, frames, eventos, `control`, `breakpoints`, `data_breakpoints`,
  `routines` e `meta` em
  MyISAM) e as procedures `trace`, `checkpoint`, `checkpoint_fn`,
  `enter_frame`, `leave_frame`, `mirror_vars` e `abortar`. O `checkpoint` grava o evento
  `before`, atualiza a linha/frame
  atuais e, quando a ação é `step_in`/`step_over`/`step_out`/`continue`/`run_cursor`/`stop`,
  bloqueia em um laço de `SLEEP(sleep_ms/1000)` (20 ms padrão) até o comando da
  segunda conexão; os breakpoints são comparados por `modulo:linha`.
  `enter_frame`/`leave_frame` mantêm a pilha e `@ohmy_dbg_frame` (para `CALL`s
  instrumentados e para o frame próprio do callee sob demanda). O `checkpoint_fn` é a
  variante sem `PREPARE`/`EXECUTE` usada por functions e triggers (o MySQL
  recusa SQL dinâmico dentro deles); ela registra eventos/hits/logpoints mas
  **não pausa**, porque o statement externo mantém os locks MyISAM do engine
  até terminar. O `checkpoint` também atende pedidos de edição (`edit_*`):
  avalia a expressão em um `SELECT` preparado e deixa o valor em
  `@ohmy_dbg_edit_result`; o instrumentador gera o bloco que aplica no local
  após o retorno do checkpoint. Eventos de exceção gravam `err_no` e
  `sql_state`. O checkpoint também compara os `data_breakpoints` (cursor sobre
  `var_name`/`ultimo_valor`) com o HEX serializado em `p_vars` e pausa quando o
  valor muda. A rotina raiz é instrumentada na abertura; callees são
  instrumentados **sob demanda** no F7 (`instrumentarSobDemanda` em `debug.ts`):
  o main lê o `SHOW CREATE` do `CALL` atual, aplica o DDL em uma conexão
  auxiliar e o callee abre o próprio frame (`frameProprio`), com fonte/pontos
  entregues à janela por `EstadoDebug.modulosNovos`. A instrumentação fica em
  `shared/instrumentador-procedure.ts` (`PROCEDURE`, `FUNCTION`, `TRIGGER` e
  `EVENT`; o corpo de um event é convertido em `CREATE PROCEDURE` temporário
  por `eventoComoProcedimento`, preservando as linhas) com parâmetros
  `IN`/`OUT`/`INOUT`, `DECLARE` inclusive várias variáveis na mesma
  linha e tipos com precisão como `VARCHAR(44)`/`DECIMAL(10,2)`, `SET`, DML,
  `SELECT INTO`, `CALL`,
  `SIGNAL`, `IF/ELSEIF/ELSE`, `CASE`, `WHILE`, `REPEAT`, `LOOP`, labels,
  `LEAVE`/`ITERATE`, `OPEN`/`FETCH`/`CLOSE`, `WHILE` rotulado e blocos
  aninhados); cursores,
  `DECLARE CONDITION` e handlers simples ou `BEGIN...END` são aceitos (o corpo
  do handler não é instrumentado). SQL dinâmico (`PREPARE`/`EXECUTE`/
  `DEALLOCATE`, DDL/administrativos (`CREATE`/`DROP`/`ALTER`/`TRUNCATE`/
  `RENAME`/`KILL`) e transações (`START TRANSACTION`/`COMMIT`/`ROLLBACK`/
  `SAVEPOINT`/`RELEASE`) são aceitos como caixa-preta: os checkpoints ficam ao
  redor, sem instrumentar o conteúdo. DDL/`TRUNCATE`/`COMMIT` não são desfeitos
  pelo rollback. Rotinas com DDL a partir de 4 KB têm o
  `max_allowed_packet` global elevado para 64 MB antes de abrir a conexão de
  debug e restaurado depois de aplicar os planos (exige `SUPER`; sem isso, o
  erro real é exibido). Declarações com precisão separada por espaço
  (`DECIMAL(12, 2)`) são reconhecidas. Functions podem ser
  depuradas passo a passo com **Debug as procedure**: `funcaoComoProcedimento`
  troca a function por uma procedure temporária (parâmetro `OUT`
  `PARAMETRO_RETORNO_FUNCAO`; cada `RETURN` vira `SET ...; LEAVE ...`),
  preservando as linhas e sem tocar na function original. O retorno aparece no
  painel de parâmetros. `DialogoDebug` é aberto
  por **Trace routine** no menu da árvore e
  tem gutter de breakpoints, código original, **F7** step in, **F8** step over,
  **Shift+F8** step out, **F9** continuar, **F10** até o cursor, watcher ao
  vivo, watches de variável ou expressão persistidos (o ícone de olho no
  Locals fixa/remove a variável), **breakpoint de dados**
  no painel Locals, avaliação de expressão, **edição de variável** e
  **Immediate Window** com histórico, locais por frame, result
  sets/warnings, pilha e `OUT`/`INOUT`. O rodapé do painel tem uma barra de
  ícones (estilo Android Studio) com restart, stop, resume, pause (próximo
  checkpoint), step over/in/out, run to cursor e mute de breakpoints, com
  tooltips dos atalhos. A barra aparece desde a abertura, alinhada à esquerda; o
  play verde inicia a sessão e, quando pausada, continua. O debug abre em uma
  **janela separada** (BrowserWindow própria, maximizada), com o código no
  centro e abas Locais/Breaks/Watch/Pilha/Trace à direita. Em janelas largas, o
  botão de layout alterna para **colunas**: Parâmetros/Breakpoints à esquerda,
  código no centro, Locals/Watches/Immediate window/Pilha à direita e a
  timeline em uma coluna fixa à direita, redimensionável; ao recolher, a coluna
  some e sobra um
  botão flutuante no canto inferior direito. A escolha do layout persiste em
  `oh-my-sql:debug-layout`, a largura em `oh-my-sql:debug-timeline-width` e o
  estado recolhido em `oh-my-sql:debug-timeline-collapsed`.
  A aba **Saída** troca o código pelos result sets/warnings; a aba
  **Cobertura** agrega hits, tempo aproximado (segundos) e linhas
  executadas/não executadas por instrução; a linha pausada mostra valores
  inline (com o botão **Inline**); cada valor/expressão/célula abre um inspetor
  (`DialogoInspecionarValor`) com texto completo, JSON formatado e dump hex; a
  **janela imediata** mantém um console com expressão/resultado/erro, reuso,
  inspeção e limpeza, aceitando várias expressões por envio (linha/`;`, para no
  primeiro erro); cada result set da **Saída** copia/exporta CSV/JSON e dois podem ser
  comparados; a linha do tempo
  tem filtro e as abas mostram contagens; pontos `SIGNAL` ganham marcador no
  gutter. Ao abrir, o botão de bug mostra spinner até a janela ficar visível
  (`debug:janela-mostrada`) e a janela exibe um loader; o aviso da cópia
  temporária fica ao lado do selo e, restaurada, a janela usa posição/tamanho de
  `debug-janela.json` (na primeira abertura, a altura da principal). A janela
  informa a sessão ativa ao main; fechar com sessão pausada
  pede confirmação e restaura a rotina. O editor principal, outros bancos e os
  comandos de gerenciamento continuam livres, então dá para consultar dados
  enquanto a rotina está pausada. A `StatusBar` mostra um chip clicável com a
  rotina/estado e leva de volta ao debugger; além dele, a janela principal
  exibe a faixa `BarraDebug` (`data-barra-debug`, logo abaixo da `BarraSuperior`)
  enquanto a janela de debug existe, com rotina, estado, linha pausada e o
  botão **Voltar ao depurador** — o chip sozinho era discreto demais. O botão
  `Monitor` no rodapé do debugger leva ao editor e reativa a conexão/aba da
  rotina original — quando
  a rotina ainda não tem aba (debug aberto pela árvore), abre a aba de edição e
  rola até a linha pausada (`scrollIntoView` em `EditorSQL`); a cópia do
  debugger usa `areaTransferencia.escreverTexto` (clipboard do processo
  principal), porque `navigator.clipboard` exige foco na janela. Só uma
  janela/sessão ativa por vez: enquanto a janela está preparada ou a sessão está
  em `running`/`paused`, a conexão e o banco do debug ficam travados. Trocar
  `bancoSelecionado`, fechar ou reconectar essa conexão é bloqueado com
  `debug.lockDatabase`/`debug.lockConnection`; outras conexões continuam livres
  para consulta. A `BarraConexoes` marca a conexão em debug com o ícone de bug e
  a árvore mostra **Banco travado durante o debug**. Enquanto houver sessão ou
  janela preparada, qualquer entrada de debug passa por `abrirJanelaDebug`, que
  bloqueia e avisa; o botão de bug e **Trace routine** da árvore ficam
  desabilitados, mesmo trocando de conexão. Sessões `done`/`error`/`cancelled`
  liberam a abertura de outra. Antes de abrir, hosts remotos (banco, SSH ou
  jump) **ou conexão marcada como produção** (`perfil.producao`, mesmo em loopback)
  pedem confirmação uma vez por servidor/perfil em cada execução
  (`avaliarGuardaDebug` em `shared/debug-guard.ts`); o diálogo reforça com o
  texto de produção quando marcada. A timeline copia/exporta JSON e mostra o
  intervalo desde o evento anterior; o painel de parâmetros tem **Não fazer
  ROLLBACK no final** (DML confirmado ao encerrar) e **Ler dados não
  confirmados (READ UNCOMMITTED)**, que ajusta a conexão principal e as abas e
  repõe o isolamento ao encerrar. Conflito de hash mostra
  **Manter minha versão**/**Restaurar original**. Tema e idioma acompanham a
  janela principal via `storage`; a posição/tamanho da janela é persistida.
  Logpoints aceitam `{variavel}` e o main interpola o snapshot ao ler os eventos
  (`shared/logpoint.ts`); a lista **Black box** (`shared/blackbox.ts`) faz o F7
  em `CALL` virar step over sem instrumentar o callee; as conexões `debug-*` e o
  pool de metadados tentam `SET SESSION sql_log_bin=0` (`db/binlog.ts`), com
  badge/aviso na janela e sem tocar no binlog global; a timeline tem playback
  de inspeção (clique no evento → snapshot em `Locals`, `Historical`, setas e
  voltar ao atual), sem rewind; a pilha copia o stack trace e exporta JSON; a linha
  pausada é destacada no editor principal (`cm-linha-debug`) quando a aba da
  rotina está ativa. A
  integração com o
  editor é o gutter de breakpoints e o destaque da linha pausada: os pontos vão
  no payload e mudanças feitas na janela de debug voltam para a janela principal
  via IPC (e para o `localStorage` compartilhado). O gutter do editor
  principal também alterna breakpoints, persistidos em localStorage por
  `perfil:banco:rotina`; o painel permite condição, hit count, logpoint,
  ativar/desativar e breakpoint temporário. O `control` tem `sleep_ms` (20 ms),
  `pause_timeout_ms` (5 min), `event_count`/`max_events` (100k); o timeout é por
  tempo de parede e não por contagem de iterações. O engine usa SQL compatível
  com MySQL 5.1: `DATETIME`/`NOW()` sem fração, variáveis serializadas em
  `nome=HEX;...` (sem `JSON_OBJECT`), `abortar` no lugar de `SIGNAL` e
  `GET DIAGNOSTICS` só quando o servidor é 5.6+. `garantirAmbiente` limpa
  sessões órfãs antes do DDL, para não ficar preso em metadata lock. O
  código acompanha o frame atual (ao entrar numa procedure chamada, mostra a
  fonte dela), usa as cores de sintaxe do tema e mostra o valor atual da
  variável no tooltip ao passar o mouse; a pilha permite alternar; breakpoints
  são por
  `modulo:linha`. Antes de ler a definição e de iniciar, o app chama
  `debug:preparar` e o main relê o `SHOW CREATE` depois da limpeza de órfãs,
  para nunca instrumentar uma rotina que ficou instrumentada. O checkpoint
  chama `mirror_vars` para espelhar o snapshot em `@ohmy_dbg_v_<nome>` somente
  ao pausar/avaliar condição, sem `SET` por variável em cada checkpoint; o
  break on exception (`pararEmExcecao`) cria breakpoints nos pontos
  `signal` (SIGNAL/RESIGNAL) e, em MySQL 5.6+, envolve cada statement em um
  `EXIT HANDLER FOR SQLEXCEPTION` que registra o erro, pausa se solicitado e
  reemite com `RESIGNAL`. O
  `checkpoint` pausado lê `eval_id`/`eval_expr` de `control`, roda um
  `SELECT <expr> INTO @ohmy_dbg_eval_result` preparado e grava
  `eval_status`/`eval_result`/`eval_error`. O botão de bug da barra superior
  extrai o primeiro `CREATE PROCEDURE`/`FUNCTION`/`TRIGGER`/`EVENT` da aba
  ativa (inclusive edições não salvas), gera `__ohmy_dbg_<nome>_<sufixo>`,
  instrumenta/executa essa cópia e a dropa no final; a rotina original não é
  alterada. Functions e triggers podem ser convertidos em procedure temporária
  pela opção **Debug as procedure**; no trigger, cada `NEW.col`/`OLD.col` usado
  no corpo vira parâmetro `IN` com o tipo da coluna. No mock, o campo
  **Preencher a partir do DML** aceita INSERT/UPDATE/DELETE. INSERT preenche
  os `NEW.*` com literais/defaults; UPDATE usa o WHERE para ler a linha atual
  (`OLD.*`) e avalia o SET para `NEW.*`; DELETE preenche `OLD.*` com a linha
  atual. Campos ausentes no INSERT usam defaults (literal, `AUTO_INCREMENT` = 0,
  `CURRENT_TIMESTAMP`/`CURDATE`/`CURTIME`); expressões/geradas ficam manuais
  (`shared/trigger-insert.ts`). Sem a conversão, o disparo real fica em modo
  trace (`checkpoint_fn`); events usam o corpo como procedure temporária. A
  tabela `routines` marca a
  cópia com `temporary=1` e a limpeza de órfãs apenas a dropa. O runner usa uma
  conexão dedicada, faz `ROLLBACK` por padrão e restaura todas as rotinas em
  `finally`; `garantirAmbiente` reexecuta a recuperação de sessões órfãs
  (processo morto) a partir de `routines`. A versão do engine fica em
  `ohmy_dbg.meta`; mudanças nas procedures exigem incrementar `ENGINE_VERSION`
  (v18: DML do engine com handler de `SQLEXCEPTION`, pausa aborta se `control`
  sumir e poll recria o ambiente uma vez — apagar o schema no meio da sessão
  não pode derrubar a rotina nem prender a pausa). `garantirAmbiente` é
  serializado por uma fila no processo e por `GET_LOCK('ohmy_dbg:setup')`, e o
  `CREATE` tolera 1304: duas chamadas concorrentes (StrictMode monta o efeito
  duas vezes, duas janelas) davam `PROCEDURE flush_events already exists`.
  IPC `debug:preparar`, `debug:iniciar`, `debug:estado`,
  `debug:comando`, `debug:breakpoints`, `debug:avaliar`, `debug:editar` e
  `debug:encerrar`. O debug adquire `GET_LOCK` por `banco.rotina` para impedir
  duas instâncias ao mesmo tempo e aplica `sql_mode`/charset da rotina na
  conexão de debug; o `DEFINER` é preservado no DDL. Os result sets do `CALL`
  são lidos pelo protocolo do `mysql2` e publicados na aba **Saída** assim que
  chegam, inclusive durante a pausa (`src/main/db/resultados.ts`). Functions e
  triggers podem ser depurados passo a passo via conversão para procedure
  (`NEW`/`OLD` viram parâmetros); o disparo real de triggers continua em trace
  pelos locks MyISAM e pela proibição de SQL dinâmico. O engine tem suíte de
  integração em
  `tests/debug-engine.test.ts`. O E2E da UI fica em
  `tests/e2e/debug-ui.mjs` (`npm run test:debug-ui`); o E2E de múltiplos
  resultados do **editor** (abas de result set, não a Saída do debugger) fica
  em `tests/e2e/resultados-multiplos.mjs`
  (`npm run test:resultados`). O CI cobre MySQL 8/5.7/5.5, MariaDB e os dois
  E2E (com xvfb).
  Limites/roadmap em
  `docs/debugger-limites-e-melhorias.md`; especificação em
  `docs/poc-trace-rotinas.md`; plano da janela separada/editor em
  `docs/debugger-ui.md`; pendências e guardrails em
  `docs/debugger-pendencias.md`.
- **Gerenciador de usuários**: botão `Users` da `BarraSuperior` (ativo com
  sessão) abre `GerenciadorUsuarios.tsx` (modal `z-[72]`,
  `data-gerenciador-usuarios`), lazy no `App`. IPC `usuarios:listar/detalhes/salvar/remover` →
  `main/db/usuarios.ts`. O catálogo de privilégios vem de `SHOW PRIVILEGES` do
  servidor (`normalizarPrivilegio` + `listasDePrivilegios` em
  `shared/usuarios.ts`, derivando global/banco/objeto/rotina pelo Context;
  coluna fixa `INSERT/REFERENCES/SELECT/UPDATE`; `GRANT OPTION` incluso,
  `USAGE`/`PROXY` fora; dinâmicos do MySQL 8 e novos do MariaDB entram
  automaticamente). O parser de `SHOW GRANTS` (`analisarShowGrants`) trata
  `ALL PRIVILEGES` expandido (sem dinâmicos nem GRANT OPTION), `(colunas)`,
  `PROCEDURE/FUNCTION`, `WITH GRANT OPTION` (em coluna vira GRANT OPTION da
  tabela), aliases pelo catálogo, linha MariaDB com `IDENTIFIED BY PASSWORD`/
  `MAX_*` e ignora `PROXY`/roles/`REVOKE` parciais. O salvar (`gerarComandos-
  Privilegios`) emite só o diff `GRANT/REVOKE`; conta nova `CREATE USER`,
  renomear `RENAME USER`, senha/plugin `ALTER USER ... IDENTIFIED WITH/VIA`
  (MySQL: `WITH plugin BY`; MariaDB: `VIA plugin USING PASSWORD`), limites
  `ALTER USER ... WITH MAX_*` com fallback `GRANT USAGE ... WITH MAX_*`
  (MySQL 5.5), fallback `SET PASSWORD FOR ... = PASSWORD(...)` para
  `ALTER USER` legado e `IDENTIFIED BY` quando plugin em texto não é suportado
  (`suportaPluginPorVersao` expõe `suportaPlugin` e desabilita o seletor no
  MySQL <5.7/MariaDB <10.4). A árvore reusa `schema.bancos/objetos/
  complementos/colunas` (lazy por banco/tabela), marca ✓ nós com privilégios,
  filtra por escopos quando **Mostrar apenas objetos com privilégios** e tem
  ajuda interna. Testes em `tests/usuarios.test.ts`; detalhes/limites
  (roles, PROXY, packages, partial revokes) em `docs/gerenciador-usuarios.md`;
  E2E real em MariaDB 11.8, MySQL 8.0.46 e MySQL 5.5.62.
- **Diagnóstico e manutenção do banco**: menus de contexto do banco
  (**Diagnosticar banco…**) e da tabela (**Diagnosticar tabela…**) abrem
  `DialogoDiagnosticoBanco.tsx` (modal `z-[72]`, `data-diagnostico-banco`,
  lazy no `App`). `shared/diagnostico-banco.ts` concentra a lógica pura
  (SQL de `CHECK`/`REPAIR`/`OPTIMIZE`/`ANALYZE` com `QUICK`/`MEDIUM`/
  `EXTENDED` e `USE_FRM`, parser de `Msg_type`/`Msg_text`, achados de
  metadados: crashed/corrompida no `Comment` do `SHOW TABLE STATUS`, engine
  não transacional, sem PK e fragmentação relevante, além de `suportaReparo`
  e `podeTentarReparo`); `main/db/diagnostico.ts` roda em conexão dedicada
  (`diagnostico-*` via `conexaoDaAba`, fechada no fim) com progresso
  (`diagnostico:progresso`), cancelamento via `cancelarAba`/`KILL QUERY` e
  atualização dos metadados depois de cada ação; IPC `diagnostico:banco`,
  `diagnostico:manutencao` e `diagnostico:cancelar`. Abertura lê tabelas base
  por `information_schema.TABLES` + `SHOW TABLE STATUS` + PK em
  `STATISTICS` (sem executar `CHECK`); a tabela aberta pelo menu já filtra e
  faz `CHECK` automático. `REPAIR` só roda em MyISAM/Aria/CSV/ARCHIVE — com
  engine nulo (tabela crashed) ainda tenta, pois o servidor pode reparar; em
  InnoDB/outros engines conhecidos o botão fica desabilitado e a linha orienta
  backup/`innodb_force_recovery`. Ações não-verificação pedem confirmação com
  prévia do SQL; em perfil `producao` o main exige `confirmadoProducao: true`
  (checkbox no diálogo) e em schemas do sistema (`schemaDoSistema`) só
  `verificar` é permitido (validado no main e na UI). `REPAIR` refaz o `CHECK`
  depois e o resultado é mesclado preservando a verificação em
  `ANALYZE`/`OPTIMIZE`; mensagens do servidor viram saída na tela e relatório
  copiável (`areaTransferencia.escreverTexto`). Os títulos de Tabela/Engine/
  Linhas/Tamanho/Estado/Problemas ordenam por clique em
  asc → desc → sem ordenação (`ordenarTabelasDiagnostico` em
  `shared/diagnostico-banco.ts`; `data-diag-ordenar` nos botões; vazios/linhas
  nulas no fim nos dois sentidos, como na grade; em Estado/Problemas o asc põe
  primeiro erro → aviso → pendente/OK). Testes em
  `tests/diagnostico-banco.test.ts` e E2E real em MariaDB 11 com tabela
  MyISAM corrompida/marcada como crashed (corrigindo `.MYD` e
  `myisamchk --update-state` com `myisam_recover_options=OFF`), mais
  cancelamento de `OPTIMIZE` em tabela grande.
- **Backup/Restauração**: `src/main/backup.ts` exporta um `.ohmysql` com
  perfis (senhas/chaves decifradas) e suas pastas/cores, favoritos/pastas,
  workspace, config e temas;
  o JSON é gzip + AES-256-GCM com chave `scrypt` da passphrase. Antes de
  importar, `criarPreRestauracao` fotografa o estado atual em
  `userData/pre-restauracao/` (envelope com senha aleatória guardada cifrada
  no índice da pasta; mantém só o mais recente; falha ao fotografar cancela
  a restauração) e
  `voltarPreRestauracao` reaplica esse snapshot e o CONSOME (a volta é
  única e limpa todos os snapshots; o aviso some da tela), exposto em
  Configurações → Backup (relê a lista ao abrir a aba). A importação
  conclui reiniciando na hora (`app:reiniciar`), sem botão de escolha — a
  confirmação avisa que o app será reiniciado;
  valida o envelope, substitui os arquivos (`perfis.substituir`,
  `favoritos.substituir`, config/temas/workspace crus), limpa `sessao-ativa` e
  pede reinício via `app:reiniciar`; até lá, `aplicarBackup` suprime os saves
  de workspace do renderer antigo (`saveWorkspaceSuprimido`, até o próximo
  `app:pronto`) e invalida os caches de config/temas — senão o `beforeunload`
  ao fechar sem reiniciar regravava o estado pré-restauração por cima do
  restaurado (`main/reinicio.ts`: empacotado faz
  relaunch+exit; em dev recria a janela no mesmo processo — sair matava o
  `electron-vite` e o relançado abria preto — invalidando caches de
  config/temas e suprimindo os saves do renderer antigo até `app:pronto`).
  **Backup automático ao fechar**:
  `main/backup-automatico.ts` guarda em `backup-automatico.json` (userData,
  fora do backup) pasta, senha cifrada com safeStorage (`s1:`/`b64:`),
  última execução/erro; o `before-quit` segura o quit, gera
  `oh-my-sql-automatico-<data-hora>.ohmysql` na pasta e poda para a
  quantidade de cópias configurada `manterCopias` (padrão 30, faixa 1–500;
  botão **Fazer backup agora** usa a mesma escrita).
  Sem senha guardada o envelope sai `kdf: 'none'` (só gzip+base64, importação
  ignora a senha digitada); a decifragem da senha guardada falhar aborta em
  vez de rebaixar para sem senha. Caminhos `arquivo` do workspace que não
  existem no destino são limpos. O `config.json` leva as cores personalizadas
  (`coresPersonalizadas`), então elas vão no backup e voltam na importação.
  IPC `backup:exportar/importar`; UI em
  Configurações → Backup (`DialogoBackup`).
- **Workspace**: `src/main/workspace.ts` grava `workspace.json` em `userData`
  com conexões, banco selecionado e abas (título, SQL, tipo), sempre por
  `main/fs-atomico.ts` (`.tmp` + rename) — fila assíncrona,
  `workspace:salvarAgora` e encerramento; o caminho síncrono escrevia direto e
  um kill deixava o arquivo com 0 bytes. Arquivo inválido sem `.tmp` válido é
  renomeado para `workspace.json.invalido-<ts>`. O renderer salva
  com debounce de 700 ms e no `beforeunload` (que usa
  `workspace:salvarAgora`/`sendSync` para garantir a conexão e a aba ativas),
  e restaura após carregar os perfis. Resultados não são persistidos. **Toda execução** chama
  `protegerWorkspace` (IPC `workspace:salvar`, sem esperar), mesmo com as
  preferências desligadas; a escrita usa fila e rename atômico. Um marcador
  `sessao-ativa` detecta queda abrupta e, com restauração desligada, reabre só a
  última aba; o marcador é removido no `will-quit`. Na restauração, a conexão
  ativa é localizada pelo snapshot (não por índice bruto), então perfis
  removidos não deslocam a seleção. O botão **Discard** chama
  `workspace:limpar`: fecha as sessões, limpa conexões/esquemas/abas/túneis no
  renderer, remove `workspace.json` e o marcador `sessao-ativa`. A remoção é
  enfileirada depois das gravações pendentes; a próxima gravação (workspace
  vazio) ou o fechamento sem salvar não restaura abas.
- **Abas salvas na conexão**: `main/abas-conexao.ts` grava `abas-conexao.json`
  (atômico, via `fs-atomico.ts`) com um snapshot por perfil — abas (exceto
  `historico`), banco selecionado, aba ativa e `salvoEm` — montado por
  `shared/abas-conexao.ts` (`montarAbasSalvas`/`sanearAbasConexao`, com teste
  em `tests/abas-conexao.test.ts`). É **separado do workspace**: sobrevive a
  `workspace:limpar`/preferências desligadas e entra no backup (importação
  saneia e limpa `arquivo` inexistente, como o workspace). Duas vias de
  gravar: o item **Salvar abas nesta conexão** do menu de contexto da aba de
  conexão (`BarraConexoes`, com **Esquecer as abas salvas** quando há
  snapshot e um selo `BookmarkCheck`) e a opção **Salvar abas nesta conexão e
  fechar** do `DialogoFecharAbas` quando o fechamento é da conexão inteira
  (`concluirFechamentoNaConexao` no `App` — guarda também as abas sujas, sem
  passar pelo save em arquivo/favorito). Ao abrir uma conexão nova
  (`conectarSessao`), o snapshot é restaurado no lugar da aba vazia **somente
  se nenhuma outra instância do mesmo perfil estiver aberta**; a restauração
  do workspace usa `conectarPerfil` e não passa por aqui, então não duplica.
  Remover o perfil apaga o snapshot (`perfis:remover`). IPC `abasConexao:*`
  (`obter`/`salvar`/`limpar`/`resumo`); o `resumo` alimenta o selo.
- **Cópia e colagem de célula**: a grade copia o valor da célula ativa com
  `Ctrl+C` (célula recebe foco no clique), inclusive em resultados somente
  leitura. `Ctrl+V` lê o clipboard do sistema (`area:lerTexto` → `clipboard` no
  processo principal) e cola uma célula ou um bloco TSV a partir da célula
  ativa; linhas além do fim viram linhas novas e colunas fora da tabela são
  ignoradas. O parser TSV fica em `shared/grade-colar.ts`.
- **Teclado na grade**: cada célula tem `data-celula="posicao:coluna"` e
  `focarCelula` centraliza o foco (rolando via `virtual.scrollToIndex` quando a
  linha ainda não foi renderizada). Setas movem uma célula; `Home`/`End` vão à
  primeira/última coluna; `Ctrl+Home`/`Ctrl+End` ao primeiro/último registro;
  `PageUp`/`PageDown` pulam uma tela; `Tab`/`Shift+Tab` percorrem a grade (e
  saem dela nas pontas, sem prender o foco); `Enter`/`F2`/digitar inicia a
  edição; `Ctrl+C` copia e `Ctrl+V` cola a célula ativa. Em tabela editável,
  `↓` em qualquer coluna da última linha (inclusive editando) ou `Tab` após a
  última célula cria uma nova linha no fim e foca a célula (mesma coluna no `↓`,
  primeira coluna editável no `Tab`); linha nova ainda vazia não gera outra
  (`podeCriarNovaLinhaApos`). Em edição, `↑`/`↓` confirmam e vão para a célula
  de cima/baixo; clicar de novo dentro da célula em edição mantém o input e
  posiciona o cursor (não confirma nem sai).
- **Ordenação da grade**: o título de cada coluna é um botão que alterna
  ascendente → descendente → sem ordenação (`ordenacao` em `GradeResultado`).
  A ordenação é só de exibição: `ordem` reordena as referências existentes e
  mantém as linhas novas no fim; uma nova consulta/recarga limpa a ordenação e
  a seleção. `NULL` fica no fim nos dois sentidos; a exportação de todas as
  linhas segue a ordem exibida.
- **Teclado na árvore**: `↑`/`↓` percorrem os nós visíveis; `→` expande/entra no
  primeiro filho; `←` recolhe ou sobe para o pai. Os nós usam `data-arvore`,
  `data-arvore-pai` e `data-arvore-toggle`; grupos têm seleção própria. Colunas,
  índices e triggers também são nós selecionáveis (estado separado
  `detalheSelecionado`), então as setas entram nas seções; a busca de Columns
  filtra por nome/tipo e `↑`/`↓` no campo levam ao cabeçalho ou à primeira
  coluna **quando o cursor está no início/fim** do texto; no meio da palavra as
  setas movem o cursor. Os filtros de cada grupo seguem a mesma regra: `↓` no
  fim seleciona o primeiro objeto visível do grupo e `↑` no início volta ao
  cabeçalho do grupo. No filtro de bancos, `↓` no fim foca o primeiro banco.
  Digitar caracteres com o foco na árvore **não** filtra nada (comportamento
  removido): para filtrar bancos, usar o campo de filtro de bancos; para um
  grupo/tabela, `Ctrl+F` (abaixo).
  **Enter** no nó `objeto:*` faz o mesmo que o duplo clique: tabela/view chama
  `aoAbrirTabela`; rotina/trigger/evento chama `aoAbrirDefinicao`. `F6`
  edita o nó focado: tabela abre o designer, índice abre o designer na aba
  Índices (ou Colunas, se PRIMARY), e rotina/trigger/evento abre a aba de edição
  com DROP/CREATE. A resolução usa `data-arvore` do nó focado, sem depender do
  estado assíncrono do `onFocus`. `Ctrl+F`
  foca a busca do nó focado por `focarBuscaDoNo` (lê o `data-arvore`):
  `focarFiltroColunasDe` para coluna ou tabela/view aberta (abre Columns),
  `focarFiltroGrupo` para os demais objetos/grupos (abre o grupo e foca o input
  `data-filtro-grupo`) e `focarFiltroPrincipal` no nó do banco ou fora da
  árvore. Índices/triggers de tabela caem no filtro do grupo Tables. Se o foco
  já está num input de busca, só seleciona o texto. `Ctrl+C` no nó focado copia
  o nome (banco, objeto, coluna, índice ou trigger). **Duplo clique** num nó
  com nome (banco inclusive) copia o nome para o clipboard
  (`areaTransferencia.escreverTexto`) e insere no editor da aba ativa
  (`aoInserirNoEditor` → `editorAtivoRef`/`inserir` do `EditorSQL`; sem editor
  montado, `abrirSqlDoHistorico` abre consulta nova); abrir dados/definição
  segue no **Enter**. `Delete`/`Backspace`
  abre o `DialogoExcluirObjeto` para o nó focado (banco, tabela, view, rotina,
  trigger, evento ou índice; banco executa `DROP DATABASE` e atualiza a lista de
  bancos): o diálogo mostra o SQL de `comandoExclusao`
  (`shared/exclusao-arvore.ts`), avisa que a ação é irreversível e exige digitar
  o nome do objeto para habilitar **Excluir permanentemente**. A exclusão passa
  por `consulta.executar`, invalida o cache do esquema e publica uma
  `RevisaoArvore`. Objetos de `mysql`, `sys`, `information_schema` e
  `performance_schema` ficam protegidos: o item e o atalho não abrem o diálogo
  (`schemaDoSistema` em `shared/exclusao-arvore.ts`, com dica no menu). O mesmo
  comando aparece no menu de contexto, que alinha os atalhos à direita
  (`Enter`, `F6`, `Ctrl+C`, `Del`).
- **Senha opcional**: o formulário aceita senha vazia em perfil novo
  (servidor local sem senha, comum em dev/teste — grava sem
  `senhaCifrada` e conecta direto; validado contra o MySQL 5.5
  descartável na 3309). `Perfil.salvarSenha` (padrão `true`). Com `false`, o
  `perfis.ts` não grava `senhaCifrada`; a senha fica em `senhasSessao` (memória
  do processo principal) e `temSenha` continua verdadeiro nessa execução. Ao
  reabrir, `precisaSenha` dispara o `DialogoSenha`; o diálogo pode salvar a
  senha. A restauração de workspace marca a conexão como fechada até o usuário
  reconectar.
- **Produção (proteção)**: `Perfil.producao` (checkbox no formulário) marca
  conexões de cliente/produção: `PainelConexao` mostra faixa de alerta
  (`bg-erro/10`, nome da conexão) no topo das abas de consulta e selo `PROD`
  na `TelaConexoes`; `executarAba` intercepta `instrucaoDestrutiva`
  (`shared/sql.ts`: TRUNCATE/DROP/DELETE/UPDATE sem WHERE/ALTER com DROP,
  strings/comentários mascarados; entende `DELIMITER` pelo `DivisorSql`,
  comentários executáveis `/*!...*/`/`/*M!...*/` e `BEGIN;`/`BEGIN WORK;` como
  transação, não bloco procedural) e abre `DialogoConfirmarPerigoso` antes de
  executar (reexecução pós-edição da grade, `registrar=false`, não passa pelo
  gate). O gate é **por execução**: instrução sob o cursor confirma só ela;
  seleção/script inteiro confirma uma vez só, com a lista das destrutivas do
  lote (`instrucoesDestrutivas`) no diálogo. Cor da bolinha continua livre e independente do selo.
- **Metadados**: `sessoes.obterMeta` mantém um pool separado (4 conexões) para
  `information_schema`; `metadados.listarObjetos` usa `SHOW FULL TABLES`,
  cache de 60 s, deduplicação de requisições em voo e prefetch
  (`schema:prefetch`) das bases ativa/abas. Rotinas/eventos/triggers vêm de
  `listarComplementos` e os contadores de linhas de `contagensTabelas`
  (`information_schema.TABLES.TABLE_ROWS` + `ENGINE`, ambos com cache próprio;
  InnoDB é estimativa e vem marcado `exata: false` — a árvore mostra `≈` e
  clicar no número roda `COUNT(*)` exato sob demanda via `consulta.executar`,
  marcando `linhasExatas` no `ObjetoBanco`).
  Em `listarComplementos`, falha de `ROUTINES`/`EVENTS`/`SHOW TRIGGERS` é
  isolada por consulta: uma tabela de sistema quebrada ou falta de permissão não
  pode esconder os outros grupos. A árvore mescla complementos por
  `objetosRef` e substitui os tipos complementares a cada recarga, para o
  contador acompanhar criação/remoção de trigger/rotina.
  Os contadores só são pedidos quando o grupo Tables está aberto (o `carregar`
  usa `gruposAbertosRef`); abrir a base não dispara a consulta de contagens. O
  `SHOW TABLE STATUS` ficou restrito ao designer, que precisa de colunas extras. `forcar=true` (revisão de DDL) ignora os caches. `metadados.invalidarObjetos(perfilId)` (IPC
  `schema:invalidar`) descarta o cache da conexão; o botão **Recarregar
  metadados** da árvore (`ArvoreObjetos`) limpa detalhes locais, invalida o
  cache e força a recarga das bases abertas. `conectarPerfil` incrementa
  `revisaoMetadados[conexaoId]` e limpa `esquemas` daquela conexão, então
  reconectar com outro usuário atualiza a árvore e o autocomplete. Triggers vêm
  de `SHOW TRIGGERS` (mais rápido que
  `information_schema.TRIGGERS` em bases grandes), tanto na lista quanto nos
  detalhes da tabela. A lista de eventos traz `STATUS` de
  `information_schema.EVENTS` (coluna extra do UNION).
- **Eventos na árvore**: `ArvoreObjetos` colore o nome/ícone do evento de verde
  quando `STATUS` começa com `ENABLED` e de vermelho nos demais estados
  (`DISABLED`, `SLAVESIDE_DISABLED`), com um ponto da mesma cor e o status no
  tooltip. O cabeçalho do grupo **Events** mostra o `event_scheduler` global
  (`@@global.event_scheduler`: ON/OFF/DISABLED) em um badge com tooltip; ao
  expandir, a linha `event_scheduler: <estado>`. A leitura usa
  `schema:eventScheduler` → `metadados.estadoEventScheduler` (pool de metadados)
  e é refeita ao abrir o grupo, na revisão de metadados e quando
  `shared/sql.ts:alteraEventScheduler` detecta um `SET GLOBAL|PERSIST
  event_scheduler` executado com sucesso (`revisaoEventScheduler` no `App`).
  Também é relida ao voltar o foco/visibilidade da janela
  (`INTERVALO_SCHEDULER_MS`, 5 s), cobrindo mudanças feitas por outro cliente;
  é uma consulta de uma linha, sem tabelas. O STATUS por evento é independente
  do scheduler global; o estado da thread no `SHOW PROCESSLIST` (“Waiting for
  next activation”) não é exibido.
- **Charset da conexão**: a conexão principal começa em `utf8` e tenta
  `SET NAMES utf8mb4`; se o servidor não suportar (MySQL 5.1), fica em `utf8`.
  O pool de metadados e as conexões de aba usam o charset detectado
  (`Sessao.charset`). Dumps gravam `SET NAMES <charset da sessão>` e o designer
  usa o charset da conexão como padrão de tabela nova.
- **Fechamento de túnel SSH**: `TunelSsh.fechar()` desconecta os clientes
  ssh2 **antes** de derrubar os servidores locais (final → jump) — a ordem
  inversa fazia o canal finalizar pacote com o zlib já encerrado e o ssh2
  lançar `Invalid Zlib instance` sem captura (diálogo de erro do processo
  principal). `canal.destroy()` é protegido e o `index.ts` filtra só esse
  erro (`ehErroZlibSsh2` em `shared/erros-ssh.ts`). No `conectar()` do
  `ssh.ts`, a falha de autenticação rejeita a promise **antes** de destruir
  o cliente (o destroy pode lançar do mesmo finalize do zlib; antes, o
  reject nunca rodava e a lista de conexões ficava em "conectando" para
  sempre com credencial errada no jump) e o `forwardOut` do jump tem
  timeout de 20 s (`error.sshForwardTimeout`).
- **Compressão de protocolo**: `opcoesDeConexao` liga `compress: true` do
  mysql2 em host **remoto** (loopback e host de túnel ficam sem, porque a
  compressão só gasta CPU localmente — medido 187 ms × 416 ms em 100k
  linhas), e o túnel SSH negocia zlib (`zlib@openssh.com`/`zlib`). Num dump
  remoto real isso deu ~5× (27,5 → 146 linhas/s).
- **Hosts**: `perfis.salvar`/`listarPublicos` e `opcoesDeConexao` removem bytes
  nulos e espaços das pontas do host/usuário/banco (IPs colados de túneis podem
  vir com `\0`). Perfis com `ssh` usam o túnel de `db/ssh.ts`.
- **Login MySQL 8 sem TLS**: `opcoesDeConexao` envia
  `allowPublicKeyRetrieval: true` para o `mysql2` conseguir pedir a chave RSA
  do servidor quando a conta usa o plugin padrão `caching_sha2_password` (sem
  isso contas novas não conectam em servidores sem TLS e o erro é
  `PROTOCOL_CONNECTION_LOST`).
- **Senha antiga**: `Perfil.senhaAntiga` liga `authPlugins` com
  `mysql_old_password` e o plugin vazio (`''`) em `db/auth-old-password.ts`;
  `insecureAuth` também é enviado. O switch legado (MySQL 5.0/5.1) responde o
  scramble de 8 bytes **com terminador nulo** (o servidor exige 9 bytes); o
  switch com plugin explícito responde só os 8 bytes. O servidor precisa
  permitir o método antigo (`secure_auth=0`).
- **Edição inline de ENUM/SET**: `EditorOpcoesCelula.tsx` (portal
  `z-[130]`, `data-editor-opcoes`/`-menu`/`-opcao`/`-aplicar`, sem `<select>`
  nativo) substitui o input na célula quando `opcoesDaColuna` (via
  `analisarTipoOpcoes` de `shared/opcoes-enum.ts`, que trata vírgula,
  parênteses, `''`/barra e devolve os valores do `COLUMN_TYPE`) encontra
  `enum`/`set`. ENUM: menu já aberto (busca focada; Enter/F2/duplo clique
  destaca o valor atual; digitar uma letra na célula abre com
  `buscaInicialOpcoes` filtrando; setas navegam; Enter/clique escolhe e
  confirma pela célula; `NULL` aparece se `colunaPermiteNull`; Esc/clique fora
  cancela). SET: checkboxes (`alternarOpcaoSet`/`valorSetParaLista` mantêm a
  ordem de declaração e preservam membros desconhecidos), Enter alterna o item
  destacado, Aplicar/Ctrl+Enter/Tab/clique fora confirma o rascunho, Esc
  cancela; NULL anulável e conjunto vazio como `(vazio)`. Tab/Shift+Tab usam
  `concluirEdicaoComValor`/`aoNavegar` para confirmar e focar a célula vizinha;
  o valor entra nas pendências normais de `definirValor` (Salvar/prévia de
  lotes). Testes em `tests/opcoes-enum.test.ts` e E2E real em MariaDB 11.
- **Edição inline**: `src/main/db/edicao.ts` lê a tabela via
  `information_schema`, monta `UPDATE`/`INSERT`/`DELETE` por chave primária e
  aplica tudo numa transação (`edicao:*`). A grade só habilita a edição quando a
  tabela tem PK e todas as colunas dela estão no resultado; `detectarTabelasConsulta`
  em `src/shared/sql.ts` lista as tabelas de `FROM`/`JOIN` e alimenta o seletor
  (`F9` sempre entra em somente leitura). `F8` executa igual e liga
  `edicaoAutomatica`, que seleciona a primeira tabela da consulta; abrir tabela
  pela árvore também liga essa flag. Edições ficam pendentes até o botão Salvar;
  cancelar ou trocar de tabela não pedem confirmação, e só a prévia de lotes com
  mais de uma linha (`edicao:previa`) interrompe o salvamento. Ao abrir o input
  por digitação na célula, `digitouParaEditar` evita o `select()` do `onFocus`
  e deixa o caret no fim do primeiro caractere (F2/Enter/duplo clique continuam
  selecionando o valor). Colunas
  TEXT/BLOB/JSON abrem o `DialogoConteudoCelula` em vez do input de uma
  linha (Enter/F2/digitar ou *Ver conteúdo…* do menu): texto multilinha é
  editável com Ctrl+Enter para confirmar; BLOB com texto UTF-8 legível abre como editor de texto
  (`hexParaTextoLegivel` em `shared/hex-dump.ts` — a decisão é pelo
  conteúdo, não só pelo tipo da coluna); binário de verdade é somente
  leitura em dump hexadecimal com o hex completo buscado por
  `edicao:valorCelula` (pela PK quando ela está no resultado; sem PK —
  ex.: `SELECT foto FROM sef` — localiza pelo prefixo da prévia de 24
  bytes) — a grade só guarda prévia de
  24 bytes dos binários — e a célula BLOB binária exibe o placeholder
  `(Binary/Image)`/`(Binary)` (como no SQLyog) em vez dos bytes crus, com o
  tamanho real ao lado — para caber na prévia de 24 bytes, o processo
  principal sufixa o total como `…[total]` (`tamanhoDoPreviewBinario`). Janelas modais seguem dois
  tamanhos: leitura/conteúdo (`DialogoAtualizacao`, `DialogoConteudoCelula`)
  em `max-h-[min(90vh,860px)] w-full max-w-4xl` e o `DialogoNovidades` no
  tamanho das telas grandes (`h-[90vh] w-full max-w-5xl`)
  (o de conteúdo com altura fixa `h-[min(90vh,860px)]` e abas
  **Imagem/Texto** quando o BLOB é imagem) e formulários grandes
  (dump/cópia/importar/ajuda) em `h-[90vh] max-w-5xl`; as
  telas de configurações, importar SQL (.sql) e CSV/TSV, listas de
  conexões e favoritos, cadastro de conexões, cadastro de favoritos
  (`DialogoFavorito`) e copiar banco usam exatamente o tamanho do Dump
  (`h-[90vh] w-full max-w-5xl` — 90% da altura da janela principal); o
  designer mantém o tamanho fixo próprio documentado. O menu de contexto da grade tem **Definir como
  NULL** (respeita o `nulo` da estrutura quando conhecida).
  Lotes com mais de uma linha passam por `edicao:previa`, que devolve o SQL
  legível e o `EXPLAIN`; a interface mostra um diálogo de confirmação antes de
  gravar. Se uma operação retorna `warningStatus`, `edicao.aplicar` roda
  `SHOW WARNINGS` e devolve `ResultadoEdicao.avisos`; o `App` mostra um toast
  âmbar clicável (`Aviso.detalhes`) com as mensagens completas, em vez de um
  sucesso silencioso.
- **Duplicar linha**: a cópia entra na grade logo abaixo da linha de origem
  (`LinhaNova.apos`), com os valores copiados e auto-incremento vazio
  (`(Auto)`); colunas de índices únicos (inclusive compostos, via
  `information_schema.STATISTICS`) ganham destaque âmbar; só é gravada ao
  salvar.
- **Designer de tabelas**: `db/designer.ts` lê colunas/índices/FKs/opções com
  `SHOW FULL FIELDS`, `SHOW KEYS` e `SHOW TABLE STATUS` (mais rápidos que
  `information_schema`) em paralelo no pool de metadados; as FKs usam
  `KEY_COLUMN_USAGE` + `REFERENTIAL_CONSTRAINTS` separadas, sem o JOIN que é
  lento em alguns servidores. O esquema completo da base só é carregado ao
  abrir a aba de chaves estrangeiras. O diálogo mantém
  tamanho fixo (`h-[min(94vh,760px)]` × `w-[min(96vw,72rem)]`) ao trocar de aba.
  `shared/designer-sql.ts` valida e gera CREATE/ALTER (comparando original e
  novo, com CHANGE em renomeações e `FIRST`/`AFTER` quando a ordem das
  colunas muda — só nas que mudam de predecessor, inclusive `ADD COLUMN`
  no meio). A aba Colunas reordena por **arraste** (alça à esquerda,
  `data-alca-coluna`), pelos botões **↑/↓** à direita (ao lado da lixeira)
  e por **Ordenar A–Z**. Coluna nova começa sem nome/tipo e trocar o tipo
  zera o parâmetro (só reescolher o mesmo tipo o preserva); o placeholder do
  default é `NULL`. Índices usam `IndiceDesign.partes`
  (`ParteIndice`: coluna + `prefixo` opcional ou `expressao`) e viram
  `` `col`(50) `` / `((lower(col)))` no DDL; `main/db/designer.ts` lê `Sub_part`
  e `Expression` do `SHOW KEYS`. A validação bloqueia prefixo em coluna não
  textual e expressão fora de MySQL 8.0.13+ (`suportaIndiceExpressao`; MariaDB
  não aceita a sintaxe — orienta coluna gerada). `validarTipo` aceita a largura
  de exibição legada de inteiros (`INT(11)`) para não travar tabelas antigas.
  Tabela nova usa o charset da sessão (`utf8` no 5.1, `utf8mb4` nos demais) e o
  seletor de charset inclui `utf8`. O diálogo tem abas Colunas/Índices/FKs/
  Opções/SQL e aplica via `consulta.executar`, atualizando a árvore. A aba
  O tipo da coluna usa `select` (tipos do servidor, com `unsigned` para
  numéricos) + editor específico por tipo, validado antes de aplicar
  (`shared/designer-tipo.ts`: `separarTipo`, `separarInfoColuna`, `montarTipo`,
  `validarTipo`, `tiposDisponiveis`, `separarValoresEnum`,
  `montarParametroEnum`): `enum`/`set` abrem um editor de valores em modal
  (lista com adicionar/substituir/remover/reordenar, `Esc` fecha só ele e não
  o designer; `data-editor-valores`/`data-enum-*`), `decimal`/`float`/`double`
  mostram precisão e escala separadas, `char`/`varchar`/`binary`/`varbinary`
  tamanho, `bit` bits (1–64), `time`/`datetime`/`timestamp` segundos
  fracionários (0–6, lidos de `COLUMN_TYPE` em `separarInfoColuna`); tipos
  sem parâmetro não mostram campo extra. O seletor de tipo e o editor de
  parâmetro ficam em colunas fixas (`grid-cols-[9rem_minmax(0,1fr)]`) para
  alinhar todas as linhas. Todo select do app usa o dropdown próprio
  `SeletorPesquisavel` (`SeletorPesquisavel.tsx`: `data-seletor-pesquisavel`,
  `-botao`, `-busca`, `-opcao`, menu em portal), com busca focada ao abrir,
  filtro sem acento e ↑/↓/Enter; `Esc` é capturado uma vez em `window` antes
  dos diálogos e fecha só o menu aberto — nada de `<select>` nativo (o popup
  no Electron/Linux podia fechar sozinho ao clicar no meio do campo).
  Placeholders são globais em `index.css` (itálico e contraste reduzido).
  O trio base/parâmetro/modificador vem do
  `information_schema.COLUMNS` (`DATA_TYPE` + tamanho/precisão/escala), não de
  parsear `SHOW FULL FIELDS.Type`; `tipo` continua canônico para o DDL. Colunas filtra por nome/tipo/comentário (`filtroColunas`), mantém visível a
  linha em foco durante a edição (`indiceFocado`) e preserva o índice original
  para editar/remover a coluna certa; `Ctrl+F` foca a busca e adicionar coluna
  limpa o filtro.
- **Importar CSV/TSV**: `src/shared/csv.ts` (parser incremental com aspas,
  `""`, CRLF e quebra de linha no campo; `detectarDelimitador`, heurística de
  cabeçalho, `inferirTipo` e `normalizarValor` — números `1.234,56` e datas
  `dd/mm/aaaa` viram o formato do MySQL). `main/importar/csv.ts` usa conexão
  dedicada (`importar-csv-*`, `KILL QUERY` no cancelar), cria a tabela quando
  não existe (tipos inferidos da amostra ou tudo `TEXT`), casa colunas pelo
  nome do cabeçalho, opcionalmente `TRUNCATE`, e insere em lote dimensionado
  por `shared/lote-insercao.ts`. No modo tolerante, um lote recusado é
  reenviado linha a linha para isolar os erros. IPC `importar:escolherArquivoCsv`,
  `importar:previaCsv`, `importar:csv` e `importar:cancelarCsv`, progresso em
  `importar:csv-progresso`. O botão de importar da `BarraSuperior` abre um menu
  (**SQL script** × **CSV/TSV file**); `DialogoImportarCsv` mostra prévia,
  separador detectado, codificação (UTF-8/Latin-1), cabeçalho, vazio = NULL,
  tipos, truncar e parar no erro, com ETA por bytes. E2E manual: importação de
  3 linhas com vírgula em campo citado, quebra de linha, aspas duplicadas,
  data brasileira e vazio→NULL.
- **Importar SQL**: `src/main/importar/divisor.ts` divide o arquivo em comandos
  respeitando strings, comentários e `DELIMITER`; `importar/sql.ts` lê em
  streaming, executa comando a comando e envia `importar:progresso`. Opção de
  parar no primeiro erro; `importar:cancelar` usa `sessoes.cancelar`. O
  diálogo `DialogoImportarSql` escolhe arquivo/conexão/banco; ao escolher
  o arquivo, o main lê o primeiro 1 MiB (`analisarInicioDoArquivo` →
  `analisarDumpSql` em `shared/sql.ts`) e a tela explica bancos de
  USE/CREATE/DROP detectados, qualificados, charset e versão de origem.
  Banco selecionado (inclusive **Novo banco…**, criado sob demanda no
  `ER_BAD_DB_ERROR`) **vence**: `tipoComandoBanco` faz o executor ignorar
  USE/CREATE/DROP DATABASE do arquivo e qualificadores
  `` `banco_do_arquivo`.`tabela` `` são reescritos para o destino
  (`reescreverBancoQualificado` sobre a máscara de strings/comentários);
  sem seleção, o script manda. O USE detectado existente é pré-selecionado.
- **Barra superior**: além de conexões/favoritos/executar, tem **criar banco**,
  **backup**, **importar** e **copiar**, atuando na conexão/banco ativo. Backup
  e cópia exigem sessão aberta (`podeGerenciar`) e banco selecionado
  (`temBanco`), então ficam desabilitados quando a conexão cai. O botão `?`
  (`CircleHelp`) abre a ajuda.
- **Ajuda**: `DialogoAjuda` usa uma **sidebar** com os grupos de atalhos
  (Geral, Editor SQL, Árvore, Debug, Grade) e a seção **Telas** (início,
  conexões, favoritos, configurações, árvore, editor, grade, designer,
  importar, backup, debugger, tema e histórico), **ordenados alfabeticamente
  pelo título traduzido** com `localeCompare` (`sensitivity: 'base'`), assim
  como os atalhos de cada grupo e os resultados da busca. Cada tela tem **Como
  funciona** e **Caso de uso**; a busca filtra atalhos e telas. Abre pelo botão `?` da
  `BarraSuperior` já na tela atual, pelo botão `?` de Conexões/Favoritos/
  Configurações, pelo `?` do debugger e pelo `F1` global (alterna); `Esc`/fundo
  fecham. A tela fica em `z-[75]` para abrir sobre Configurações/editor de tema.
- **Dump/backup**: `src/main/dump/banco.ts` gera `.sql` do banco com streaming
  (`conexao.connection.query().stream()`), escolha por objeto, modo
  estrutura/dados/ambos, DROP, INSERT linha/bulk, FK checks, `DEFINER`, BLOB
  HEX e `max_allowed_packet` (SET GLOBAL + restauração). `dump/sql.ts` concentra
  identificadores, valores, INSERTs, DROP e DELIMITER; rotinas/triggers/eventos
  usam DELIMITER e triggers vêm depois dos dados. A lista de objetos dos
  diálogos de dump **e cópia** é única (`renderer/src/lib/objetos-dump.ts`:
  `useListaObjetosDump` une `listarObjetos` (tabelas/views) com
  `listarComplementos` (rotinas/funções/triggers/eventos) e deduplica por
  `tipo:nome`); `exportarBanco` e a cópia (`dump/copiar.ts`) filtram a
  seleção sobre essa mesma união no processo principal. **Nunca use `ORDER BY`
  na leitura dos dados**: num
  servidor real remoto o filesort pela PK atrasou 111 s para as primeiras
  2.000 linhas; a leitura é `SELECT *` em streaming (como o SQLyog). O dump
  e a cópia rodam numa **conexão dedicada** (`dump-*`/`copia-*` via
  `conexaoDaAba`), não na sessão principal, e `dump:cancelar`/`copiar:cancelar`
  marcam a flag e emitem `KILL QUERY` na thread da operação (pool de
  metadados), então o cancelamento é imediato e não derruba a sessão. As
  linhas chegam como array (`rowsAsArray`), o arquivo é escrito em blocos
  (buffer de 1 MB, descarga por tamanho ou a cada 5 s) e o progresso é
  emitido a cada 500 ms com linhas e MB. Diagnóstico opcional:
  `OHMY_DUMP_DEBUG=1` loga taxa por tabela. A grade exporta
  CSV/XLSX/XML/TXT/SQL; o SQL vira `INSERTs` com estrutura opcional
  (`exportar/insercoes.ts`).
- **Copiar banco**: `src/main/dump/copiar.ts` copia objetos entre as sessões de
  duas conexões abertas (ou duas bases na mesma conexão), criando o banco de
  destino se necessário. Origem e destino rodam em **conexões dedicadas**
  (`copia-*`/`copia-destino-*`): a sessão principal nunca é usada como destino
  (antes, um `INSERT` maior que o `max_allowed_packet` derrubava a conexão do
  usuário) e cancelar emite `KILL QUERY` nas duas. O lote em bulk é
  dimensionado por `shared/lote-insercao.ts` a partir do
  `@@max_allowed_packet` do destino, contando a expansão do protocolo (Buffer
  vai em hex, ~2×; texto em utf8mb4) — passar do limite faz o servidor
  **encerrar a conexão**, não só recusar o INSERT. Estrutura via `SHOW CREATE`
  (com reescrita do banco nas views/rotinas/triggers e `DEFINER` opcional),
  dados em streaming com INSERT em lote/linha, triggers por último,
  progresso/cancelamento. O diálogo
  `DialogoCopiarBanco` reutiliza a árvore com filtro e check/uncheck all; o
  banco de destino é um `<select>` dos bancos existentes com a opção “Novo
  banco…”, que mostra um input para o nome.
- **Exportação**: `src/main/exportar/grade.ts` gera CSV (BOM + `;`), TXT (TSV),
  XML e XLSX (SheetJS `xlsx`). IPC `exportar:grade`; a grade envia as linhas já
  carregadas — todas ou só as marcadas pelos checkboxes.
- **Seleção na grade**: a linha da célula ativa (clique, setas ou foco) ganha a
  cor `bg-selecao` do tema — distinta das marcadas (`bg-marca/15`) — sem apagar
  o anel `ring-marca` da célula; o destaque deriva de `celula.posicao` em
  `GradeResultado`, então acompanha a navegação por teclado. Em grade somente
  leitura (`!podeEditar`), o duplo clique numa célula insere o conteúdo (NULL
  vira `NULL`) na posição do cursor do editor via `aoInserirNoEditor` (mesmo
  `inserirTextoNoEditor` da árvore); na grade editável o duplo clique continua
  chamando `iniciarEdicao`. Com linhas marcadas, o rodapé mostra **Copy** (TSV com
  cabeçalho e CRLF para o clipboard, mesmo formato do TXT) e **Compare**
  (`DialogoCompararLinhas`), que destaca os campos com valores diferentes entre
  as linhas selecionadas. Ambos usam os valores atuais, incluindo edições
  pendentes e linhas novas.
- **Exibição do resultado (grade × texto)**: `AbaConsulta.modoResultado`
  (`grade` padrão, `texto`) controla o alternador **Grade/Texto**
  (`AlternarModoResultado`, `data-modo-resultado`) no **início do rodapé** do
  resultado; no texto, **Copiar texto** ocupa a ponta direita (posição do
  Exportar na grade) e a barra do topo volta a existir só para múltiplos result
  sets. Em texto,
  `ResultadoTexto` mostra o result set como TSV (cabeçalho + linhas, sem
  quebra) e, para `SHOW CREATE …` (`ehDefinicao` em `shared/sql.ts`), mostra a
  coluna `Create …` em parágrafo rolável, com **Copiar texto** (clipboard do
  processo principal). `executarAba` define `texto` automaticamente para
  definições e mantém a escolha da aba nas demais execuções. A grade fica
  desmontada no modo texto, então o botão **Texto** desabilita com edições
  pendentes (o próprio `GradeResultado` desabilita o botão). Os dois modos
  têm menu de contexto (`MenuContexto`): grade (copiar célula — a do botão
  direito vira a ativa via `menuContexto.posicao/coluna` e é copiada pela
  área de transferência do processo principal, copiar linhas
  selecionadas, selecionar todas,
  expandir/recolher) e texto (copiar seleção/tudo, selecionar tudo,
  expandir/recolher). No texto, `Ctrl+A` é interceptado só quando a
  âncora/foco está dentro do `<pre>` (`corpoRef`) e seleciona só ele; o
  rodapé dos dois modos é `select-none` e o duplo clique limpa a seleção
  antes de alternar a tela cheia.
- **Paginação do resultado**: `AbaConsulta.paginacao` (`pagina`, `tamanho`,
  `temProxima`) liga o checkbox **Páginas** no rodapé. `executarAba` reescreve o
  SQL com `adicionarPaginacao` (LIMIT `tamanho + 1` OFFSET da página, mesmos
  critérios de segurança de `adicionarLimite` — SELECT único, sem `INTO`,
  `FOR UPDATE`, `PROCEDURE` ou `LIMIT` próprio) e corta a linha extra no
  renderer, marcando `temProxima`; `sqlResultado` continua sendo o SQL original,
  então recarga/troca de página reaplicam o `LIMIT`. `reexecutarComPaginacao`
  atende recarga, setas, tamanho de página e ligar/desligar; `F9` novo volta à
  página 1. O rodapé mostra `‹ Página N ›` (`data-pagina`) e o campo de linhas
  vira **Linhas/página**; sem `ORDER BY` a ordem entre páginas pode variar.
- **Grade em tela cheia**: `PainelConexao.resultadoExpandido` espelha o
  editor: a área de resultados vira `fixed inset-0` (z-40) e esconde editor,
  rodapé do editor e resizer. O botão no rodapé da grade/texto e o duplo clique
  no espaço vazio da barra de status chamam `alternarResultadoExpandido`
  (`data-resultado-expandido`/`data-resultado-expandir`). Ligar um recolhe o
  outro e vice-versa.
- **SQL do resultado**: `AbaConsulta.sqlResultado` guarda o SQL executado; o
  editor envia também `inicio`/`fim` da seleção ou da instrução do cursor. A
  linha do editor (`sqlLinha`) é calculada na execução. A `BarraEdicao` mostra
  `L<n>` + prévia (quebras viram espaço, com `truncate` e tooltip completo);
  duplo clique chama `EditorSQLHandle.selecionar` só se o intervalo ainda
  coincidir com o SQL. Ao lado do `L<n>`, o botão de reload
  (`sqlIndicator.reload`) chama `reexecutarResultado`, que reexecuta
  `aba.sqlResultado` com o limite/banco da execução original e atualiza só o
  resultado, preservando `sqlLinha`/`sqlInicio`/`sqlFim` e `edicaoAutomatica`.
  O botão fica desabilitado enquanto a consulta está executando.
- **Árvore após DDL**: ao executar instruções com `CREATE`/`DROP`/`ALTER`/
  `RENAME`, o `App` publica uma `RevisaoArvore` (perfil, banco, tipo); a
  `ArvoreObjetos` recarrega o banco e abre o grupo. O banco sai de
  `bancoDoDdl` (nome qualificado ou o do próprio
  `CREATE`/`DROP DATABASE`) ou do contexto da aba. O cache de
  `EsquemaCompletacao` daquele banco é invalidado. `CREATE`/`DROP
  DATABASE` também relê a lista de bancos da conexão (seleção limpa se
  sumiu) e a `ArvoreObjetos` poda o estado local de bancos fora da lista
  — o 1049 (`Unknown database`) poda em silêncio em vez de grudar o erro.
- **Scripts .sql seguros**: toda execução com DDL (arquivo aberto, script
  colado no editor ou aba de edição de objeto) usa
  `consulta:executarScriptSeguro` → `consulta.executarScriptSeguro`. A função
  divide o arquivo com `DivisorSql` quando há `DELIMITER` ou, sem a diretiva,
  com `dividirDeclaracoes` (que entende `BEGIN...END`); faz pré-voo dos
  `DROP`/`CREATE` de trigger/procedure/function/event/view usando o banco da
  aba/`USE` e nomes qualificados, guarda `SHOW CREATE` dos existentes, executa
  comando a comando e, em caso de erro, remove objetos novos e recria os
  originais. Tabelas/colunas e dados não são restaurados.
- **Edição de objeto**: `abrirEdicao` abre uma aba com `DROP` + `CREATE`, mas
  **não guarda a definição original na aba**. A execução segue o mesmo caminho
  seguro acima; o pré-voo lê o alvo real de cada `DROP`/`CREATE` (inclusive um
  `banco.nome` diferente do banco da aba), então a recuperação usa o objeto que
  foi realmente removido. No restore, `shared/restauracao-script.ts` faz `USE`
  no schema do alvo antes do `CREATE`, porque o `SHOW CREATE` devolve o nome
  sem schema; ao final a conexão volta ao banco de contexto da aba. Isso cobre
  o caso de o usuário trocar o banco apenas no `DROP`: a referência antiga da
  aba não é usada. DDL tem commit implícito, então é recuperação compensatória,
  não transação; se o `SHOW CREATE` não estiver disponível ou a recriação
  falhar, o erro lista os backups possíveis.
- **Árvore**: o objeto clicado fica destacado (`objetoSelecionado`); o filtro
  do topo (`filtro`) filtra **apenas bancos** (`tree.filterDatabases`). Cada
  banco aberto tem também um filtro de **objetos** entre o nome do banco e os
  grupos (`filtrosObjetosBanco`/`data-filtro-objetos-banco`, `tree.filter`) que
  filtra todos os grupos daquele banco de uma vez e expande automaticamente os
  grupos com correspondências (efeito sobre `filtrosObjetosBanco`/`objetos`); ele combina com o filtro de
  cada grupo — **Tables**, **Views**, **Procedures**, **Functions**,
  **Triggers** e **Events** — (`filtrosGrupos`/`data-filtro-grupo`) por nome,
  com contador `visíveis/total`, limpeza pelo X/`Esc` e mensagem quando nada
  casa. No filtro de objetos do banco, `↑`/`↓` no início/fim navegam para o nó
  do banco / primeiro grupo. O carregamento de objetos, complementos e contadores em segundo
  plano mostra um spinner no cabeçalho de cada grupo
  (`carregando`/`carregandoContagens`/`carregandoComplementos`). Selecionar
  tabela/índice/trigger preserva foco e filtros; o filtro
  de bancos é limpo pelo X/`Esc` ou ao trocar de banco. Expandir a tabela mostra
  Columns/Indexes/Triggers via `schema:detalhes`
  (`metadados.detalhesTabela`), em cache limpo na revisão da árvore. As linhas
  de colunas/índices/triggers têm seleção visual própria e navegação por setas;
  Columns aceita filtro por nome ou tipo. As seções
  vêm recolhidas por padrão e só renderizam o conteúdo quando abertas. O grupo
  Triggers oferece **Create Trigger** pelo botão `+` ou menu de contexto, com
  scaffold de `modeloTriggerTabela` já vinculado à tabela (formato
  `CREATE ... TRIGGER ...` sem aspas/crases: banco/tabela preenchidos, nome
  `<tabela>_EVENT_ACTION`, placeholder `BEFORE/AFTER INSERT/UPDATE/DELETE`,
  comentário de `DEFINER`, sem `DELIMITER`); as linhas usam os mesmos itens de
  menu dos triggers globais. O **Create trigger** do grupo global usa o mesmo
  modelo, com `<TABLE_NAME>` no nome e no `ON`. O menu de um índice oferece criar/editar/excluir/
  gerenciar: as três primeiras abrem o designer na aba Índices e a exclusão roda
  `DROP INDEX` (ou `DROP PRIMARY KEY`) após confirmação.
- **Menu de contexto**: itens da árvore vêm de `ArvoreObjetos` + `MenuContexto`;
  os modelos de DDL ficam em `src/shared/modelos-sql.ts`.
- **Banco selecionado**: `ConexaoAberta.bancoSelecionado` é o contexto de
  execução. `executarAba` envia `banco` (**aba** ou conexão) e o processo principal
  roda `USE` antes da instrução. Como a aba de consulta guarda um retrato do
  banco ao abrir (arquivo/nova consulta) e a execução prefere esse retrato,
  `selecionarBanco` (clique na árvore) e o `USE` propagam o novo banco para
  todas as abas `tipo: 'consulta'` via `aplicarBancoConexao` no `App` — sem
  isso a árvore marcava o banco novo, o rodapé concordava, mas o script
  executava no banco antigo. Exceção: abas com `bancoFixo` (edição de objeto
  de `abrirEdicao`, cujo `CREATE` é sem qualificador e depende do banco da
  aba como contexto — inclusive o alvo do debug) não propagam; workspace e
  abas salvas persistem o flag, e restaurações antigas são detectadas pelo
  cabeçalho `-- Edit:` do script. Abas `dados` também ficam presas.
  Abrir tabela/definição também seleciona a base.
  Um `USE banco` na **primeira instrução** do SQL executado (`bancoDoUse` em
  `shared/sql.ts`, tolera comentários iniciais e backticks) atualiza o
  `bancoSelecionado` da conexão e o `banco` da aba — a árvore acompanha e a
  próxima consulta não volta ao banco antigo. Só troca se o nome estiver na
  lista exibida do perfil e a conexão não estiver travada pelo debug
  (`podeSelecionarBanco`).
- **Vários bancos**: `Perfil.base` aceita nomes separados por `;`
  (`basesDoPerfil`/`normalizarBases` em `shared/bancos.ts`). Com lista, o
  `conexoes.abrir` usa o primeiro como database inicial e o App filtra
  `ConexaoAberta.bancos` para exibir só os escolhidos; em branco, todos. A lupa
  do formulário chama `conexoes:bancos`, que abre uma conexão temporária, lista
  os bancos acessíveis e fecha; duplo clique adiciona ao campo.
- **Cores**: o seletor compartilhado `SeletorCor.tsx` mostra a paleta de
  `marca.cores`, as cores personalizadas salvas e uma bolinha multicolor que
  abre um popover ancorado no botão, com abas **Hex** e **Mixer** (quadrado
  de saturação/valor + faixa de matiz), campo hexadecimal, **Aplicar** e
  **Conta-gotas** (`EyeDropper`). As cores personalizadas ficam em
  `Preferencias.coresPersonalizadas` (`config.json`, até 8, incluídas no
  backup); a linha marca as salvas com um ponto e o popover permite aplicar,
  substituir pela cor atual ou excluir. A variante `campo` é usada nos 26 campos
  de cor do editor de temas e preserva o alfa existente. Usado na cor da conexão,
  nas pastas (`ModalPerfil`/`TelaConexoes`) e no editor de temas.
- **Formulário de conexão**: `ModalPerfil` usa uma sidebar
  **Conexão/SSH/SSL-TLS/Aparência** (Aparência por último); a seção
  **Aparência** guarda a cor de fundo e a cor da fonte da árvore **daquela
  conexão** (`Perfil.arvoreFundo`/`arvoreCor`, hex sanitizado no salvar),
  aplicadas no `ArvoreObjetos` da conexão ativa (fundo inline + `--texto`
  escopado na raiz e `color` herdado, e o mesmo fundo/cor no cabeçalho da
  sidebar em `BarraLateral`; o comparador de memo da
  `BarraLateral` inclui os dois campos para re-renderizar ao salvar sem
  conectar);
  os campos de SSH, exposição e jump ficam na seção SSH e o TLS na seção
  **SSL/TLS** (`CamposTls`: modo, CA, certificado/chave do cliente, SNI e
  **Testar TLS**; a seção Conexão mostra o modo atual e um atalho para ela). A
  seção Conexão tem o seletor de **pasta** (`PastaConexao`) com criação inline (nome + cor,
  `aoSalvarPasta` retorna a pasta) e `pastaInicial` quando a nova conexão é
  aberta a partir de uma pasta na `TelaConexoes`. `montarPerfil` inclui
  `pastaId` e `perfilMudou` compara a pasta.
- **Conectar pelo formulário**: o botão principal do `ModalPerfil` é
  **Connect**. Se `perfil` é novo ou `perfilMudou()`, abre a confirmação em
  `grid-cols-3` com `Cancelar`, `Conectar sem salvar` e `Salvar e conectar`
  (mesma largura/altura, uma linha); sem mudanças chama
  `conectarDoFormulario`, que abre uma nova sessão sem gravar. Ao lado há
  **Salvar** (`salvarSemConectar` → `salvarPerfil(perfil, false)`): só
  persiste e fecha, atualizando o retrato do perfil nas abas abertas sem
  reconectar nem abrir sessão — para editar cor/pasta/produção de quem já
  está conectado. `salvarPerfil(perfil, true)` mantém o fluxo antigo
  (salvando, abrindo ou reconectando).
- **Conexões múltiplas**: `ConexaoAberta.id` é a identidade da aba/sessão e
  pode repetir o perfil; `conexaoAtivaId`, `sessoes` (`sessoes.abrir(perfil,
  conexaoId)`), `schema:*`, `consulta:*` e `edicao:*` usam esse id. O perfil
  continua sendo a identidade para senha/perfis. Abrir uma conexão salva cria
  sempre uma nova aba (`abrirConexao` não foca a existente); salvar uma conexão
  nova abre a aba automaticamente. A barra sufixa abas repetidas com `(1)`,
  `(2)`.
- **Lista de conexões**: o botão de duplicar (`perfis:duplicar` →
  `perfis.duplicar`) clona o registro guardado no processo principal
  (segredos SSH/TLS herdados sem cruzar a ponte), com id novo, nome
  `… (cópia)`/`… (cópia 2)` (`nomeParaCopia`) logo abaixo da origem, e o
  App já abre o `ModalPerfil` da cópia para ajustar; cancelar esse
  formulário descarta a cópia recém-criada (`copiaPendenteRef` +
  `fecharModalPerfil` removem o id — salvar/conectar limpam a pendência).
  `TelaConexoes` recebe `abertas` como mapa
  perfil → `EstadoConexao` (prioridade conectada > conectando > fechada); o
  selo OPEN e o ponto ficam verdes conectados, âmbar conectando e vermelhos
  quando a aba está aberta mas a sessão caiu. A lista usa a mesma sidebar de
  pastas da `TelaFavoritos`: **Todas**, **Sem pasta** e as pastas com contador,
  criação, renomeação, exclusão e uma **cor** (`marca.cores`). `perfis.json`
  guarda `{ perfis, pastas }`; `perfis.listarPastas`/`salvarPasta`/
  `removerPasta`/`mover` são expostos por `perfis:*`. Excluir uma pasta mantém
  os perfis, apenas sem pasta (`pastaId`), e o backup leva `pastasConexoes`.
  As duas listas têm **modo compacto** (`useVistaCompacta` em
  `lib/vista-compacta.ts`, chaves `oh-my-sql:conexoes-compacta`/`favoritos-compacta`,
  botão `data-vista-compacta` no cabeçalho): uma linha por item, sem o seletor
  de pasta nem o subtítulo — conexão fica com chip da pasta (`data-pasta-compacta`,
  ícone na cor, nome truncado em `max-w-[130px]`), nome + selos + descrição
  limitada (`usuario@host:porta · banco`); favorito com chip da pasta, título +
  prévia do SQL + Load. As pastas de favoritos também têm cor editável
  (`PastaFavorito.cor`, seletor no formulário da sidebar, normalizada em
  `main/favoritos.ts` inclusive na importação de backup).
- **Estado**: `App.tsx` mantém `conexoes: ConexaoAberta[]` e usa refs
  (`conexoesRef`, `conexaoAtivaRef`) para callbacks e atalhos sem closure velha.
- **Keepalive MySQL**: `main/db/keepalive.ts` envia `ping()` periódico na
  conexão principal, nas conexões de aba e nas criadas pelo pool de metadados
  (`iniciarKeepAlive`); o intervalo é metade do `@@session.wait_timeout`
  (`intervaloKeepAliveMs`, entre 250 ms e 60 s, padrão 60 s), lido em
  `abrir`/`conexaoDaAba`. Os timers são parados ao fechar/descartar a
  conexão ou no `end`/`error`, e não enviam outro ping enquanto um está em
  fila. Isso evita que o servidor encerre conexões ociosas (`wait_timeout`)
  e derrube a sessão/túnel ativo.
- **Queda de conexão**: `sessoes.marcarPerdida` (eventos `error` **e `end`** da
  conexão principal — o servidor encerrando ociosa só emite `end` — ou
  falha de rede em `consulta.ts`) descarta a sessão/túnel e emite
  `conexao:perdida`; o `App` marca `estado: 'fechada'`, `sessao: null`, limpa
  `esquemas`, cancela os tokens das abas e remove o túnel do dock. A aba fica
  vermelha com o ícone quebrado, a barra lateral mostra **Reconnect** e os
  botões de gerenciamento ficam desabilitados. Reconectar pela barra lateral ou
  pela `TelaConexoes` (duplo clique) recria a sessão. Conexões de aba e
  auxiliares levam um ouvinte `error` vazio para não derrubar o processo com
  evento sem tratamento.
- **Integridade e confiança do release**: o workflow de release gera
  `SHA256SUMS.txt` (todos os `.exe`/`.AppImage`/`.deb`/`.rpm`/`latest*.yml`) e
  **atesta proveniência** (`actions/attest-build-provenance@v4`) dos binários e
  do próprio arquivo de hashes; as notas da release ganham a seção de
  verificação. `README` e `docs/verificacao.md` explicam `sha256sum -c` e
  `gh attestation verify`; `docs/assinatura-windows.md` registra as opções
  (SignPath Foundation grátis, Certum Open Source, Azure Artifact Signing,
  Store, OV/EV) e a decisão de não pagar. Janelas usam `sandbox: true` e o build
  injeta CSP (`csp-producao` em `electron.vite.config.ts`, só em produção). Há
  `SECURITY.md`, CodeQL (`.github/workflows/codeql.yml`) e Dependabot
  (`.github/dependabot.yml`, Electron atualizado manualmente). Material da
  candidatura ao SignPath: `CODE_SIGNING_POLICY.md` (quem assina, papéis,
  aprovação manual, revogação), `PRIVACY.md`, `CODE_OF_CONDUCT.md` e
  `docs/assinatura-signpath.md` (checklist + modelo de workflow com
  `signpath/github-action-submit-signing-request@v2`).
- **Monitor da janela**: `criarJanela` abre no último monitor usado
  (`ultimoMonitor` no `config.json`, id + geometria; `escolherMonitor` em
  `shared/monitor.ts` tenta id → geometria exata → centro dentro do
  monitor → principal) e grava o monitor atual a cada `move`/`resize`/
  `maximize`/`unmaximize`/fullscreen (com debounce; também no `close`). A
  splash centraliza no mesmo monitor. Validado em E2E de duas fases:
  grava no `config.json` e, com monitor salvo inexistente, abre na
  principal e corrige o registro.
- **Atualizações**: `src/main/atualizacoes.ts` usa `electron-updater` com
  `publish: github` (`elethryck/oh-my-SQL`) e `autoDownload = false`. O app
  verifica no arranque (15 s) e a cada 24 h; builds com `-` na versão usam
  `allowPrerelease=true` (beta), stable fica no canal stable; `update-available` emite
  `atualizacoes:estado` e o `DialogoAtualizacao` mostra versão/notas com
  **Baixar e instalar**, **Depois** e **Pular esta versão** (gravada em
  `config.json` como `versaoIgnorada`). Alvos com auto-instalação (Windows,
  AppImage, `.rpm` e `.deb`) baixam via `downloadUpdate()` e instalam com
  `quitAndInstall(false, true)`: no NSIS o instalador oneClick mostra o
  progresso (sem wizard) e `--force-run` reabre o app; `.rpm`/`.deb` usam
  `dnf`/`apt` via `pkexec`/`sudo`. Quando o
  download foi iniciado pelo usuário (`instalarAposBaixar`), o evento
  `update-downloaded` chama `quitAndInstall(false, true)` direto, sem abrir o
  segundo diálogo de reinício. No NSIS o `false` mantém a janela nativa de
  progresso da instalação visível; `autoRunAppAfterInstall` (padrão `true`)
  garante o `--force-run`. O Linux
  detecta o formato pelo `resources/package-type` gravado pelo electron-builder;
  sem esse arquivo (ou fora do AppImage), o diálogo cai no modo manual e abre a
  página da release. Em dev a checagem retorna `update.devOnly`. O menu
  **Help → What's new…**, a seção **Updates** das configurações e o resultado
  "você está atualizado" abrem o `DialogoNovidades` com as notas da versão em
  execução; na primeira abertura após atualizar o `App` abre esse diálogo
  sozinho uma vez (`versaoNovidadesVista` no `config.json` — o `lerConfig`
  precisa incluí-la na leitura, senão reabre a cada lançamento; e o `App`
  a exclui do objeto de preferências que salva, senão o snapshot do
  arranque regravaria a versão antiga por cima da recém-gravada), com
  títulos/bullets via `NotasAtualizacao`, lidas do `CHANGELOG.md`
  empacotado por `main/novidades.ts` + `shared/novidades.ts` (IPC
  `atualizacoes:novidades`; o `CHANGELOG.md` entrou em `electron-builder.yml`).
  O menu Ajuda → Check for updates… chama `verificarAtualizacoes(true)`; a mesma
  verificação manual está na seção **Updates** de `TelaConfiguracoes` (versão
  atual + botão **Check for updates**), já que a barra de menus fica oculta por
  padrão no Windows/Linux. As notas do feed do GitHub chegam em HTML e são
  convertidas para texto por `notasEmTexto` (`atualizacoes.ts`); com
  `autoUpdater.fullChangelog = true`, o diálogo lista as notas de cada versão
  entre a instalada e a mais recente. O workflow
  `.github/workflows/release.yml` roda em `windows-latest` e `ubuntu-latest` ao
  enviar uma tag `v*`, marca tags com `-` como prerelease, confere a versão do `package.json`, empacota com
  `--publish never` e publica os assets numa release via
  `softprops/action-gh-release` (NSIS, portable `.exe`, AppImage, `.deb`, `.rpm`, `latest.yml`,
  `latest-linux.yml`). O NSIS usa `oneClick: true` (per-user) para o instalador
  não ter páginas e a atualização poder rodar silenciosa. A assinatura Windows
  continua pendente.
- **Prints do README**: as imagens ficam em `docs/prints/`
  (`tela-principal-default.png`, `tela-principal-dark.png`,
  `comparacao-linhas.png`,
  `tela-ssh-tunel.png`, `tela-ssh-perfil.png`,
  `tela-editor-maiusculas.png`, `tela-atualizacao.png`). O README usa os
  marcadores `<!-- INICIO: prints -->`/`<!-- FIM: prints -->`; ao atualizar,
  mantenha os nomes dos arquivos. O roteiro de captura está em
  `docs/prints/README.md`.
- **SSH**: o perfil guarda `ssh` (host/porta/usuário/auth, `jump` opcional e
  `jumpAtivo`); `perfis.ts` cifra chave/senha/passphrase com prefixos `s1:`/
  `b64:`, expõe só `SshConfigPublico` (`temChave`, `chaveNome`, `temSenha`,
  `temPassphrase`) e `completarSegredos` resolve o que veio do formulário com o
  cofre. `db/ssh.ts` faz `-J` (jump → SSH server → destino), com autenticação
  por `senha` (inclui fallback `keyboard-interactive` para bastions que só
  aceitam esse método), `chave` ou `agente` (`SSH_AUTH_SOCK`; no Windows, o pipe
  do OpenSSH), cria um servidor
  privado em `127.0.0.1:0` para o mysql2 e permite `iniciarExposicao`/`parar`
  (porta local para o ERP). O perfil também guarda `exporAoConectar`,
  `exposicaoHost` e `exposicaoPorta` (padrão `0.0.0.0:13306` via
  `shared/tunel.ts`): `sessoes.abrir` expõe a porta automaticamente depois de
  conectar, devolve `encaminhamentoLocal` ou `encaminhamentoErro` na
  `SessaoInfo` e **não derruba a sessão** quando o bind falha. `conexoes:testar`
  e `conexoes:bancos` passam `{ expor: false }` para não ocupar a porta em
  conexões auxiliares. No renderer, `tuneisAtivos` guarda o endpoint e
  `tuneisErros` o motivo da falha; a `BarraConexoes` mostra cabo verde quando
  ativo e `Unlink` cinza quando falhou, e o `DialogoTunel` abre já com o erro e
  o host/porta do perfil para o usuário trocar a porta. A `DockTuneis`
  agrupa por conexão (um card por conexão com nome no cabeçalho e, dentro,
  um item por encaminhamento com selo `-L`/`-R`, porta em verde e seta ao
  destino (escuta omitida quando loopback, no tooltip a notação clássica
  completa); o `+` do card abre o
  diálogo do túnel daquela conexão) e permanece visível ao trocar de aba; tem
  filtro (`ssh.filterTunnels`) por nome da conexão, host, porta, tipo e destino,
  com contador visíveis/total e estado vazio. O
  form manual do `DialogoTunel` aceita destino host/porta escolhíveis
  (pré-preenchidos do banco do perfil; IPC `ssh:iniciarEncaminhamento`
  com `destinoHost/destinoPorta/id` opcionais devolve o ativo completo);
  cada manual ativado ganha id `manual-*` próprio e aparece na mesma
  lista do diálogo (e no dock) como card igual aos cadastrados, podendo
  coexistir vários — o `__exposicao__` legado segue só para o caminho sem
  id/destino; a escuta usa o `SeletorEscuta` (loopback/`-g`/IP específico)
  no form e no diálogo. Host e
  porta manuais continuam em `localStorage` (`oh-my-sql:tunel:<perfilId>`).
  Falhas de `forwardOut` são guardadas em `ultimoErroEncaminhamento` e anexadas
  ao erro de `sessoes.abrir` com a dica `error.sshTunnelHint` (host/porta do
  banco × SSH). Só há um jump host. **Encaminhamentos múltiplos**: a seção
  SSH do formulário cadastra N encaminhamentos `-L`/`-R`
  (`EncaminhamentoSsh` em `shared/tipos.ts`, resolvidos por
  `resolverEncaminhamentos` em `shared/tunel.ts` — sem lista, o
  `exporAoConectar` legado vira um `-L` sintetizado); eles sobem
  automaticamente ao conectar (`sessoes.abrir` →
  `TunelSsh.iniciarEncaminhamento`: `-L` é `net.createServer` +
  `forwardOut`, `-R` é `forwardIn` com roteamento por `destPort` no
  evento `tcp connection` do ssh2, porta 0 = servidor escolhe) e aparecem
  com liga/desliga no `DialogoTunel`
  (IPC `ssh:iniciar/pararEncaminhamentoRegistrado`); o manual legado de
  porta única para o banco segue no mesmo diálogo. Validado E2E contra o
  sshd de teste (2223): banner do MariaDB através de um `-L` (13307) e de
  um `-R` (13308) de volta, e desligamento pelo diálogo derrubando a escuta.
  O dock deduplica endpoint legado × registrado (mesmo host/porta) e o
  `sincronizarInfoTunel` recalcula `encaminhamentoLocal` dos ativos — sem
  isso o primeiro `-L` aparecia duas vezes e desligar o registrado deixava
  um fantasma sem controle; com cadastrados, o form manual some do
  diálogo. Botão direito no card/item do dock abre o **terminal do
  sistema** já no `ssh` da conexão (`ssh:abrirTerminal` →
  `db/ssh-terminal.ts`: salto `-J`, chave temporária 0600 quando o perfil
  usa chave, senha nunca embutida) — sem `-L`/`-R`, que já estão ativos
  no app — e **Copiar comando SSH** (`ssh:comandoTerminal`) **com** os
  forwards ativos, reproduzindo a sessão completa; nada de terminal
  embutido. O menu de contexto da **aba da conexão**
  (`BarraConexoes.tsx`) também oferece **Abrir SSH no terminal** e **Copiar
  comando SSH** para perfis com SSH, sem precisar de túnel ativo; passa
  `conexao.id` e `conexao.perfil.id` e o `sshCompletoDaSessao` cai para o
  perfil salvo quando a sessão está fechada.
  Porta de escuta ocupada não derruba o encaminhamento: o motor procura a
  próxima livre (`EADDRINUSE` no `-L`, recusa no `-R`) e usa a efetiva,
  avisada no diálogo (`ssh.portAdjusted`) — validado com a porta ocupada
  por um servidor-third no runner do E2E.
- **Changelog**: registre toda mudança relevante em `CHANGELOG.md` com bullets
  curtos e voltados ao usuário — o que ele ganha ou o que deixou de falhar,
  **sem caminhos de arquivo, testes, contagens ou detalhes internos** (isso fica
  no commit/PR e em `docs/`). Use a skill `.opencode/skills/changelog`: seções
  **Novidades** → **Modificações** → **Correções** → **Segurança**, um bullet
  por mudança, começando pelo título em negrito. A seção da versão é o corpo da
  release e do diálogo **Update**, então os bullets importam.

## Manutenção da documentação

A documentação é parte do produto e deve acompanhar o código. A revisão não se
limita ao `README.md`: abrange a documentação funcional e técnica em `docs/`, o
`CHANGELOG.md`, as instruções de instalação/configuração, os prints e a versão
do projeto.

- **Nova funcionalidade**: toda funcionalidade nova passa por uma avaliação de
  impacto documental antes de ser considerada concluída.
- **Mudança de comportamento**: alterações visíveis ao usuário provocam revisão
  dos documentos relacionados (README, docs, ajuda/atalhos e changelog).
- **Mudança arquitetural**: alterações de arquitetura, fluxos internos ou
  contratos técnicos devem ser refletidas na documentação técnica.
- **Dependências e requisitos**: novas dependências, versões mínimas, sistemas
  suportados ou mudanças de instalação/configuração atualizam as instruções
  correspondentes.
- **Antes de cada release**: a documentação passa por uma revisão de
  consistência. `README`, documentação funcional, documentação técnica,
  `CHANGELOG` e versão do `package.json` devem permanecer coerentes entre si.
- **Impacto real**: nem toda alteração de código exige mudança documental; o
  impacto deve ser avaliado, e a ausência de impacto registrada.

**Publicação sob demanda:** quando o usuário pedir para publicar uma versão,
antes de criar qualquer tag, nesta ordem: (1) repassar a documentação —
`CHANGELOG.md` (seção `## Não lançado` renomeada para a versão, blocos
Novidades/Modificações/Correções/Segurança conferidos conforme a skill
`changelog`), `README.md`, docs afetados, ajuda in-app (F1) e prints;
(2) **calcular a próxima versão** a partir da última publicada e da natureza
das mudanças desde ela — só correções/manutenção → patch (`0.79.0` →
`0.79.1`); recurso novo visível ao usuário → minor (`→ 0.80.0`); (3)
sincronizar `package.json`/`package-lock.json`, `README.md` e
`docs/recursos.md` com a versão calculada; (4) rodar os gates (typecheck,
testes, build e os E2E aplicáveis) e só então commitar, taguear `vX.Y.Z`,
enviar e conferir a release publicada (assets, `SHA256SUMS.txt` e atestações)
antes de anunciar. Nunca publicar com o `CHANGELOG.md` ainda em
`## Não lançado` — o workflow extrairia notas vazias.

Checklist mínimo de release:

- `package.json` (`version`) e `CHANGELOG.md` na mesma versão;
- README com a versão atual apenas na seção de estado/release, com link de
  instalação e documentação;
- docs do debugger com `ENGINE_VERSION` e status de release atuais;
- links relativos, imagens e comandos conferidos;
- prints compatíveis com a interface da versão.

Quando houver impacto documental relevante, o agente principal aciona o
subagente `documentation-reviewer` (`.opencode/agents/documentation-reviewer.md`),
que usa a skill `readme-maintainer`. O subagente tem foco exclusivo em
documentação: audita, compara com a implementação, testes, configurações e
releases, atualiza somente os documentos afetados e apresenta um relatório. Ele
não implementa funcionalidades nem altera código de produção, testes ou build.
Use o modo **Audit** para diagnóstico sem edições e **Maintain** para correções
aprovadas.

## Diretrizes de documentação

### Filosofia do projeto

O oh-my-SQL é um projeto open source desenvolvido inicialmente para uso pessoal,
com o objetivo de compartilhar uma ferramenta útil com a comunidade e adquirir
experiência durante seu desenvolvimento.

A documentação deve refletir esse propósito. Não tratar o projeto como um
produto comercial, não usar linguagem promocional exagerada e não criar conteúdo
apenas para dar aparência de produto profissional.

### README

O README é a porta de entrada do projeto, não um manual técnico.

Priorizar:

- apresentação breve do projeto e seu propósito;
- identificação clara dos principais diferenciais;
- capturas de tela que demonstrem a aplicação;
- instalação e primeiros passos;
- compatibilidade e estado atual do projeto;
- informações sobre contribuição e licença.

As funcionalidades devem ser apresentadas de maneira objetiva,
preferencialmente em poucas linhas, explicando o que fazem e qual benefício
oferecem.

Evitar:

- descrições extensas de rotinas e procedimentos internos;
- inventários excessivamente detalhados de funcionalidades;
- explicações de implementação;
- listas extensas de parâmetros e configurações;
- repetição de informações já disponíveis em outros documentos.

### Documentação complementar

Detalhes técnicos e instruções operacionais devem ficar em documentos
específicos dentro de `docs/`, quando houver necessidade real de documentá-los.

A existência de uma funcionalidade complexa não significa automaticamente que
ela precise de uma documentação extensa.

Por exemplo, o debugger deve ser apresentado no README como um diferencial do
aplicativo. Detalhes sobre breakpoints, execução passo a passo, inspeção de
variáveis e procedimentos de depuração pertencem à documentação específica.

### Critério editorial

Sempre priorizar clareza, concisão e utilidade.

Antes de adicionar conteúdo, avaliar:

1. Essa informação ajuda alguém a entender ou utilizar o projeto?
2. Ela precisa estar no README ou pertence a outro documento?
3. Já existe informação equivalente em outro lugar?
4. O nível de detalhe é proporcional à importância do assunto?

Na dúvida, preferir uma explicação curta e um link para documentação
complementar.

## Licença

Apache License 2.0 (veja `LICENSE` e `NOTICE`). O crédito é obrigatório: preserve
os avisos de copyright e o `NOTICE` em cópias e trabalhos derivados. Todo código
adicionado ao projeto é original; não inclua trechos de terceiros sem
compatibilidade de licença e atribuição.

## Comandos

```bash
npm install
npm run dev          # desenvolvimento
npm run typecheck    # tsc nos dois projetos (node e web)
npm test             # parser/instrumentador + compatibilidade estática
npm run test:debug-engine  # integração real do engine (servidor descartável)
npm run test:resultados    # E2E de múltiplos result sets (servidor descartável)
npm run build        # bundle em out/
npm run dist:linux   # AppImage + .deb em dist/
npm run dist:rpm     # .rpm (Fedora/openSUSE) em dist/; precisa de rpmbuild
npm run dist:win     # NSIS + portable (precisa de Windows ou CI)
```

O teste de integração do engine apaga e recria o schema `ohmy_dbg`; rode apenas
em um servidor descartável, por exemplo:
`OHMY_DEBUG_TEST_PORT=3308 npm run test:debug-engine` (host/usuário/senha
opcionais via `OHMY_DEBUG_TEST_HOST`, `OHMY_DEBUG_TEST_USER` e
`OHMY_DEBUG_TEST_PASSWORD`). Sem `OHMY_DEBUG_TEST_PORT`, ele é pulado.

O `electron-builder.yml` define `electronLanguages: [en-US, pt-BR]`; sem isso o
Chromium empacota ~50 MB de traduções não usadas (Windows) e ~7,6 MB no Linux.
Mantenha `en-US` (fallback do Chromium) e `pt-BR`.

Ao concluir alterações, subir `npm run dev` e deixar o app aberto para o teste
manual do usuário.

No Fedora, o `.deb` exige `libxcrypt-compat`; o AppImage não.

## Banco para testes manuais

MariaDB local em `127.0.0.1:3307`, usuário `root` sem senha, bases `cortex` e
`cortex_teste`. Serve para validar conexão, metadados, autocomplete e consultas.

## Pendências conhecidas

- Limite padrão de 500 linhas (`Preferencias.limiteResultados`, configurável no
  rodapé da grade; `0` desativa). `adicionarLimite` (`shared/sql.ts`) acrescenta
  `LIMIT 501` no servidor (SELECT simples, uma instrução, sem
  `INTO`/`FOR UPDATE`/`LOCK IN SHARE MODE`/`PROCEDURE`) e o excedente é
  sinalizado. Se houver `LIMIT` literal, `limiteDaConsulta` usa o valor
  declarado; scripts e casos não reescritos continuam cortados só na exibição.
  Quando a consulta tem `LIMIT` declarado, o campo **Rows** aparece com o valor
  dessa cláusula e desabilitado (`grid.rowLimitFromQuery`). O campo do rodapé
  aplica no `Enter`/blur chamando `aoMudarLimite` →
  `reexecutarComLimite` (reexecuta `sqlResultado` preservando a origem e o modo
  de edição) e grava a preferência no `config.json`. O valor lido no Enter vem
  de `limiteTextoRef` (evita closure velha). A barra **Running…/Cancel** fica no
  próprio `GradeResultado` e aparece com `executando` (aba) ou `recarregando`
  (recarga do limite).
- O modo `mysql_old_password` exige servidor com autenticação antiga permitida e
  é inseguro; usar só em servidores legados.
- A árvore carrega os detalhes ao expandir a tabela; as seções recolhem a
  renderização, mas tabelas com milhares de colunas ainda podem pedir busca ou
  virtualização dentro de Columns.
- O designer de índices tem editor por partes (prefixo/expressão) com
  validação por servidor, mas ainda sem editor visual de ordem além de
  adicionar/remover partes.
- O túnel SSH cobre um jump host; a chave do host é verificada contra
  `~/.ssh/known_hosts` (`shared/known-hosts.ts` + `db/ssh-known-hosts.ts`:
  host desconhecido pergunta o fingerprint SHA-256 com **Confiar e salvar** /
  **Confiar só nesta sessão** / **Cancelar**; chave trocada ou `@revoked` é
  recusada sem opção de continuar; `@cert-authority` é ignorado). O diálogo usa
  `dialog.showMessageBox`; `OHMY_SSH_HOST_DECISION` (`accept-save`/
  `accept-session`/`reject`) pula os diálogos nos testes automatizados. A chave
  é gravada no `known_hosts` do usuário (o mesmo do `ssh`/`git`);
  TLS é configurável por perfil (`Perfil.tls`, `ModoTls`: `desligado`,
  `preferir`, `exigir`, `verificar_ca`, `verificar_identidade`), com CA/cert/key
  em PEM e `nomeServidor` (SNI). `shared/tls.ts` monta o objeto `ssl` do mysql2
  (`opcoesTlsPerfil`); `sessoes.criarConexao` faz a checagem de identidade com
  `tls.checkServerIdentity` porque o mysql2 fixa o `servername` no host (com IP
  ou túnel o nome do certificado é outro), tenta sem TLS quando o modo é
  `preferir`, e o IPC `conexoes:diagnosticoTls` devolve versão/cifra/certificado
  para o botão **Testar TLS**. A chave do cliente e a passphrase ficam cifradas
  em `perfis.json` (`tlsArmazenado`); a CA/certificado vão como conteúdo no
  perfil (entram no backup). Legado: `Perfil.ssl: true` equivale a `exigir`.
- Temas `.tmTheme` (TextMate/Sublime) importam a **interface e a sintaxe**:
  `shared/plist.ts` lê o XML, `shared/tmtheme.ts` traduz cores globais e
  `scope` para o formato do VS Code e o conversor existente faz o resto.
  `escopos` genéricos (`string`) também valem para os específicos
  (`string.quoted.double`) em `corDoToken`.
