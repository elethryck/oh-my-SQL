# Changelog

## 0.89.0 — 2026-12-17

### Novidades

- **Lista de processos com KILL rápido** (2026-12-17): botão de atividade na
  barra superior (conexão aberta) abre um modal com `SHOW FULL PROCESSLIST`
  (Id, Usuário, Host, Banco, Comando, Tempo, Estado, Progresso no MariaDB e
  SQL completo), filtro por qualquer coluna, **Ocultar Sleep**, atualização
  automática a cada 2 s, marcação da conexão atual do app e detalhe do
  processo selecionado. O rodapé oferece **KILL QUERY** (`KILL QUERY <id>`,
  interrompe a instrução sem fechar a conexão) e **KILL** (`KILL <id>`, encerra
  a conexão), ambos com confirmação, prévia do SQL, ciência obrigatória em
  produção, execução em conexão dedicada, mensagens do servidor e recarga
  automática da lista. Arquivos: `shared/processos.ts`, `main/db/processos.ts`,
  `main/ipc.ts`, `preload/index.ts`, `shared/tipos.ts`,
  `DialogoProcessos.tsx`, `BarraSuperior.tsx`, `App.tsx`, `ajuda-telas.tsx`,
  `shared/i18n.ts`, `docs/recursos.md`, `docs/guia-uso.md`, `README.md`,
  `docs/prints/`; testes em `tests/processos.test.ts` (3).
- **Ferramenta visual de FLUSH do servidor** (2026-12-17): botão de borracha na
  barra superior (conexão aberta) ou item **FLUSH do servidor…** no menu de
  contexto do banco abrem um modal para montar e executar comandos `FLUSH` sem
  escrever SQL. A aba **Opções** cobre logs
  (`BINARY`/`ENGINE`/`ERROR`/`GENERAL`/`SLOW`/`LOGS`), `PRIVILEGES`, `HOSTS`,
  `STATUS` (com escopo `GLOBAL`/`SESSION` no MariaDB 11.5+), `USER_RESOURCES`,
  `OPTIMIZER_COSTS`, `QUERY CACHE`, `DES_KEY_FILE`, `SSL`, `RELAY LOGS` (com
  canal e sintaxe por versão do MariaDB), `BINARY LOGS DELETE_DOMAIN_ID` e
  estatísticas/plugins do MariaDB, além de `LOCAL`; a aba **Tabelas** cobre
  `FLUSH TABLES` (todas ou selecionadas, `WITH READ LOCK`, `FOR EXPORT` e
  `WITH READ LOCK AND DISABLE CHECKPOINT` no MariaDB), com seletor de banco,
  busca e seleção de tabelas. A ferramenta detecta marca/versão e plugins
  ativos (as opções `QUERY_RESPONSE_TIME*` ficam desabilitadas com dica de
  `INSTALL SONAME 'query_response_time'` quando o plugin falta), mostra
  privilégio exigido, prévia do SQL,
  efeitos, copiar SQL, confirmação com trava reforçada para produção,
  execução em conexão dedicada cancelável com `SHOW WARNINGS` e trava mantida
  na conexão até **UNLOCK TABLES**/fechar a janela/perder a conexão. Arquivos:
  `shared/flush-servidor.ts`, `main/db/flush.ts`, `main/db/sessoes.ts`,
  `main/ipc.ts`, `preload/index.ts`, `shared/tipos.ts`,
  `DialogoFlushServidor.tsx`, `BarraSuperior.tsx`, `ArvoreObjetos.tsx`,
  `BarraLateral.tsx`, `App.tsx`, `ajuda-telas.tsx`, `shared/i18n.ts`,
  `docs/flush-servidor.md`, `docs/recursos.md`, `docs/guia-uso.md`,
  `README.md`, `docs/prints/`; testes em `tests/flush-servidor.test.ts` (8).
- **Progresso ao vivo de execuções em lote** (2026-12-17): enquanto um script
  com várias instruções roda, a área de resultados mostra um painel com a prévia
  do script atual, o tempo decorrido dele, o tempo de cada instrução já
  concluída, o total decorrido e as contagens de executadas/com sucesso/com
  falha (com atualização contínua do relógio). Funciona tanto no lote comum
  (`consulta.executar`) quanto no script seguro com DDL
  (`consulta.executarScriptSeguro`), incluindo recargas/paginação; eventos são
  correlacionados pelo token da execução e limpos ao concluir/cancelar. O
  resumo de falhas final continua no mesmo lugar. Arquivos:
  `main/db/consulta.ts`, `main/ipc.ts`, `preload/index.ts`, `App.tsx`,
  `PainelConexao.tsx`, `ProgressoLote.tsx`, `shared/progresso-lote.ts`,
  `shared/tipos.ts`, `tipos-ui.ts`, `i18n.ts`; testes em
  `tests/progresso-lote.test.ts` (3) e E2E real em MariaDB 11 (lote normal com
  SLEEP + erro e lote DDL seguro).
- **Edição inline de ENUM/SET com dropdown de opções** (2026-12-17): ao editar
  na grade uma célula de coluna `ENUM`/`SET`, o input de texto dá lugar a um
  dropdown com os valores declarados no `COLUMN_TYPE` (`shared/opcoes-enum.ts`),
  com busca sem acento/caixa, navegação por setas e portal no mesmo visual do
  `SeletorPesquisavel`. ENUM marca o valor atual, escolhe com Enter/clique e
  confirma a célula; SET mostra checkboxes para alternar vários membros (ordem
  de declaração da coluna), confirma com Aplicar/Ctrl+Enter/Tab/clique fora e
  descarta com Esc; ambos oferecem `NULL` quando a coluna é anulável (o SET
  vazio aparece como `(vazio)`). Digitar uma letra abre o menu já filtrado;
  `EditorOpcoesCelula.tsx`, `GradeResultado.tsx`, `shared/opcoes-enum.ts`,
  `i18n.ts`; testes em `tests/opcoes-enum.test.ts` (3) e E2E real com
  MariaDB 11 (ENUM/SET/NULL, busca, teclado, Esc e persistência no banco).
- **Diagnóstico e manutenção do banco** (2026-12-17): item **Diagnosticar
  banco…** no menu de contexto do banco e **Diagnosticar tabela…** no menu da
  tabela abrem um modal que lista as tabelas base com engine, linhas, tamanho,
  chave primária, avisos de **tabela marcada como crashed/corrompida**, engine
  não transacional (MyISAM/Aria/CSV/ARCHIVE/MEMORY…), ausência de PK e
  fragmentação relevante (`SHOW TABLE STATUS` + `information_schema`). Executa
  `CHECK TABLE` em três profundidades (`QUICK`/`MEDIUM`/`EXTENDED`),
  `ANALYZE`, `OPTIMIZE` e `REPAIR` (`QUICK`/`EXTENDED`/`USE_FRM` só para engines
  compatíveis; InnoDB mostra orientação de backup/`innodb_force_recovery` em vez
  de reparo), com prévia do SQL, confirmação reforçada em conexão de produção,
  bloqueio de manutenção em schemas do sistema, fusão/atualização do estado
  após cada ação, progresso por tabela, cancelamento via `KILL QUERY` em
  conexão dedicada (`diagnostico-*`), filtros/estatísticas, **ordenação por
  clique nos títulos das colunas** (ascendente → descendente → sem ordenação;
  vazios no fim) e relatório copiável. Arquivos: `shared/diagnostico-banco.ts`, `main/db/diagnostico.ts`,
  `DialogoDiagnosticoBanco.tsx`, `ArvoreObjetos.tsx`, `App.tsx`, `BarraLateral.tsx`,
  `ipc.ts`, `preload/index.ts`, `shared/tipos.ts`, `i18n.ts`, `ajuda-telas.tsx`;
  testes em `tests/diagnostico-banco.test.ts` (8) e E2E real em MariaDB 11.8
  (crashed MyISAM reparada, InnoDB bloqueada, CHECK/ANALYZE/OPTIMIZE, menu de
  tabela, relatório e cancelamento de OPTIMIZE em tabela grande).
- **Gerenciador de usuários do banco** (2026-12-17): botão **Users** na barra
  superior (conexão aberta) abre uma tela organizada para escolher/criar/excluir
  contas `usuario@host`, editar nome/host/senha/plugin e os quatro limites de
  recursos (`0` = sem limite), e conceder/revogar privilégios por escopo:
  global (`*.*`), banco (`db.*`), tabela/view, **coluna**
  (`SELECT/INSERT/UPDATE/REFERENCES`), procedimento e função. A árvore lista
  bancos → Tabelas/Views/Procedimentos/Funções → tabelas/views → Colunas, marca
  os nós privilegiados e tem **Mostrar apenas objetos com privilégios**. O
  catálogo vem de `SHOW PRIVILEGES` do servidor (inclui dinâmicos do MySQL 8 e
  novos do MariaDB 11; `GRANT OPTION` incluso, sem `USAGE`/`PROXY`) e as listas
  são derivadas pelo contexto; o estado vem do parser de `SHOW GRANTS`
  (`ALL PRIVILEGES` expandido, colunas, `PROCEDURE/FUNCTION`, `WITH GRANT
  OPTION`, aliases e linhas legadas com `IDENTIFIED BY PASSWORD`/`MAX_*`). O
  salvar gera só o diff `GRANT`/`REVOKE`; fallbacks para servidores antigos
  (MySQL 5.5: `SET PASSWORD`, `GRANT USAGE ... WITH MAX_*` e sem troca de plugin
  em texto, que fica desabilitada). `GerenciadorUsuarios.tsx`,
  `main/db/usuarios.ts`, `shared/usuarios.ts`, `shared/tipos.ts`,
  `main/ipc.ts`, `preload/index.ts`, `BarraSuperior.tsx`, `App.tsx`,
  `ajuda-telas.tsx`, `i18n.ts`, `docs/gerenciador-usuarios.md`,
  `docs/recursos.md`, `docs/guia-uso.md`, `README.md`; testes em
  `tests/usuarios.test.ts` (5) e E2E real em MariaDB 11.8.10, MySQL 8.0.46 e
  MySQL 5.5.62 (criar/editar/renomear/senha/limites, todos os níveis,
  recarregar, cancelar, validação, ajuda e exclusão).

### Modificações

- **Resumo final e histórico do progresso em lote** (2026-12-17): o relatório
  final agora exibe o tempo total de execução junto ao resumo de falhas e ao
  estado sem retorno (grade e texto), e o histórico do painel ao vivo foi
  reduzido a uma rotação com as **2 últimas instruções concluídas** (sem lista
  rolável nem contador de anteriores). `GradeResultado.tsx`,
  `ResultadoTexto.tsx`, `PainelConexao.tsx`, `ProgressoLote.tsx`, `i18n.ts`,
  `docs/guia-uso.md`, E2E real em MariaDB 11.
- **Atalho Run Script unificado em `Shift+F9`** (2026-12-17): o botão do
  cabeçalho, o menu de contexto do editor, a ajuda (F1) e a documentação agora
  mostram o mesmo atalho `Shift+F9`; o antigo alias `Ctrl+Shift+F9` deixou de
  executar o script. `BarraSuperior.tsx`, `EditorSQL.tsx`, `App.tsx`,
  `DialogoAjuda.tsx`, `docs/`.
- **Tab no editor** (2026-12-17): com o autocomplete aberto, `Tab` agora aceita
  a sugestão destacada (como `Enter`), em vez de indentar a linha. Sem popup,
  `Tab` só indenta quando há seleção ativa ou o cursor está no início da linha
  (inclusive nas tabulações/espaços iniciais); no meio da linha sem seleção
  não altera o texto. `Shift+Tab` remove recuo sob a mesma regra.
  `EditorSQL.tsx`; E2E real no editor (aceitar autocomplete, início/fim da
  linha, seleção, Shift+Tab).

### Correções

- **Data dos diálogos de abrir/salvar no formato do sistema** (2026-12-17): a
  coluna Modificado do seletor próprio de arquivos usava o idioma do app, que em
  inglês exibia o formato americano mesmo em sistemas pt-BR; agora usa o locale
  do sistema (`toLocaleString` sem locale, data/hora curtas). `DialogoArquivo.tsx`.
- **Popup de ENUM/SET deslocado ao abrir acima da célula** (2026-12-17): em
  linhas perto do rodapé o menu era posicionado reservando a altura máxima
  (até 300 px) acima da célula, mesmo quando o conteúdo era menor, e parecia
  solto no meio da tela. Agora, quando abre acima, o menu é ancorado pelo
  `bottom` da célula (`bottom = innerHeight - topoDaCélula + 2`), ficando
  encostado nela em qualquer posição; abaixo continua ancorado pelo `top`.
  `EditorOpcoesCelula.tsx`; E2E real em MariaDB 11 com a última linha da grade
  perto do rodapé.
- **Login com contas novas no MySQL 8 (`caching_sha2_password`)**
  (2026-12-17): usuários criados com o plugin padrão do servidor não
  conseguiam conectar em servidores sem TLS — o `mysql2` fechava a conexão por
  não aceitar pedir a chave RSA pública do servidor, independentemente de
  `FLUSH PRIVILEGES`. `opcoesDeConexao` (`main/db/sessoes.ts`, usado também
  pelo pool de metadados, conexões de aba/dump e debug) agora envia
  `allowPublicKeyRetrieval: true`, permitindo o login em MySQL 8 sem TLS;
  validado em MySQL 8.0.46 real com conta restrita a SELECT em uma tabela.
- **Autocomplete de campos em SELECT/WHERE/JOIN** (2026-12-17): a fonte de
  schema do `@codemirror/lang-sql` só sugeria colunas depois de `tabela.`/
  `alias.` e fazia a busca do qualificador sensível a maiúsculas — campos
  soltos (`SELECT em`, `WHERE no`, `ORDER BY ...`) não apareciam e `TABELA.`
  em maiúsculas falhava. Agora `completar-sql.ts` analisa a instrução (mascarando
  strings/comentários) e sugere campos sem qualificador das tabelas do
  `FROM`/`JOIN` da consulta atual (inclusive antes do `FROM`, caindo para todo o
  schema), resolve `alias.`/`tabela.`/`banco.tabela.` sem diferenciar
  maiúsculas, depois de `FROM`/`JOIN`/`UPDATE`/`INSERT INTO` sugere tabelas,
  considera `FROM` de subconsultas (e ignora `FROM` de `EXTRACT`), completa
  colunas/aliases após o ponto e trata identificadores com espaço/crase.
  `EditorSQL.tsx`, `shared/completar-sql.ts`, `tsconfig.node.json`; testes em
  `tests/completar-sql.test.ts` (7) e E2E real no editor.

## 0.88.0 — 2026-12-17

### Novidades

- **Atalho para editar tema no seletor de temas** (2026-12-17): o dropdown de
  temas da barra superior ganhou um botão de lápis ao lado do título da seção
  nativa (`data-abrir-editor-tema`) que abre o editor do tema atual na hora —
  nativo/importado abre duplicado e personalizado abre direto para editar, sem
  precisar ir a Configurações. `SeletorTema.tsx`; validado em E2E (abre o
  editor e fecha o dropdown).
- **Maximizar e colunas redimensionáveis no seletor de arquivos**
  (2026-12-17): botão de maximizar/restaurar no cabeçalho (ocupa a tela toda
  menos a margem do modal e volta ao tamanho padrão) e as colunas
  **Modificado** e **Tamanho** podem ser redimensionadas arrastando a borda
  à esquerda do título, com largura persistida em
  `localStorage` (`oh-my-sql:seletor-arquivo-colunas`). A pasta da chave SSH
  também passou a ser lembrada entre aberturas (`chaveSsh` em `pastas.ts`).
  `DialogoArquivo.tsx`, `i18n.ts`, `main/pastas.ts`, `main/ipc.ts`; validado
  em E2E (maximizar/restaurar e arrasto alterando as larguras).
- **Restaurar backup reinicia o app automaticamente** (2026-12-17): a
  confirmação de importar/voltar ao estado anterior agora avisa que o app
  será reiniciado e, concluída a restauração, o reinício acontece na hora,
  sem botão de escolha — evita o usuário seguir editando o workspace na
  sessão antiga e perder o serviço ao fechar (o editar seria descartado).
  Saem o concluído com **Reiniciar agora** e o **Voltar ao estado anterior**
  da tela de importação (a volta fica em Configurações → Backup).
  `DialogoBackup.tsx`, `TelaConfiguracoes.tsx`, `i18n.ts`; validado nos dois
  modos (dev: janela recriada; empacotado: processo novo monta a UI).
- **Ordenação por colunas no seletor de arquivos** (2026-12-17): cabeçalhos
  **Nome**, **Modificado** e **Tamanho** clicáveis (clique alterna a direção,
  pastas sempre primeiro), com a data de modificação vindo da listagem do
  processo principal e a contagem da pasta pluralizada pela quantidade
  encontrada (“1 item” / “N itens”). A mensagem de backup restaurado também
  deixou o padrão “(ões)/(s)” e passou a montar cada parcela pela quantidade.
  `DialogoArquivo.tsx`, `main/seletor-arquivo.ts`, `DialogoBackup.tsx`,
  `i18n.ts`; validado em E2E (data crescente/decrescente, nome e contagem).
- **Seletor de arquivos modal de verdade** (2026-12-17): clicar fora do
  diálogo não fecha mais (só Cancelar/X/`Esc`), ele é sempre entregue à
  janela principal (registrada na criação) com foco trazido para frente, e
  um pedido novo cancela qualquer pendente em vez de travar a fila — antes,
  um clique fora podia deixar o diálogo atrás de outra janela e nenhum
  seletor seguinte abria. `DialogoArquivo.tsx`, `main/seletor-arquivo.ts`,
  `main/mensagem-app.ts`, `main/dialogo-nativo-electron.ts`; validado em E2E
  (clique fora mantém aberto, Cancelar/`Esc` fecham).
- **Restaurar backup errado tem volta** (2026-12-16): antes de qualquer
  restauração, o app salva o estado atual em `userData/pre-restauracao/`
  (cifrado com senha aleatória guardada no cofre do sistema; mantém só o
  mais recente) e, se algo falhar na decifragem, cancela a restauração em
  vez de substituir. Concluída a restauração, **Voltar ao estado anterior**
  restaura esse snapshot na hora (também em Configurações → Backup, mesmo
  depois de reiniciar). Voltar consome o snapshot: feita a volta, o aviso
  sai da tela. `main/backup.ts`, `DialogoBackup.tsx`,
  `TelaConfiguracoes.tsx`, `i18n.ts`; validado em E2E (importar protegido →
  voltar consumindo o snapshot).
- **Restauração escolhe o arquivo antes de pedir a senha** (2026-12-16): em
  Importar backup, o primeiro passo é selecionar o `.ohmysql`; o processo
  principal lê só o cabeçalho do envelope (sem decifrar) e a tela pede a
  senha somente quando o arquivo é protegido — backup sem senha nem mostra
  o campo. `main/backup.ts` (`escolherArquivoRestaurar`/`importarDeArquivo`),
  `DialogoBackup.tsx`, `i18n.ts`; validado em E2E nos dois caminhos.
- **Backup automático ao fechar o app** (2026-12-16): Configurações → Backup
  ganhou a opção de salvar um backup automaticamente **toda vez que o app
  fecha**, numa pasta escolhida no seletor próprio, mantendo a quantidade de
  cópias configurável abaixo (padrão 30, faixa 1–500) em arquivos
  `oh-my-sql-automatico-<data-hora>.ohmysql`. A
  senha fica guardada cifrada só no processo principal (`backup-automatico.json`,
  fora do backup); sem senha o arquivo sai em `kdf: none` (gzip+base64) — o
  automático mostra o aviso inline na tela (sem modal ao ativar) e a
  exportação manual confirma antes de gravar. A tela mostra
  a última execução/erro e tem **Fazer backup agora** para testar na hora.
  `main/backup-automatico.ts`, `main/backup.ts`, `main/index.ts`
  (`before-quit`), `main/ipc.ts`, `DialogoArquivo.tsx` (modo pasta),
  `DialogoBackup.tsx`, `TelaConfiguracoes.tsx`, `i18n.ts`; validado em E2E
  (ativar sem pasta, aviso sem senha, backup sem/com senha, importar o sem
  senha e backup gerado ao fechar a janela).
- **Seletor de arquivos próprio no tema do app** (2026-12-16): abrir/salvar um
  arquivo (`.sql`, CSV, PEM, chave SSH, tema, dump, exportações e backup
  `.ohmysql`) agora usa `DialogoArquivo` em vez do picker do sistema
  operacional — sidebar de pastas (início/documentos/downloads/área de
  trabalho e unidades no Windows), caminho editável, busca por nome, filtro
  por extensão pesquisável, arquivos ocultos alternáveis, duplo clique para
  navegar/abrir e, no salvar, extensão automática com confirmação temática
  de sobrescrita. A janela tem tamanho fixo de 80% da largura e 70% da
  altura do modal de Dump (`max-w-5xl` × `90vh` → até `51.2rem` × `63vh`),
  sem redimensionar conforme o conteúdo. A listagem roda no processo
  principal (`seletor-arquivo.ts`,
  IPC `seletorArquivo:*`); os 12 pontos de uso seguem chamando os mesmos
  wrappers e `OHMY_DIALOGO_NATIVO=1` volta ao picker do SO.
  `DialogoArquivo.tsx`, `main/seletor-arquivo.ts`,
  `main/dialogo-nativo-electron.ts`, `i18n.ts`; validado em E2E (abrir
  `.sql` em subpasta, `Esc` cancela, salvar backup sem extensão e
  sobrescrever com confirmação).
- **Diálogos de mensagem no tema do app** (2026-12-16): novo
  `ProvedorMensagem` substitui os diálogos nativos do sistema — o
  `showMessageBox` do processo principal (confirmar saída pelo X, confiança
  na chave SSH, manter/descartar dump parcial e encerrar a janela de debug)
  e os `window.confirm` do renderer (remover conexão/favorito, excluir pasta,
  descartar workspace, importar backup, replay/restaurar/fechar no debugger).
  Os pedidos do processo principal chegam por IPC (`mensagem:pedir` →
  `mensagem:responder`, helper `perguntarMensagem` em `main/mensagem-app.ts`)
  e são mostrados no mesmo cartão dos demais diálogos, com botões
  principal/perigo, `Esc`/`Enter`, detalhe mono para fingerprints/caminhos e
  fila única. `ProvedorMensagem.tsx`, `i18n.ts`, `App.tsx`, `TelaConexoes.tsx`,
  `TelaFavoritos.tsx`, `DialogoBackup.tsx`, `DialogoDebug.tsx`, `main/index.ts`,
  `main/mensagem-app.ts`, `main/janela-debug.ts`, `main/db/ssh-known-hosts.ts`,
  `main/dump/banco.ts`; validado em E2E (diálogo local + saída pelo X com
  print).
- **Confirmar saída do oh-my-SQL** (2026-12-16): nova opção (checkbox, sem
  dica) em Configurações → Geral que, marcada, pede confirmação
  (Sair/Cancelar) ao fechar a janela pelo
  X em vez de encerrar direto; o menu Sair e reinícios do atualizador não
  perguntam. `Preferencias.confirmarSaida` fica no `config.json`.
  `tipos.ts`, `main/config.ts`, `main/index.ts`, `TelaConfiguracoes.tsx`,
  `i18n.ts`; validado em E2E (checkbox grava a preferência, cancelar mantém a
  janela e confirmar fecha).
- **Selects pesquisáveis em todo o app** (2026-12-16): novo componente
  `SeletorPesquisavel` substitui os 29 `<select>` nativos — o menu abre ao
  clicar em qualquer ponto do campo com a busca já focada, filtra sem
  diferenciar maiúsculas/acentos, aceita `↑`/`↓`/`Enter`, `Esc` fecha só o
  menu (inclusive dentro de diálogos), clique fora fecha e o item atual ganha
  um check. Aplicado ao designer (tipo de coluna, coluna do índice, ações das
  FKs, engine e charset), barra de edição, SSH/TLS, copiar/importar bancos e
  CSV/SQL, filtro, tema, favoritos, pastas de conexões/favoritos e fontes nas
  configurações. `SeletorPesquisavel.tsx`, `i18n.ts` e os componentes;
  validado em E2E no designer (tipo e engine) e nas configurações.
- **Formulário de tipo específico no designer de tabelas** (2026-12-16): a
  edição do tipo na aba Colunas agora se adapta ao tipo escolhido — `ENUM`/`SET`
  abrem o editor de valores (lista com adicionar, substituir, remover,
  reordenar, OK/Cancelar; `Esc` fecha só o editor), `DECIMAL`/`FLOAT`/`DOUBLE`
  têm campos separados de precisão e escala, `CHAR`/`VARCHAR`/`BINARY`/`VARBINARY`
  têm tamanho, `BIT` tem bits (1–64), `TIME`/`DATETIME`/`TIMESTAMP` aceitam
  segundos fracionários (0–6) e tipos sem parâmetro não mostram campo extra.
  O seletor de tipo e o editor de parâmetro agora ficam em colunas fixas
  (`9rem` + restante), alinhados em todas as linhas sem o efeito zig-zag.
  Valores de `ENUM`/`SET` são lidos/gravados com aspas duplicadas e um único
  valor é aceito na validação. `shared/designer-tipo.ts`,
  `DialogoDesignerTabela.tsx`, `i18n.ts`; testes em
  `tests/designer-tipo.test.ts` e E2E dirigido com tabela real.
- **Placeholders mais discretos** (2026-12-16): os hints dos campos ficam em
  itálico e com contraste reduzido (`input::placeholder`/`textarea::placeholder`
  em `index.css`), para não parecerem valores já preenchidos.
- **Reabre no último monitor usado** (2026-12-16): a janela principal
  guarda no `config.json` (`ultimoMonitor`: id + geometria de fallback) o
  monitor em que foi movida/maximizada por último e reabre nele; se o
  monitor não existir mais (desconectado ou geometria mudou), cai na tela
  principal e corrige o registro. A splash abre centralizada no mesmo
  monitor. `main/index.ts`, `main/config.ts`, `shared/monitor.ts`; testes
  em `tests/monitor.test.ts`.

### Modificações

- **Larguras do designer de tabelas** (2026-12-16): o campo de parâmetro do
  tipo (tamanho/precisão/escala/bits/segundos) ficou com metade da largura
  anterior sem deixar vão no centro da linha, a coluna **Comment** ficou bem
  mais larga e os títulos NULL/AUTO/PK foram centralizados sobre os
  checkboxes. `DialogoDesignerTabela.tsx`; conferido em print via E2E.
- **Coluna nova do designer começa em branco** (2026-12-16): adicionar coluna
  não pré-preenche mais nome (`coluna_N`) nem tipo (`varchar(120)`), e trocar
  o tipo no seletor limpa o parâmetro (precisão/escala/tamanho não são
  herdados de outro tipo; reescolher o mesmo tipo preserva o que já estava
  digitado). Os campos de parâmetro perderam os hints numéricos (`10`, `2`,
  `120`…) que pareciam valores preenchidos, e o campo default mostra `NULL`
  como placeholder em vez de `valor ou CURRENT_TIMESTAMP`.
  `DialogoDesignerTabela.tsx`, `i18n.ts`.

### Correções

- **Reinício após restaurar no portátil do Windows** (2026-12-17): o modo
  portátil do electron-builder roda o app extraído em `%TEMP%`, e o
  `app.relaunch()` relançava esse executável temporário (que some ao sair),
  então o app fechava e não reabria. Agora, quando
  `PORTABLE_EXECUTABLE_FILE` existe, o relaunch aponta para o `.exe` portátil
  de verdade. `main/reinicio.ts`; validado no empacotado (instalado); no
  portátil depende do Windows.
- **Restaurar sem reiniciar não é mais desfeito ao fechar o app**
  (2026-12-17): o renderer antigo seguia em memória com o estado
  pré-restauração e o próximo save (debounce ou `beforeunload`) regravava o
  workspace antigo por cima do restaurado — sair sem clicar em Reiniciar
  perdia a restauração. Após importar/voltar, os saves de workspace são
  suprimidos até o próximo boot ler o disco (`saveWorkspaceSuprimido` em
  `reinicio.ts`, aplicado na fila e nos handlers) e os caches de config/temas
  são invalidados. Validado em E2E: editar depois de restaurar e fechar sem
  reiniciar mantém o workspace restaurado no disco.
- **Reiniciar após restaurar não abria mais a tela preta** (2026-12-17): em dev
  (`electron-vite`), o `app.relaunch()` + `exit()` matava o servidor do
  renderer junto com o processo antigo e o relançado carregava a URL morta.
  Agora dev usa restart soft (`main/reinicio.ts`): invalida os caches de
  config/temas, recria splash+janela no mesmo processo e suprime os saves do
  renderer antigo até o `app:pronto` (para não sobrescrever o workspace
  restaurado); o empacotado mantém relaunch+exit. validado nos dois modos
  (empacotado: processo novo monta a UI; dev: janela recriada monta a UI com
  o workspace restaurado intacto).
- **Popups de select sem o fechamento instantâneo do Electron/Linux**
  (2026-12-16): o `<select>` nativo podia abrir e fechar na mesma hora ao
  clicar no meio do campo (só a setinha funcionava). Todos os selects agora
  usam o dropdown próprio `SeletorPesquisavel` (`data-seletor-pesquisavel`),
  com rolagem estável, busca, teclado e `Esc` fechando só o menu; validado em
  E2E com clique real no centro do campo.

## 0.87.0 — 2026-12-16

### Novidades

- **Reordenar colunas no designer de tabelas** (2026-12-16): a aba Colunas
  ganhou alça de arraste à esquerda de cada linha, botões ↑/↓ à direita
  (ao lado da lixeira) e **Ordenar A–Z**. O `gerarAlter` emite
  `FIRST`/`AFTER` nas colunas cuja posição muda (só nelas, e também em
  `ADD COLUMN` no meio/começo e `CHANGE COLUMN` renomeado+movido), sem
  reescrever a tabela inteira. `DialogoDesignerTabela.tsx`,
  `designer-sql.ts`, `i18n.ts`; testes em `tests/designer-indice.test.ts`.

- **Abrir SSH no terminal pelo dock** (2026-12-16): botão direito no card
  (ou num túnel) da conexão no dock de túneis oferece **Abrir SSH no
  terminal** — abre o emulador do sistema (konsole/gnome-terminal/…)
  já conectado pelo salto e com a chave do perfil, para comandar no
  servidor (sem `-L`/`-R`, já ativos no app) — e **Copiar comando SSH**,
  esse sim com jump e todos os forwards ativos, reproduzindo a sessão
  completa colada num terminal. Nada de terminal embutido.
  `db/ssh-terminal.ts`,
  `db/sessoes.ts`, `DockTuneis.tsx`, `shared/tunel.ts`.

- **Duplicar conexão existente** (2026-12-16): botão de duplicar na lista
  de conexões (entre editar e remover) cria uma cópia completa no processo
  principal — senha, chave SSH e TLS herdados, nome `… (cópia)` /
  `… (cópia 2)`, logo abaixo da origem — e já abre o formulário da cópia
  para ajustar host/usuário/SSH antes de conectar, sem redigitar segredo
  nenhum — e **Cancelar** descarta a cópia na hora (salvar/conectar a
  mantêm). `perfis.ts`, `ipc.ts`, `preload/index.ts`, `TelaConexoes.tsx`,
  `App.tsx`.

### Correções

- **Banco fantasma da aba não trava mais a execução** (2026-12-16):
  aba restaurada com banco que não existe mais cai para o selecionado ao
  conectar; erro 1049 (`Unknown database`) na execução relê a lista de
  bancos e limpa o banco morto das abas, e trocar de banco na árvore
  limpa o erro anterior. `App.tsx`.

- **BLOB com texto abre como texto editável** (2026-12-16): o diálogo de
  conteúdo decidia “binário” só pelo tipo da coluna, então BLOB guardando
  texto mostrava dump hexadecimal somente-leitura (a grade e o hint já
  exibiam o texto certo). Agora o conteúdo manda: texto UTF-8 legível
  abre como editor (confirmar grava o texto de volta), imagem e binário
  de verdade seguem no dump hex. `DialogoConteudoCelula.tsx`,
  `GradeResultado.tsx`, `shared/hex-dump.ts`.

## 0.86.1 — 2026-12-16

### Correções

- **Importação com destino escolhido reescreve nomes qualificados**
  (2026-12-16): dumps do próprio app qualificam INSERTs e triggers com o
  banco de origem (`` `banco_origem`.`tabela` ``); ao importar para um
  banco novo/selecionado, esses comandos iam para o banco original —
  chave duplicada lá, “tabela não existe” no destino. Agora os
  qualificadores dos bancos do próprio arquivo são reescritos para o
  destino. `main/importar/sql.ts`, `shared/sql.ts`.

## 0.86.0 — 2026-12-16

### Novidades

- **Duplo clique na árvore copia o nome para o editor** (2026-12-16):
  duplo clique em banco, tabela/view, rotina, trigger, coluna ou índice
  agora copia o nome para a área de transferência e insere no editor da
  aba ativa (sem editor montado, abre consulta nova com o texto). Abrir
  dados/definição segue no **Enter** (e no menu de contexto).
  `ArvoreObjetos.tsx`, `BarraLateral.tsx`, `PainelConexao.tsx`, `App.tsx`.

- **Importação de dump respeita o banco escolhido e analisa o arquivo**
  (2026-12-16): ao escolher o arquivo, a tela mostra o que foi detectado
  no início dele — bancos de `USE`/`CREATE DATABASE`/`DROP DATABASE` (em
  qualquer forma: crases, espaços, comentários), nomes qualificados,
  charset (`SET NAMES`), versão do servidor de origem e data de
  modificação — e explica o efeito da seleção. Banco **selecionado** (ou
  **novo**, digitado na hora e criado se não existir) tem prioridade: os
  `USE`/`CREATE`/`DROP DATABASE` do arquivo são ignorados em vez de
  trocar o destino no meio; sem seleção, valem os comandos do script. O
  `USE` detectado existente é pré-selecionado; nomes qualificados só contam
  em posição de tabela (FROM/JOIN) — `@@GLOBAL.*` de cabeçalho e
  `alias.coluna` não são bancos — e, com destino escolhido, os qualificadores
  dos bancos do próprio arquivo são **reescritos** para o destino (INSERTs e
  triggers de dumps como o nosso vêm como `` `banco_origem`.`tabela` `` e
  antes iam para o banco original: chave duplicada lá, “tabela não existe”
  no destino). `main/importar/sql.ts`,
  `shared/sql.ts`, `DialogoImportarSql.tsx`; testes em
  `tests/dump-importacao.test.ts`.

### Correções

- **CREATE/DROP DATABASE atualiza a árvore sozinho** (2026-12-16):
  `bancoDoDdl` reconhece o nome do banco nesses comandos, o App relê a
  lista de bancos da conexão (e limpa a seleção/esquema se o banco sumiu)
  e a árvore poda o estado de bancos fora da lista — o nó criado aparece
  e o dropado some sem recarregar, e um DROP feito por fora não deixa
  mais o erro *Unknown database* grudado a cada reload. `sql.ts`,
  `App.tsx`, `ArvoreObjetos.tsx`.

- **Salvar sem extensão anexa a do formato** (2026-12-16): o diálogo
  nativo de salvar devolvia o nome digitado sem extensão (no Linux), e o
  arquivo exportado ficava sem `.xlsx`/`.sql`/`.ohmysql` mesmo com o
  filtro informando o tipo. O wrapper de salvar anexa a extensão do
  `defaultPath` quando o caminho não tem nenhuma (extensão digitada é
  respeitada). `dialogo-nativo.ts`, `dialogo-nativo-electron.ts`,
  `arquivo.ts`.

- **Campos numéricos do resultado voltam como números** (2026-12-16): a
  conexão usa `bigNumberStrings`, então DECIMAL/BIGINT chegavam como
  texto — sem alinhamento à direita na grade e como célula de texto no
  XLSX. A montagem do resultado reconverte por tipo de campo quando é
  seguro (inteiro seguro / decimal com até 15 dígitos significativos;
  acima disso o texto exato é preservado) e o XLSX grava célula
  numérica. `db/consulta.ts`, `shared/sql.ts`, `exportar/grade.ts`.

## 0.85.0 — 2026-12-16

### Novidades

- **Lote continua após erro de instrução** (2026-12-15): executar vários
  comandos de uma vez (seleção ou script inteiro) agora roda **todos**,
  mesmo com falhas no meio — o resultado traz a contagem
  (*N de M executadas; K falharam*) e a lista das que falharam com a
  linha de cada uma no painel acima da grade; o histórico registra como
  “falha” com o resumo. `ALTER TABLE ADD COLUMN` de coluna já existente
  (1060) e `DROP COLUMN` de coluna inexistente (1091) aparecem no painel
  como qualquer erro, mas não param o lote nem disparam a restauração de
  objetos tocados (o estado já é o desejado).
  Cancelar (KILL) ou perder a conexão interrompe o
  lote e descarta o parcial. Scripts com DDL também continuam — se objetos
  de rotina/view tiverem sido tocados, são restaurados ao final quando
  houve erro (falha na restauração volta a lançar o erro composto).
  `db/consulta.ts`,
  `App.tsx`, `PainelConexao.tsx`.

## 0.84.0 — 2026-12-15

### Novidades

- **Destino escolhível no túnel manual do diálogo** (2026-12-15): o
  formulário de ativar túnel avulso no diálogo do túnel SSH agora tem
  endereço/porta de **destino** editáveis (pré-preenchidos com o banco do
  perfil), em vez de sempre apontar para o banco — e o dock mostra o
  destino efetivo escolhido, com as duas portas coloridas. Cada túnel
  manual ativado vira um card igual aos cadastrados na lista do diálogo
  (com liga/desliga próprio) e vários podem coexistir (ids `manual-*`); a
  escuta virou seletor de três modos (loopback, `-g` ou IP específico) no
  lugar do campo de IP livre. `DialogoTunel.tsx`,
  `db/sessoes.ts`, `ipc.ts`, `preload/index.ts`.

### Correções

- **Dock de túneis agrupado por conexão** (2026-12-15): em vez de uma
  linha solta por túnel, o dock mostra um card por conexão (nome da
  conexão no cabeçalho) com os encaminhamentos dela dentro (porta colorida
  e seta ao destino, sem repetir o IP local de escuta) — e o botão `+` do
  card abre o diálogo do túnel daquela
  conexão, onde dá para adicionar/ligar/desligar túneis.
  `DockTuneis.tsx`, `App.tsx`, `DialogoTunel.tsx`.

- **Túnel duplicado no dock e fantasma ao desligar** (2026-12-15): um
  encaminhamento `-L` cadastrado aparecia duas vezes (endpoint legado +
  item registrado) e, ao desligar, a entrada legada ficava ativa para
  sempre, sem controle. O dock deduplica os dois mapas, desligar limpa o
  endpoint correspondente, o `info` do túnel é recalculado dos ativos e
  o formulário manual some quando há cadastrados. `App.tsx`,
  `db/sessoes.ts`, `DialogoTunel.tsx`.

## 0.83.0 — 2026-12-15

### Novidades

- **Encaminhamentos múltiplos `-L`/`-R` no perfil SSH** (2026-12-15): a
  seção SSH da conexão agora cadastra vários encaminhamentos
  pré-configurados (tipo, escuta e destino), que sobem automaticamente ao
  conectar — `-L` alcança destinos através do SSH e `-R` expõe um serviço
  local no servidor SSH (porta 0 deixa o servidor escolher). O diálogo do
  túnel lista cada um com estado e liga/desliga; o legado de porta única
  ao conectar continua funcionando e migra para a lista ao salvar.
  `db/ssh.ts`, `db/sessoes.ts`, `perfis.ts`, `shared/tunel.ts`,
  `ModalPerfil.tsx`, `DialogoTunel.tsx`; testes em
  `tests/encaminhamentos.test.ts`.
- **Detecção de porta em uso nos encaminhamentos** (2026-12-15): se a
  porta de escuta configurada estiver ocupada, o encaminhamento sobe
  automaticamente na próxima livre (no `-L` local e no `-R` do servidor,
  até +100/+20 tentativas) em vez de falhar — a porta efetiva aparece no
  diálogo do túnel com o aviso *“porta ajustada”*. `db/ssh.ts`,
  `DialogoTunel.tsx`.

## 0.82.0 — 2026-12-15

### Novidades

- **EXPLAIN visual no editor** (2026-12-14): o menu de contexto do editor
  ganhou **Explicar**, que mostra o plano de execução em tabela (acesso,
  chave, linhas, custo; varredura completa em destaque) a partir do
  `EXPLAIN FORMAT=JSON`; em servidores pré-5.6 (ex.: MySQL 5.1) cai para
  o plano tabular. Para UPDATE/DELETE/INSERT…SELECT o app tenta primeiro o
  EXPLAIN **nativo** da instrução original (o plano convertido diverge em
  casos-limite: o SELECT prova WHERE impossível lendo a tabela const, o
  DELETE nativo estima 1 linha) e só cai para o SELECT equivalente quando
  o servidor recusa (5.1) — a instrução nunca executa, então dispensa o
  gate de produção. WHERE impossível vira aviso destacado no diálogo, e
  acessos sem condição de junção (produto cartesiano) ganham banner
  próprio, enquanto BNL com condição vira selo “join buffer”; confronto
  com base realista (JOINs internos/LEFT, índices e CROSS JOIN) conferiu
  o plano contra o EXPLAIN direto do cliente. A apresentação é em tabela
  compacta na ordem do join (como o EXPLAIN nativo, com loops, filtrado,
  custo e condição em colunas e o excedente do JSON nos detalhes
  expansíveis por linha), com atalho **Ctrl+Shift+E** e item no menu de
  contexto depois de Formatar script — longe dos executar. A base
  sintética de confronto virou fixture versionada
  (`tests/fixtures/explain-teste.sql`). A
  tela de **ajuda** entrou no tamanho padrão
  (`h-[90vh]`, `max-w-5xl`). `shared/explain.ts`, `DialogoExplain.tsx`,
  `EditorSQL.tsx`, `PainelConexao.tsx`, `App.tsx`, `DialogoAjuda.tsx`;
  testes em `tests/explain.test.ts`.

- **"O que há de novo?" abre sozinho após atualizar** (2026-12-14): na
  primeira abertura depois de uma atualização, o app mostra as notas da
  nova versão uma única vez (a versão vista fica no `config.json`); e a
  célula BLOB agora exibe **sempre o tamanho real** (ex.: `64K`), com o
  total indo sufixado na prévia (`…[64170]`). `App.tsx`, `main/config.ts`,
  `main/db/consulta.ts`, `GradeResultado.tsx`, `shared/hex-dump.ts`.


- **Histórico persistente por conexão** (2026-12-14): as operações
  executadas agora ficam em `historico.json` (por perfil salvo, escrita
  atômica), com retenção das **últimas 500** e de até **7 dias** — o
  histórico sobrevive a reinícios e pode ser reaberto numa consulta pelo
  botão **Abrir na consulta** de cada entrada. Fica fora do backup
  `.ohmysql` de propósito. `main/historico.ts`, `shared/historico.ts`,
  `App.tsx`, `HistoricoOperacoes.tsx`; testes em `tests/historico.test.ts`.

- **Tamanho único de janela (o do Dump)** (2026-12-14): configurações,
  importar SQL/CSV, listas de conexões e favoritos, cadastro de conexões,
  cadastro de favoritos e copiar banco passaram ao tamanho do dump de
  banco (`h-[90vh]`, `max-w-5xl` — 90% da altura da janela principal); o cadastro de favorito virou
  formulário em coluna com áreas roláveis nesse quadro.

- **Aparência da árvore por conexão** (2026-12-14): o formulário de conexão
  ganhou a seção **Aparência** (última da sidebar) com linhas próprias para
  a cor de fundo e a cor da fonte da árvore de objetos daquela conexão —
  aplicadas só na árvore dela, sem tocar o tema global; sem escolha manual,
  a cor da fonte acompanha o contraste do fundo (`corDeContraste`); salvar
  sem conectar atualiza a árvore aberta na hora. As telas de conexões,
  favoritos e o cadastro passaram ao tamanho da tela de configurações
  (`max-w-5xl`, `h-[min(88vh,760px)]`). `ModalPerfil.tsx`,
  `ArvoreObjetos.tsx`, `BarraLateral.tsx`, `main/perfis.ts`,
  `shared/cores.ts`.

### Correções

- **Perfil novo sem senha era bloqueado pelo formulário** (2026-12-15):
  a validação exigia senha não vazia em cadastro novo, impedindo conectar
  em servidores locais sem senha (ex.: MySQL descartável de teste).
  Senha vazia agora é aceita e grava sem senha cifrada.
  `ModalPerfil.tsx`.

- **Menu de contexto preso à tela e Expandir em primeiro (F11)**
  (2026-12-14): o menu media a altura por estimativa (30px/item) e, perto
  da borda inferior, abria para fora escondendo as últimas opções — agora
  mede a caixa real e prende na viewport (com rolagem se passar da altura).
  O item Expandir/Restaurar do editor foi para o primeiro da lista com
  atalho F11.

## 0.81.0 — 2026-12-14

### Novidades

- **Listas de conexões e favoritos em modo compacto** (2026-12-14): as duas
  telas ganharam um botão de alternância no cabeçalho (ícone de lista, estado
  salvo no `localStorage`). No modo compacto cada conexão ocupa uma linha
  (chip da pasta com a cor e largura limitada, ponto de estado, nome, selos
  PROD/ABERTA e `usuário@host:porta · banco` com largura limitada) e cada
  favorito também (chip da pasta com a cor, título, prévia do SQL em uma linha
  e **Load**, sem observações e seletor de pasta). O modo confortável continua
  igual. `TelaConexoes.tsx`, `TelaFavoritos.tsx`, `lib/vista-compacta.ts`,
  i18n.

- **Pastas de favoritos com cor** (2026-12-14): o formulário de criar/editar
  pasta na tela de Favoritos ganhou o mesmo seletor de cor do formulário de
  conexões (paleta, cores personalizadas, Hex/Mixer) e a sidebar mostra o
  ícone na cor da pasta; pastas antigas recebem a cor padrão, a importação de
  backup normaliza a cor e o caminho de criação rápido no diálogo de favorito
  usa o padrão. `TelaFavoritos.tsx`, `main/favoritos.ts`, `shared/tipos.ts`,
  `App.tsx`, i18n.

- **Imagem do BLOB em tamanho real** (2026-12-14): a aba Imagem carrega a
  imagem no tamanho natural (com rolagem quando passa da janela) e o clique
  alterna para caber na janela (zoom-in/zoom-out), sem esticar pixéis.
  `DialogoConteudoCelula.tsx`.

### Correções

- **Fixtures do formatador quebravam no Windows (CRLF)** (2026-12-14): o
  checkout do Windows converte os `.sql` das fixtures para CRLF e o
  comentário de bloco do formatador preservava o `\r`; o teste agora
  normaliza as quebras e o tokenizador normaliza comentários multilinha.
  `tests/formatador-fixtures.test.ts`, `shared/formatador-sql.ts`.

- **Imagem de BLOB não aparecia sem PK no resultado** (2026-12-14):
  `SELECT foto FROM sef` (sem a chave primária nas colunas) nunca buscava
  o hex completo — a prévia de 24 bytes não decodifica a imagem e ela
  sumia. A busca agora localiza a linha pelo prefixo da prévia quando a
  PK não está no resultado. `db/edicao.ts`, `GradeResultado.tsx`, `ipc.ts`.


- **Credencial SSH errada no jump travava em "conectando"** (2026-12-14):
  na falha de autenticação, o `destroy()` do cliente ssh2 rodava antes do
  `reject` e podia lançar do finalize do zlib — a abertura nunca assentava
  e o spinner da lista de conexões não saía. A falha agora rejeita primeiro
  (destroy protegido) e o canal do jump tem timeout de 20 s.
  `db/ssh.ts`, `shared/i18n.ts`.


- **Fechar conexão SSH com jump estourava `Invalid Zlib instance`**
  (2026-12-14): erro não capturado do ssh2 ao finalizar o canal depois do
  disconnect com compressão ativa. O fechamento do túnel agora desconecta
  os clientes SSH antes de derrubar os servidores locais, o `destroy()` de
  canal não propaga, e o processo principal filtra só esse erro conhecido
  (`ehErroZlibSsh2`). `db/ssh.ts`, `shared/erros-ssh.ts`, `index.ts`; testes
  em `tests/ssh-zlib.test.ts`.

- **Trocar de banco na árvore não mudava a execução da aba** (2026-12-14):
  abrir um arquivo `.sql` gravava o banco daquele momento na aba e a
  execução o preferia ao selecionado — trocar para outro banco na árvore
  (marcando-o e mostrando-o no rodapé) continuava executando no antigo
  (`teste.produto não existe`). A seleção na árvore e o `USE <db>`
  executado agora propagam o banco para todas as abas de consulta
  (`aplicarBancoConexao`); abas de edição de objeto são marcadas
  `bancoFixo` (o `CREATE` delas é sem qualificador e depende do banco da
  aba) e não propagam — inclusive as restauradas de versões anteriores,
  detectadas pelo cabeçalho `-- Edit:`. O script seguro foi reverificado:
  com DROP executado e CREATE inválido em seguida, a rotina original é
  restaurada no banco da aba (não no selecionado na árvore). `App.tsx`,
  `tipos-ui.ts`, `tipos.ts`, `abas-conexao.ts`.

## 0.80.0 — 2026-12-14

### Novidades

- **Prévia de imagem em campo BLOB** (2026-12-14): se os bytes do BLOB forem
  uma imagem conhecida (PNG, JPEG, GIF, BMP, WEBP, TIFF, ICO), a janela de
  conteúdo tem abas **Imagem/Texto** (imagem primeiro, quando o BLOB é uma
  imagem) em janela de tamanho fixo igual à de atualizações, como no
  SQLyog; na grade, a célula BLOB binária exibe `(Binary/Image)` (ou
  `(Binary)`) em vez dos bytes crus, com o tamanho quando ele cabe na
  prévia. `shared/imagem-blob.ts`, `DialogoConteudoCelula.tsx`; testes em
  `tests/imagem-blob.test.ts`.

- **Conteúdo de célula em janela própria** (2026-12-14): editar coluna
  TEXT/BLOB/JSON (Enter, F2, duplo clique ou *Ver conteúdo…* no menu) abre
  uma janela com o texto completo e quebras de linha, em vez do input de
  uma linha da grade; BLOB binário aparece como dump hexadecimal com o
  conteúdo completo buscado no banco (a grade guarda só prévia de 24
  bytes). O menu de contexto da grade ganhou **Definir como NULL**.
  `DialogoConteudoCelula.tsx`, `GradeResultado.tsx`, `db/edicao.ts`
  (`valorCelulaGrande`), `shared/hex-dump.ts`; testes em
  `tests/hex-dump.test.ts`.

- **Autocomplete de rotinas no editor** (2026-12-14): `CALL <prefixo>`
  completa procedures do banco da aba (inclusive com `Ctrl+Espaço` logo
  após o `CALL`), nome de function completa em expressões e, com prioridade
  menor, nos demais contextos — sem perder a completação de
  tabelas/colunas/palavras-chave do `lang-sql`. Aceitar a sugestão insere a
  assinatura com os parâmetros (`sp_ola(p_nome)`), o primeiro já
  selecionado para digitar por cima. `EditorSQL.tsx` (`fonteRotinas`),
  `PainelConexao.tsx`, `main/db/metadados.ts`, `shared/completar-rotina.ts`;
  testes em `tests/completar-rotina.test.ts`.

- **Fixtures douradas do formatador** (2026-12-14): modelos SQL reais com a
  formatação esperada em `tests/fixtures/formatacao/` travam o F12 — se uma
  mudança alterar a saída, o teste mostra esperado × atual e a nova
  formatação só entra com `ATUALIZAR_FIXTURES=1 npm test`, após revisar o
  diff; toda fixture também precisa ser idempotente.

- **Menu de contexto no editor** (2026-12-14): botão direito no editor abre
  Recortar/Copiar/Colar/Selecionar tudo, Desfazer/Refazer, Executar
  instrução ou seleção (F9) e script inteiro (Shift+F9), Formatar seleção
  ou instrução (F12), Formatar script, Localizar (Ctrl+F) e
  Expandir/Restaurar editor — com atalhos exibidos e as desabilitadas
  conforme a seleção. `EditorSQL.tsx`,
  `MenuContexto.tsx`.
- **Menu de contexto nos resultados** (2026-12-14): na grade, copiar célula
  (a do botão direito vira a ativa), copiar linhas selecionadas, selecionar
  todas e expandir/recolher; no texto, copiar seleção, copiar tudo e
  selecionar tudo — e o `Ctrl+A` com foco no resultado seleciona só o
  resultado, não a interface inteira. `GradeResultado.tsx`,
  `ResultadoTexto.tsx`.


### Correções

- **Duplo clique no rodapé do resultado selecionava o botão** (2026-12-14):
  no modo texto, o segundo clique marcava o rótulo de *Copiar texto* em vez
  de só alternar a tela cheia; o rodapé agora é `select-none` e limpa a
  seleção antes de expandir (vale para a grade também).
  `ResultadoTexto.tsx`, `GradeResultado.tsx`.
- **F12 desconfigurava rotinas e espaçava `@@`** (2026-12-14): selecionar tudo
  e formatar uma `CREATE PROCEDURE` colapsava cada instrução do corpo numa
  linha só (e refazer não mudava nada) e separava `SET @@sql_mode` em
  `SET @ @ sql_mode`. Cada instrução interna agora recebe o layout de
  cláusulas (com a lista do INSERT quebrada) composto com o recuo do bloco,
  tipos com parâmetros ficam colados fora do `CREATE TABLE` também, e
  `@nome`/`@@nome` são um token só. `shared/formatador-sql.ts`; testes em
  `tests/formatador.test.ts`.



- **Cópia de banco listava só tabelas/views** (2026-12-14): rotinas, triggers
  e eventos não apareciam no diálogo e eram descartados pelo processo
  principal mesmo quando selecionados. A listagem de dump e cópia foi
  extraída para um helper único (`lib/objetos-dump.ts`, tabelas/views +
  complementos), eliminando a duplicidade que causou a correção parcial
  anterior; na cópia, triggers continuam começando desmarcados (o caminho
  padrão é a caixa *copiar triggers associados*). `DialogoCopiarBanco.tsx`,
  `DialogoDumpBanco.tsx`, `dump/copiar.ts`.
- **ADD COLUMN e afins não maiusculizavam ao digitar** (2026-12-14):
  `ALTER TABLE ... add column ...` ficava em minúsculas porque ADD/COLUMN (e
  outras palavras comuns de DDL/DML e tipos) não estavam no conjunto de
  palavras-chave do editor; o formatador também separava `VARCHAR (32)`. O
  conjunto foi ampliado (ADD, COLUMN, MODIFY, CHANGE, RENAME, CASCADE,
  SIGNAL, tipos como MEDIUMTEXT/BIT...) e tipos com parâmetros voltaram a
  ficar colados ao parêntese no F12. `shared/formatador-sql.ts`; testes em
  `tests/formatador.test.ts`.

## 0.79.0 — 2026-12-13

### Segurança

- **Auditoria pré-release** (2026-12-13): `frame-ancestors` removido da CSP
  (diretiva ignorada em `<meta>`, gerava erro de console); `setWindowOpenHandler`
  das janelas principal e de debug só aceita `http(s):` no `openExternal`;
  `metadados.obterDefinicao` e `exportarGrade` validam tipo/formato em vez de
  interpolar `undefined` no SQL/diálogo. `electron.vite.config.ts`,
  `src/main/index.ts`, `src/main/janela-debug.ts`, `src/main/db/metadados.ts`
  e `src/main/exportar/grade.ts`.

### Conexões

- **Abas salvas na conexão** (2026-12-13): as abas de uma conexão podem ser
  guardadas com o perfil dela, fora do workspace — pelo botão direito na aba
  da conexão (**Salvar abas nesta conexão**) ou, ao fechar a conexão com
  alterações, pela opção **Salvar abas nesta conexão e fechar** do diálogo
  (guarda até as abas sujas, sem gravar arquivo). O snapshot (`abas-conexao.json`,
  com banco selecionado e aba ativa) volta ao abrir o perfil de novo, desde
  que nenhuma outra instância dele esteja aberta — e sobrevive a descartar/
  desativar o workspace e entra no backup. A aba ganha um selo quando tem
  snapshot, e o menu permite **esquecer** as abas guardadas. Novo
  `main/abas-conexao.ts` + `shared/abas-conexao.ts` (IPC `abasConexao:*`),
  `DialogoFecharAbas.tsx`, `BarraConexoes.tsx`, `App.tsx` e `i18n.ts`; teste
  unitário em `tests/abas-conexao.test.ts`.

- **Formulário de conexão em abas** (2026-12-11): o cadastro ganhou a sidebar
  **Conexão/SSH** no padrão das configurações; os campos de túnel, jump host e
  porta local ficam na seção SSH. A seção Conexão ganhou o seletor de **pasta**,
  com criação de pasta na hora (nome e cor). Ao abrir uma nova conexão a partir
  de uma pasta selecionada, o formulário já vem com ela marcada.
  `ModalPerfil.tsx`, `TelaConexoes.tsx`, `App.tsx` e `i18n.ts`.
- **Cor personalizada** (2026-12-11): os seletores de cor da conexão, das
  pastas e do editor de temas usam um popover com abas **Hex** e **Mixer**
  (quadrado de saturação/valor + faixa de matiz), campo hexadecimal,
  **Aplicar** e **Conta-gotas** (`EyeDropper`). As cores aplicadas entram na
  linha de bolinhas, marcadas com um ponto, e ficam em
  `Preferencias.coresPersonalizadas` (`config.json`, até 8, incluídas no
  backup). O popover lista as cores salvas para aplicar, substituir pela cor
  atual ou excluir. `SeletorCor.tsx`, `shared/cores.ts`, `ModalPerfil.tsx`,
  `TelaConexoes.tsx`, `DialogoEditorTema.tsx`, `main/config.ts` e `App.tsx`.
- **Salvar sem conectar no cadastro de conexão** (2026-12-12): o formulário
  ganhou o botão **Salvar** ao lado do Conectar — persiste e fecha, atualizando
  cor/pasta/marca de produção nas abas já abertas sem reconectar nem abrir
  sessão nova. O Conectar continua direto quando o perfil já está salvo sem
  alterações e perguntando salvar/conectar-sem-salvar quando novo ou alterado.
  `ModalPerfil.tsx`, `App.tsx` (`salvarPerfil(perfil, conectar)`).

### Correções

- **Alinhamento do editor de índices** (2026-12-13): o cabeçalho do índice
  (nome, *Unique*, lixeira) e cada parte (coluna, prefixo/expressão, remover)
  usam a mesma grade de colunas, então os campos e os botões ficam alinhados
  entre linhas e entre índices; o cartão acompanha o conteúdo em vez de esticar
  até a borda. `DialogoDesignerTabela.tsx`.

- **Diálogos nativos sem duplicidade** (2026-12-13): abrir/salvar/importar,
  backup, tema, TLS e chave SSH usam uma trava global no processo principal e
  são abertos como **modal da janela ativa**; enquanto um diálogo do SO está
  aberto, cliques repetidos recebem `canceled` e não abrem outra instância.
  `dialogo-nativo.ts`/`dialogo-nativo-electron.ts`; teste unitário.
- **Dump/backup lento e Cancelar sem efeito** (2026-12-13): o dump de banco
  e a cópia entre bancos liam os dados na conexão principal da sessão
  (consultas da UI enfileiravam atrás do streaming e destruir o stream no
  cancelamento podia derrubar a sessão). Agora usam conexão dedicada por
  operação: cancelar emite `KILL QUERY` na thread do dump (via pool de
  metadados) e encerra na hora, sem tocar na sessão; as linhas vêm como
  array (`rowsAsArray`), o progresso é limitado a um evento por 200ms e o
  escritor usa buffer de 1MB. O botão Cancelar mostra “Cancelando…”
  enquanto a operação encerra. No modo linha, as linhas agora se acumulam
  em memória (descarga a cada 8 MB, o tamanho de um pacote MySQL padrão;
  medido: 100 mil linhas/22 MB em ~0,56 s contra 0,60 s com 256 KB — a
  escrita não é o gargalo de um dump remoto). A leitura é um `SELECT *`
  puro em streaming, **sem `ORDER BY`**: ordenar pela PK fazia o servidor
  montar a tabela inteira (filesort) antes da primeira linha — num caso real
  remoto foram 111 s para as primeiras 2.000 linhas. O SQLyog lê do mesmo
  jeito. Tabelas com e sem chave primária seguem o mesmo caminho; o
  progresso vem por descarga (linhas e MB) e há log opcional
  (`OHMY_DUMP_DEBUG=1`). A descarga no arquivo passou a ocorrer a cada 5 s
  (menos syscalls; a tela atualiza a cada 500 ms sem tocar no arquivo) e o
  túnel SSH agora negocia **compressão zlib** (`zlib@openssh.com`/`zlib`),
  que reduz bastante o tráfego de dumps/resultados texto — o protocolo
  MySQL do mysql2 não comprime — mas, na verdade, **comprime**: conexões
  com host remoto agora usam `compress: true` (protocolo comprimido do
  mysql2), o que vale para dump, cópia, resultados grandes e metadados; em
  loopback fica desligado (medição local: 187 ms sem × 416 ms com). Com cabeçalho do INSERT
  pré-computado por tabela e escape rápido para texto simples; o progresso conta
  objetos concluídos sobre o total selecionado (começa em 0/total) e as
  checkboxes são desabilitadas durante a exportação. O backup `.ohmysql`
  trocou `scryptSync`/`gzipSync` por versões assíncronas (formato do
  envelope inalterado).
  `dump/banco.ts`, `dump/copiar.ts`, `backup.ts` e os diálogos.
- **Dump listava só tabelas** (2026-12-13): o diálogo do dump consultava
  apenas `schema.objetos` (SHOW FULL TABLES), então views, rotinas, funções,
  triggers e eventos ficavam de fora — e o main filtrava a seleção sobre a
  mesma lista curta, descartando-os mesmo se enviados. Agora diálogo e
  `exportarBanco` unem `listarObjetos` com `listarComplementos`, e o dump
  exporta os seis tipos (verificado com banco de teste contendo um de cada).
  `DialogoDumpBanco.tsx` e `dump/banco.ts`.
- **Dump: opções lembradas, parcial ao cancelar e última pasta** (2026-12-13):
  o diálogo do dump guarda modo, estilo de INSERT, todas as opções e o
  `max_allowed_packet` em `config.json` (`Preferencias.dumpOpcoes`, validado
  na leitura) e os restaura na próxima abertura. Ao cancelar, o app pergunta
  se mantém a parte já gravada (padrão **Manter arquivo parcial**, com
  trailer avisando que foi interrompido) ou descarta e apaga; o resultado
  mostra o caminho do parcial. E todos os diálogos de arquivo (dump, backup
  exportar/importar, exportação da grade, INSERTs, abrir/salvar `.sql`,
  importar SQL e temas) passam a abrir na **última pasta usada** naquela
  operação (`Preferencias.ultimasPastas`), em vez de cair em Documentos —
  que em Linux sem `XDG_DOCUMENTS_DIR` resolve para Downloads.
  `main/pastas.ts`, `dump/banco.ts`, `backup.ts`, `exportar/*`, `arquivo.ts`,
  `ipc.ts`, `temas/repositorio.ts`, `config.ts` e o diálogo do dump.
- **Material de candidatura ao SignPath** (2026-12-13): política de assinatura
  pública (`CODE_SIGNING_POLICY.md` — o que é assinado, papéis, aprovação
  manual, verificação de build, revogação e atribuição do provedor),
  `PRIVACY.md` (sem telemetria; o que fica local e quando há rede),
  `CODE_OF_CONDUCT.md` e `docs/assinatura-signpath.md` (pré-requisitos,
  checklist do formulário, passos após aprovação e modelo de workflow com
  `signpath/github-action-submit-signing-request@v2`). README, índice de docs e
  notas de release apontam para a política.
- **Confiança e integridade dos releases** (2026-12-13): as releases passam a
  publicar **SHA-256** (`SHA256SUMS.txt`) e **atestação de proveniência**
  (build provenance) dos binários e do arquivo de hashes, verificáveis com
  `sha256sum -c` e `gh attestation verify`; as notas ganham a seção de
  verificação. Documentação nova: `docs/verificacao.md` (como conferir e o que
  fazer com o SmartScreen) e `docs/assinatura-windows.md` (opções e decisão de
  não pagar por certificado), além de `SECURITY.md` com relato privado.
  Endurecimento: janelas com `sandbox: true` e **CSP** injetada no build de
  produção (`electron.vite.config.ts`), sem afetar o dev. CI ganhou **CodeQL**
  (security-and-quality) e **Dependabot** (npm e actions). README e AGENTS
  atualizados.
- **Paginação opcional de resultados** (2026-12-13): o rodapé da grade ganhou
  **Páginas**: com a opção ligada, a consulta vira `LIMIT n OFFSET m` e o
  rodapé mostra **‹ Página N ›** (o campo **Linhas** passa a ser
  **Linhas/página**). A próxima página é detectada buscando uma linha a mais
  (sem `COUNT(*)`), então o botão desabilita na última. Só vale para **SELECT
  único sem LIMIT próprio** (`shared/sql.ts: adicionarPaginacao`/`paginavel`,
  mesmos critérios de `adicionarLimite`); scripts, `SHOW`, `CALL` e consultas
  com `LIMIT` mantêm o comportamento antigo. Trocar o tamanho da página, recarregar
  (`reexecutarResultado`) e editar a grade preservam a página; um `F9` novo
  volta para a página 1. `App.tsx`, `PainelConexao.tsx`, `GradeResultado.tsx`,
  `tipos-ui.ts` e `tests/paginacao.test.ts`. Validado no app com 300 linhas e
  página de 10: página 1 começa no id 1, a 2 no id 11 e a volta mantém o
  estado.
- **Sintaxe dos temas `.tmTheme` importada** (2026-12-13): temas TextMate/
  Sublime (plist XML) agora entram com **interface e sintaxe**, não só a
  paleta. `shared/plist.ts` lê o XML (`dict`, `array`, `string`, `integer`,
  `real`, boolean, entidades e CDATA); `shared/tmtheme.ts` traduz as cores
  globais (`background`, `foreground`, `caret`, `selection`, `lineHighlight`,
  gutter, guias) e os `scope` com `foreground` para o formato do VS Code, que o
  conversor existente já entende. `corDoToken` passou a aceitar escopo genérico
  como prefixo do candidato (`string` → `string.quoted.double`), o que também
  melhora temas do VS Code com escopos curtos. O seletor de arquivo aceita
  `.tmTheme`/`.plist` e o nome do tema vem do `name` do plist. Validado
  importando um `.tmTheme` real: fundo `#282c34`, comentário `#5c6370`,
  palavra-chave `#c678dd` e string `#98c379` aplicados.
- **Editor de índices com prefixo e expressão** (2026-12-13): a aba **Índices**
  do designer deixou de ser um campo de colunas separadas por vírgula e virou
  um editor por partes: cada parte é uma coluna (com **Prefix** opcional em
  caracteres, para `TEXT`/`BLOB` e `VARCHAR` longos) ou uma **expressão**
  (`lower(email)`), com adicionar/remover e ordem preservada. O DDL sai como
  `` `col`(50) `` e `((expr))`; o designer lê `Sub_part`/`Expression` do
  `SHOW KEYS`. A validação bloqueia prefixo em coluna não textual, expressão
  com prefixo e expressão fora do MySQL 8.0.13+ (no MariaDB orienta coluna
  gerada). Corrigido de tabela: `validarTipo` recusava `INT(11)` legado e
  travava o **Aplicar** em tabelas antigas; a largura de exibição agora é
  aceita (o campo continua desabilitado). `shared/designer-sql.ts`,
  `main/db/designer.ts`, `DialogoDesignerTabela.tsx`, `shared/designer-tipo.ts`
  e `tests/designer-indice.test.ts`.
- **Formulário de conexão mais compacto** (2026-12-13): o checkbox **Senha
  antiga (pré-4.1)** saiu da linha própria e divide a linha do caption
  **DATABASE(S)**, à direita do rótulo (alinhado ao campo, sem empurrar o
  bloco de bancos para baixo). Com a linha a menos, o resumo de **SSL/TLS**
  aparece sem scroll. `ModalPerfil.tsx`.
- **TLS do MySQL configurável** (2026-12-13): o checkbox **SSL/TLS** virou uma
  seção com modos **Desligado**, **Preferir TLS**, **Exigir TLS** (aceita
  qualquer certificado — comportamento antigo), **Exigir e verificar CA** e
  **Exigir e verificar identidade**, além de CA/certificado do cliente/chave
  (mTLS, chave e passphrase cifradas no cofre) e **Nome do servidor (SNI)** para
  quando o host é IP/túnel. **Testar TLS** abre uma conexão e mostra versão,
  cifra, sujeito, emissor e validade do certificado. O mysql2 fixa o
  `servername` no host, então a checagem de nome é feita com
  `tls.checkServerIdentity`; `preferir` cai para conexão sem TLS quando o
  servidor não oferece. Perfis antigos com `ssl: true` continuam funcionando
  (`exigir`). Validado com servidor real: desligado/exigir/legado, CA sem e com
  CA, identidade com nome certo/errado, e mTLS com `REQUIRE X509` (recusado sem
  certificado, aceito com). `shared/tls.ts`, `main/db/sessoes.ts`,
  `main/perfis.ts`, IPC `conexoes:diagnosticoTls`/`escolherPem`,
  `CamposTls.tsx` e `tests/tls.test.ts`.
- **Verificação da chave do host SSH (known_hosts)** (2026-12-13): o túnel SSH
  agora valida a chave apresentada pelo servidor contra `~/.ssh/known_hosts`.
  Host desconhecido abre um diálogo com tipo da chave e fingerprint SHA-256,
  com **Confiar e salvar** (grava no `known_hosts`, o mesmo do `ssh`/`git`),
  **Confiar só nesta sessão** e **Cancelar**. Chave diferente da salva (ou
  `@revoked`) é **recusada** com os dois fingerprints e orientação para remover
  a entrada antiga; `@cert-authority` é ignorado. Suporta entradas com
  `[host]:porta`, curingas, negação `!` e hosts hasheados (`|1|...`).
  `shared/known-hosts.ts`, `main/db/ssh-known-hosts.ts`, `main/db/ssh.ts` e
  `tests/known-hosts.test.ts` (8 casos). Validado contra um servidor SSH real:
  host desconhecido salva e conecta, host conhecido conecta sem diálogo, chave
  trocada é recusada e “só nesta sessão” não grava nada.
- **`USE banco` atualiza a árvore e a aba** (2026-12-13): executar
  `USE backoffice181` mudava o banco só na conexão do servidor; a árvore
  continuava na base anterior e a próxima consulta voltava para ela (o app
  reenvia `USE` antes de cada instrução). Agora `bancoDoUse`
  (`shared/sql.ts`) reconhece a primeira instrução como `USE` (com comentários
  iniciais, backticks e caso misto) e `executarAba` atualiza
  `bancoSelecionado` e o banco da aba, respeitando a lista de bancos do perfil
  e o lock do debug. `App.tsx`, `shared/sql.ts` e `tests/use.test.ts`.
- **Correção: workspace podia ficar com 0 bytes** (2026-12-13): o caminho
  síncrono do `beforeunload` (`workspace:salvarAgora`) escrevia direto em
  `workspace.json`; um kill entre o truncate e o write deixava o arquivo vazio,
  sem `.tmp` para recuperar, e o app logava “Falha ao ler o workspace”. Agora
  **toda** gravação (assíncrona, síncrona e do encerramento) passa por
  `main/fs-atomico.ts` (`.tmp` + rename). Um arquivo inválido sem `.tmp` válido
  é renomeado para `workspace.json.invalido-<ts>` em vez de repetir o erro a
  cada arranque. `main/fs-atomico.ts`, `main/workspace.ts` e
  `tests/fs-atomico.test.ts`.
- **Importação de CSV/TSV** (2026-12-13): o botão de importar da barra
  superior virou um menu (**SQL script** × **CSV/TSV file**). O diálogo de CSV
  detecta o separador (`,` `;` tab `|`), mostra a prévia com cabeçalho e
  quantidade de colunas, aceita UTF-8/Latin-1, “vazio = NULL”, tabela nova com
  tipos inferidos (`BIGINT`/`DOUBLE`/`DATE`/`DATETIME`/`VARCHAR`/`TEXT`, com
  datas `dd/mm/aaaa`) ou tabela existente casando colunas pelo nome, e
  `TRUNCATE` opcional. A importação roda em lote dimensionado pelo
  `max_allowed_packet`, em conexão dedicada (`KILL QUERY` no cancelar), com
  progresso por linhas/bytes, ETA e “parar no primeiro erro” (desmarcado,
  isola as linhas ruins e continua). Parser em `shared/csv.ts` (aspas, `""`,
  CRLF e quebra de linha dentro do campo), IPC `importar:*Csv`,
  `DialogoImportarCsv.tsx` e `tests/csv.test.ts`.
- **Resultado em grade ou texto, com definição legível** (2026-12-13): o
  rodapé do resultado ganhou o alternador **Grade/Texto** no início da barra;
  no texto, **Copiar texto** fica na ponta direita, no lugar do Exportar. A barra do topo voltou a existir
  só para os múltiplos result sets, sem repetir o tempo (o rodapé já mostra). Em texto, o result set vira
  TSV (cabeçalho + linhas) e `SHOW CREATE` mostra o corpo da definição em
  parágrafo rolável, com **Copiar texto** — antes a definição de uma view/routine
  abria como uma única célula numa linha. Definições caem automaticamente em
  texto (`ehDefinicao`); a escolha da aba é mantida nas demais execuções
  (`AbaConsulta.modoResultado`). O botão **Texto** desabilita com edições
  pendentes na grade, para não descartá-las. `componentes/ResultadoTexto.tsx`,
  `PainelConexao.tsx`, `GradeResultado.tsx`, `App.tsx`, `shared/sql.ts`,
  `tipos-ui.ts`, i18n e `tests/definicao.test.ts`.
- **Estimativa de tempo (ETA) na cópia de banco e ajustes de progresso**
  (2026-12-13): a cópia agora soma `TABLE_ROWS` das tabelas selecionadas
  (instantâneo; InnoDB é aproximado) e envia `linhas` acumuladas +
  `linhasTotal`, então o diálogo mostra “N de ~total linhas” e “faltam cerca de
  X” (por linhas com dados, por objetos no modo só estrutura). O ETA aparece a
  partir de 0,6 s e o progresso é atualizado por tempo (250 ms) além de cada
  1.000 linhas, para cópias rápidas darem amostra cedo. A lógica foi extraída
  para `lib/estimativa-progresso.ts` e é compartilhada com o dump. No menu de
  contexto do banco, a seção **Create** agora mostra só o objeto criado
  (`+ Table`, `+ View`, `+ Procedure`, `+ Function`, `+ Trigger`, `+ Event`;
  `Table (designer)…`), sem repetir “Create” em cada item.
  `main/dump/copiar.ts`, `DialogoCopiarBanco.tsx`, `DialogoDumpBanco.tsx`,
  `ArvoreObjetos.tsx`, i18n e `tests/estimativa-progresso.test.ts`.
- **Correção: “Copy database” derrubava a conexão do usuário** (2026-12-13):
  a cópia usava a **sessão principal** como destino e enviava lotes de até 500
  linhas sem olhar o `max_allowed_packet`. Com tabelas de BLOB, o pacote passava
  do limite, o servidor encerrava a conexão (`write EPIPE`) e o app perdia a
  sessão — reproduzido com 800 linhas de 40 KB (31 MB): o thread do usuário
  morria com “Can't add new command when connection is in closed state”.
  Agora origem e destino usam **conexões dedicadas** (`copia-*`/
  `copia-destino-*`), o cancelamento emite `KILL QUERY` nas duas, o lote é
  dimensionado pelo `@@max_allowed_packet` do destino com a expansão real do
  protocolo (`shared/lote-insercao.ts`: Buffer em hex ~2×, texto utf8mb4) e
  conexão perdida aborta a cópia com erro em vez de virar “sucesso com
  avisos”. O mesmo teste de 31 MB agora copia 800/800 linhas sem tocar na
  sessão do usuário (mesmo thread, mesmo banco). `main/dump/copiar.ts`,
  `shared/lote-insercao.ts` e `tests/lote-insercao.test.ts`.
- **Faixa de debug no topo da janela principal** (2026-12-13): o único atalho
  para voltar ao depurador era um chip pequeno na `StatusBar`, fácil de não
  notar. Agora, enquanto a janela de debug existe, a principal mostra
  `BarraDebug` logo abaixo da barra superior: rotina, estado (âmbar quando
  pausada), linha pausada e o botão **Voltar ao depurador** (foco na janela de
  debug). O chip do rodapé continua. `componentes/BarraDebug.tsx`, `App.tsx`,
  i18n e E2E (faixa presente, com rotina/estado, botão e posição no layout).
- **Corrida ao preparar o engine (`PROCEDURE flush_events already exists`)**
  (2026-12-13): duas chamadas concorrentes de `garantirAmbiente` (React
  StrictMode monta o efeito duas vezes em dev; duas janelas também podem
  preparar juntas) checavam `information_schema.ROUTINES`, ambas viam a
  procedure ausente e a segunda estourava 1304. O preparo agora é serializado
  por uma fila no processo, usa `GET_LOCK('ohmy_dbg:setup')` entre instâncias e
  tolera 1304 no `CREATE` (a definição é a mesma). Reproduzido com duas
  chamadas simultâneas de `debug:preparar` sobre engine desatualizado e
  validado depois da correção. `main/db/debug.ts`.
- **Monitor leva direto à linha pausada; cópia com a janela em segundo plano**
  (2026-12-13): o botão **Monitor** agora ativa a conexão, foca/ativa a aba da
  rotina — abrindo a aba de edição automaticamente quando ela não existe (debug
  iniciado pela árvore) — e rola o editor até a linha pausada, que já vem
  destacada. Copiar result set/pilha/trace passou a usar o clipboard do
  processo principal (`areaTransferencia.escreverTexto`, IPC
  `area:escreverTexto`): `navigator.clipboard` falhava com a janela de debug em
  segundo plano (foco ia para a principal ao clicar em Monitor). E2E cobre
  Monitor e a linha destacada. `App.tsx`, `EditorSQL.tsx`, `DialogoDebug.tsx`,
  `main/ipc.ts`, `preload/index.ts`, `shared/tipos.ts` e docs.
- **Fluxo de edição do debug sem o terceiro editor** (2026-12-13): existiam
  três lugares de edição (aba do editor, cópia temporária do debug e o modal
  **Edit code**). O modal foi removido: **Edit code** agora transforma o
  próprio painel de código da janela de debug em editor, com **Cancelar** e
  **Reiniciar com edições** no cabeçalho. O restante do fluxo é o mesmo
  (`ddlEditado` reinicia do início com os parâmetros atuais e restaura a
  definição do servidor ao encerrar). `DialogoDebug.tsx` e E2E atualizado
  (editor inline, aplicar e cancelar).
- **Backup local do DDL original da sessão** (2026-12-13): além da tabela
  `ohmy_dbg.routines`, o app grava `debug-sessao-<id>.json` em `userData` com o
  DDL original de cada rotina da sessão. Se o schema/`routines` for apagado e
  o app cair, o próximo `garantirAmbiente` restaura as rotinas que ainda
  estiverem instrumentadas a partir desse arquivo (pulando sessões vivas) e o
  remove quando a restauração conclui. `main/db/debug.ts`.
- **Engine de debug resistente a schema/tabelas removidos (v18)** (2026-12-13):
  apagar objetos do `ohmy_dbg` durante uma sessão podia abortar a rotina do
  usuário com erro do engine e deixar o debug “pausado fantasma” até o timeout
  de 5 min. Agora: (1) todas as DMLs do engine (`trace`, `buffer_evento`,
  `checkpoint`, `enter_frame`/`leave_frame`, `flush_events`) têm handler de
  `SQLEXCEPTION` e a coleta degrada — perde-se evento, não a execução; (2) a
  pausa sonda `control` a cada iteração e, se ele sumiu, aborta na hora com
  “Debug engine unavailable”; (3) o poll tenta `garantirAmbiente` **uma vez**
  numa conexão auxiliar e, se não recuperar, encerra a sessão com restore e
  mensagem clara; (4) o poll não repete a mesma mensagem de erro a cada
  150 ms. Dois testes de engine novos (drop de `events` durante a execução e
  de `control` durante a pausa). `debug-sql.ts` (`ENGINE_VERSION = '18'`),
  `debug.ts`, `usePollDebug.ts`, docs e `tests/debug-engine.test.ts`.
- **Diálogo de atualização maior e notas formatadas** (2026-12-13): a janela
  passou de `max-w-lg` para `max-w-4xl` com altura máxima de 90vh e área de
  leitura própria (mín. 35vh, rolável); as notas deixam de ser texto achatado
  e são renderizadas como na página do GitHub — títulos com destaque e linha
  divisória, **bullets** (com aninhamento), parágrafos, código inline,
  blocos de código e links clicáveis (abrem no navegador). O parser
  `shared/notas-atualizacao.ts` aceita Markdown e HTML (o feed e a API mandam
  formatos diferentes), sem `dangerouslySetInnerHTML`; o main passou a enviar
  as notas cruas (com teto de 20 KB) em vez do texto convertido.
  `DialogoAtualizacao.tsx`, `NotasAtualizacao.tsx`, `main/atualizacoes.ts` e
  `tests/notas-atualizacao.test.ts`.
- **POC do trace reescrito como especificação atual** (2026-12-13): o
  `docs/poc-trace-rotinas.md` de 761 linhas com o desenho original virou uma
  especificação de 366 linhas do engine **v17** — schema real (`control` com
  `cursor_occurrence`/`cursor_seen`, `eval_*`, `edit_*`, `abort_reason`;
  `events` com `err_no`/`sql_state`; `data_breakpoints`), procedures
  (`trace` 9, `buffer_evento`/`flush_events`, `checkpoint`/`checkpoint_fn`,
  `mirror_vars`, `enter_frame`/`leave_frame`, `abortar`), batching e pontos de
  flush, `run_cursor` por ocorrência (replay), instrumentador, camada Node,
  janela/atalhos, compatibilidade 5.1+, limites, testes e um histórico curto
  do POC. As referências ao debug engine do DbForge foram removidas.
  `docs/poc-trace-rotinas.md`.
- **Designer: tipo de coluna com seletor e tamanho separado** (2026-12-13): o
  campo de tipo era um texto com cara de dropdown. Agora é um `select` com os
  tipos do servidor conectado (`json` só em 5.7+/MariaDB 10.2+, via
  `tiposDisponiveis`) mais um campo de **tamanho/precisão** (`120`, `10,2`,
  `'a','b'` para `enum`/`set`), desabilitado em tipos sem parâmetro, e um
  seletor de `unsigned` para tipos numéricos. Antes de aplicar, os tipos são
  validados (`validarTipo`): tamanho obrigatório, escala ≤ precisão, literais
  entre aspas, tipo desconhecido — o erro vai para o rodapé com o nome da
  coluna. O designer carrega o tipo **estruturado** de
  `information_schema.COLUMNS` (`DATA_TYPE`, `CHARACTER_MAXIMUM_LENGTH`,
  `NUMERIC_PRECISION`, `NUMERIC_SCALE`), então o split não depende de
  interpretar a string do `SHOW FULL FIELDS`; o parse fica só como fallback.
  `shared/designer-tipo.ts` (`separarInfoColuna`), `main/db/designer.ts`,
  `DialogoDesignerTabela.tsx` e `tests/designer-tipo.test.ts`. `FLOAT`/`DOUBLE`
  também usam `NUMERIC_SCALE` (`double(12,2)` aparecia como `double` + `12`,
  perdendo a casa decimal); com escala 0 mostra só a precisão.
- **Workspace não é mais apagado por gravação vazia** (2026-12-13): um
  snapshot sem conexões (restauração em andamento, reload do Vite ou queda)
  podia sobrescrever o `workspace.json` e perder as abas. Agora o renderer só
  grava vazio se a sessão já teve conexões (usuário fechou tudo de fato) e o
  main **recusa** substituir um workspace com conexões por um vazio. O
  `carregarWorkspace` também limpa `.tmp` órfãos de gravações interrompidas
  (depois de tentar recuperar deles). A gravação síncrona do `beforeunload`
  passou a ser atômica (`tmp` + rename): um kill no meio da escrita deixava
  JSON truncado; agora, se o arquivo principal estiver inválido, o app tenta
  o `.tmp` válido mais recente e restaura sozinho.
  `App.tsx` e `main/workspace.ts`.
- **Renomear variável com F2** (2026-12-13): no editor, `F2` sobre uma
  variável ou parâmetro **declarado na aba** abre um campo inline e renomeia
  todas as ocorrências de código numa transação (um `Ctrl+Z` desfaz).
  Strings e comentários são preservados (`mascararSql`), o nome novo é
  validado e a colisão com outra declaração é recusada com aviso; nomes de
  objeto (tabela/coluna/rotina) não são renomeados. `editor-renomear.ts`,
  `EditorSQL.tsx` e `tests/renomear.test.ts`.
- **Tempo restante no dump** (2026-12-13): o rodapé mostra a estimativa
  (“faltam cerca de X”, ou “menos de um minuto”) e as linhas como
  “n de ~total”. O total vem de `TABLE_ROWS` do `information_schema` (soma
  das tabelas selecionadas; instantâneo, aproximado no InnoDB — sem
  `COUNT(*)`), e a taxa é medida pelo tempo decorrido real. No modo só
  estrutura o ETA usa os objetos (N de M). Se a contagem real passar da
  estimativa, o app mostra só o número de linhas. `dump/banco.ts`,
  `DialogoDumpBanco.tsx`, `shared/tipos.ts` e i18n.
- **Guia do usuário no GitHub Pages + ajuda in-app enxuta** (2026-12-13): o
  guia completo saiu do texto embutido e virou um site publicado a partir de
  `docs/` (Jekyll: `docs/_config.yml`, `docs/index.md` e `docs/ajuda/` com
  primeiros passos, depurador — breakpoints, passos, black box, Immediate
  Window, parâmetros de trigger, replay, cobertura —, dump/cópia/backup,
  atalhos e FAQ, usando os prints de `docs/prints/`). A ajuda do app volta a
  ser curta: um parágrafo “Como funciona”, caso de uso em uma frase e o
  rodapé com **Abrir o guia completo (web)** (`window.open`). Skill
  `in-app-help` atualizada para a divisão app-curto × web-completo.
  `DialogoAjuda.tsx`, `i18n.ts`, `docs/` e `.opencode/skills/in-app-help`.
- **Fatiador de scripts cortava rotina no meio** (2026-12-12): um `IF` como
  primeira instrução do corpo de `REPEAT`/`LOOP`/`WHILE` não era contado
  como abertura de bloco, mas o `END IF` dele decrementava a profundidade —
  o `CREATE PROCEDURE` era enviado truncado ao servidor ("syntax error near
  '' at line N" no fim) e a execução segura restaurava a definição
  original. Agora o corpo de um bloco começa como início de instrução e
  `IF(...)` só é bloco quando o grupo da condição é seguido de `THEN`.
  Comentários entre `END` e o qualificador (`END /*c*/ IF`) também são
  atravessados; bloco comentado não afeta a contagem.
  `shared/sql.ts` e `tests/dividir-declaracoes.test.ts`.

### Interface

- **O que há de novo?** (2026-12-13): o menu **Ajuda → O que há de novo…**, a
  seção **Atualizações** das configurações e o resultado "você está atualizado"
  da verificação manual abrem um diálogo com as notas da versão em execução
  (títulos e bullets), lidas do `CHANGELOG.md` empacotado — offline e sem
  depender da API do GitHub. `main/novidades.ts`, `shared/novidades.ts`,
  `DialogoNovidades.tsx`, `menu.ts`, `ipc.ts`, `preload/index.ts`,
  `TelaConfiguracoes.tsx`, `DialogoAtualizacao.tsx`; teste em
  `tests/novidades.test.ts`.

- **Grade de resultados em tela cheia** (2026-12-13): o rodapé da grade e do
  modo texto ganhou botão de expandir/recolher e duplo clique no espaço vazio,
  com a mesma funcionalidade do editor; expandir um recolhe o outro. E2E cobre
  botão e duplo clique nos dois modos.
- **Duplo clique no rodapé do editor** (2026-12-13): o espaço vazio do rodapé
  alterna a tela cheia do editor, usando a mesma função do botão de expandir;
  cliques sobre botões/campos são ignorados. `PainelConexao.tsx`; E2E de
  múltiplos resultados cobre expandir/recolher.
- **Abrir arquivo segue a regra do favorito + arrastar para a janela**
  (2026-12-12): abrir `.sql` pelo diálogo reutiliza a aba de consulta vazia ou
  abre nova aba ocupada/histórico, sem perguntar — destino unificado em
  `abrirTextoEmAba`. E arquivos `.sql` arrastados para dentro da janela agora
  abrem como aba(s) (overlay durante o arraste, vários de uma vez, caminho
  preservado para salvar); não-`.sql` mostra aviso. `App.tsx` e i18n.
- **Carregar favorito sem escolha de destino** (2026-12-12): removidos os
  botões Load/New tab da tela de favoritos — resta um só (e duplo clique na
  linha). Se a aba ativa de consulta estiver vazia, carrega nela; ocupada ou
  de histórico, abre nova aba diretamente, sem confirmação: o script em
  andamento nunca é sobrescrito. Chaves `favorites.loadNew` e
  `favorites.confirmReplace` removidas. `TelaFavoritos.tsx`, `App.tsx`, i18n.
- **Favorito carregado da aba de histórico abre em nova aba** (2026-12-12):
  carregar um favorito com a aba de histórico ativa gravava o SQL nela e o
  favorito não aparecia (o painel renderiza só a lista). Agora só abas de
  consulta são reutilizadas; a partir do histórico, abre nova aba.
  `App.tsx` (`carregarFavorito`).
- **Localizar no histórico com Ctrl+F** (2026-12-12): a aba de histórico não
  tinha busca; agora `Ctrl+F` abre o painel flutuante de localização no estilo
  do find do editor, sem substituição — campo focado/selecionado, contador
  `atual/total`, anterior/próxima por botões ou `Enter`/`Shift+Enter`, trechos
  correspondentes destacados em SQL/comandos, erro e avisos (o atual em cor de
  marca) e rolagem até a operação. A lista não é filtrada.
  `HistoricoOperacoes.tsx` e i18n.
- **Múltiplos result sets em abas** (2026-12-12): ao executar uma seleção/script
  com várias instruções que devolvem linhas, a área de resultados abre uma aba
  por conjunto (`Result 1`, `Result 2`, …) com contagem de linhas e tempo total.
  Cada grade usa a origem da sua própria instrução no `L<n>`/prévia e fica
  somente leitura; `CALL` com vários result sets também ganha abas. O reload e o
  limite reexecutam o script mantendo a aba ativa. `main/db/consulta.ts`,
  `PainelConexao.tsx`, `GradeResultado.tsx`, `App.tsx`, `shared/tipos.ts` e
  i18n; E2E `test:resultados` cobre as três instruções.
- **Ajuda por tela** (2026-12-12): a ajuda ganhou a seção **Telas** com guias de
  início, conexões, favoritos, configurações, árvore, editor, grade, designer,
  importação, backup, debugger, tema e histórico. Cada guia explica **Como
  funciona** e traz um **Caso de uso**; a busca filtra atalhos e telas. O botão
  `?` da barra abre a tela atual, e Conexões/Favoritos/Configurações/Debugger
  têm um `?` próprio. `DialogoAjuda.tsx`, `ajuda-telas.tsx`, `App.tsx` e i18n.

### Manutenção

- **Cabeçalho do site mais compacto** (2026-12-13): o `.page-header` do tema
  Cayman perdeu o padding exagerado e teve título/tagline/botão reduzidos;
  a altura caiu de ~380 px para ~206 px no desktop, com ajuste extra no mobile.
  `docs/_includes/head-custom.html`.
- **Imagens do site em lightbox** (2026-12-13): as imagens do GitHub Pages
  ampliam na própria página, no tamanho real e com rolagem, via
  `docs/_includes/head-custom.html` (tema Cayman); `Esc`, botão **×** ou fundo
  fecham. Nada abre em outra janela.

- **Limpeza mensal de releases antigas** (2026-12-12): o workflow
  `.github/workflows/limpar-releases.yml` roda no dia 1 de cada mês (e pode ser
  disparado manualmente, com simulação) e mantém apenas as 3 releases mais
  recentes, apagando as demais junto com as tags. A limpeza única inicial já
  foi executada manualmente.

### Segurança

- **Proteção para conexões de produção** (2026-12-12): perfil ganhou a marca
  **Conexão de produção** (além da cor livre das abas). Nela, todas as abas de
  script mostram uma faixa de alerta discreta no topo com o nome da conexão
  (inclusive as abas de dados abertas pela árvore), a
  lista de conexões ganha o selo `PROD`, e instruções destrutivas
  (TRUNCATE/DROP/DELETE/UPDATE sem WHERE/ALTER com DROP — detecção em
  `shared/sql.ts`, ignorando strings/comentários) só executam após confirmar
  num diálogo com a prévia do SQL. A confirmação é por execução: linha a
  linha pergunta a cada destrutiva; seleção ou script completo pergunta
  **uma vez só**, e o diálogo lista todas as destrutivas do lote (com
  contagem) em vez da prévia truncada. A recarga automática após edição inline
  não passa pelo gate. O aviso pré-debug, antes só para hosts remotos, também
  dispara em conexão marcada como produção (mesmo local) — o debug roda em
  janela separada, sem faixa nem gate — com o texto de produção no diálogo;
  remoto não marcado continua avisando como rede de segurança.
  `tipos.ts`, `ModalPerfil`, `PainelConexao`, `App`, `shared/debug-guard.ts`,
  `DialogoConfirmarPerigoso`, `TelaConexoes`, i18n e teste do detector.

### Arranque

- **safeStorage assíncrono** (2026-12-12): migrado de `encryptString`/
  `decryptString`/`isEncryptionAvailable` (depreciados no Electron 45) para
  `encryptStringAsync`/`decryptStringAsync`/`isAsyncEncryptionAvailable`,
  tratando `shouldReEncrypt` (rotação de chave do cofre) com a segunda
  chamada. Leituras de dados legados da API síncrona — que no Linux
  (kwallet/libsecret) **não** decifram pela assíncrona, verificado
  empiricamente — caem para a síncrona uma vez; o próximo salvar regrava o
  segredo já com a assíncrona — e uma migração única no arranque
  (`migrarSegredosLegados`) regrava todos os segredos legados de uma vez,
  para o fallback não ser acionado mais. As decifras em paralelo (segredos SSH) foram reunidas com
  `Promise.all`; de quebra, as idas síncronas ao cofre do sistema saíram da
  thread principal no caminho de conectar/salvar perfil. O formato gravado
  (`s1:`/base64) não muda — senhas existentes seguem legíveis.
  `perfis.ts`, `ipc.ts`, `backup.ts`.

- **Splash mais curto e diálogos sob demanda** (2026-12-12): o tempo mínimo
  da splash caiu de 1000 ms para 300 ms (a janela continua esperando o
  `ready-to-show` e a restauração do workspace), e Designer de tabelas, Copiar
  banco, Dump, Importar SQL, Ajuda e Editor de tema passaram a `React.lazy`:
  o chunk inicial caiu de ~1,69 MB para ~1,56 MB e os ~155 kB restantes
  carregam só na primeira abertura de cada diálogo. `main/index.ts`, `App.tsx`.
- **Compressão avaliada e mantida desligada** (2026-12-12): benchmark local
  do `compress: true` do mysql2 contra MariaDB — resultado repetitivo de
  1 MB levou 5,57 ms com compressão vs 3,03 ms sem, e metadados pequenos
  0,64 vs 0,50 ms por consulta. A compressão custa CPU local e do servidor e
  só ganha quando a rede é o gargalo (link lento direto, não LAN nem túnel
  SSH); sem essa medição no servidor alvo, fica desligada.

### Formatação SQL

- **F12 preserva linhas em branco** (2026-12-13): ao formatar a instrução do
  cursor, as quebras de linha iniciais do trecho são repostas; uma instrução
  separada por linha em branco não cola na anterior. Se duas instruções
  terminadas em `;` estiverem na mesma linha, o `F12` quebra a linha entre elas.
  `separadorLinhasIniciais`/`separadorEntreInstrucoes` em
  `shared/formatador-sql.ts`, uso em `EditorSQL.tsx` e testes.
- **CREATE TABLE formata de verdade** (2026-12-12): a regra de não quebrar
  dentro de parênteses mantinha o `CREATE TABLE` inteiro numa linha só. Agora
  a lista de colunas, `PRIMARY KEY`/`KEY`/constraints quebram uma por linha
  (como no INSERT), as opções de tabela ficam na linha do `)` de fechamento e
  os parâmetros de tipo são normalizados colados (`INT(8)`, `DOUBLE(10,2)`),
  sem tocar em strings de COMMENT. Vale para `TEMPORARY` e `IF NOT EXISTS`;
  sem lista de colunas (AS SELECT/LIKE) ou com coluna única, nada muda.
  Parâmetros de função continuam intactos. `formatador-sql.ts` e testes.

### Desempenho

- **Resposta da interface ao digitar/navegar** (2026-12-12): primeira fase da
  otimização do "lag percebido". O listener do editor faz uma única varredura
  do documento por tecla (`declaracaoComIntervalo` em `shared/sql.ts`, que
  também deixou de fatiar o resto do texto a cada `END`); `extrairProcedureDeSql`
  só tokeniza quando há `CREATE` de rotina/evento; `breakpointsEditor` é
  memoizado e o `EditorSQL` ignora dispatch com os mesmos valores;
  `atualizarAba`/`atualizarConexao`/`selecionarBanco` não geram novo estado
  sem mudança real; `montarWorkspace` tem identidade estável (via ref), sem
  reinscrever efeitos/listeners a cada tecla; na grade, `indicesAlvo`/
  `indicesChave` e os limites da consulta são memoizados (o payload de
  inserts não é mais reconstruído a cada render) e os testes por célula usam
  conjuntos pré-computados; os três arrastos de resize aplicam no máximo um
  `setState` por frame (`requestAnimationFrame`). No processo principal: a
  fila do workspace coalesce snapshots (só o mais recente pendente, JSON
  compacto), a varredura de temas do VSCodium ganha cache de processo e
  `config.json` grava com debounce (flush no encerramento).
- **Toast fantasma ao voltar para uma conexão** (2026-12-12): duas causas do
  mesmo erro "connection is in closed state" ao trocar de abas de conexão —
  (1) a árvore remontava com o ref de revisão de metadados em 0, tratando a
  revisão vigente como nova e recarregando bancos à toa a cada retorno;
  (2) a conexão principal encerrada pelo servidor de forma elegante emite
  `end`, não `error`, e a sessão nunca era marcada como perdida. O ref agora
  nasce com a revisão do mount e a conexão principal também escuta `end`
  (fechamentos intencionais já tiram a sessão do mapa antes). `ArvoreObjetos.tsx`,
  `db/sessoes.ts`.
- **Conexão de aba encerrada pelo servidor se recupera sozinha** (2026-12-12):
  a conexão dedicada da aba que o servidor encerrava por ociosidade
  (`wait_timeout`, restart, rede) ficava morta no cache e toda execução
  seguinte na aba falhava com "Can't add new command when connection is in
  closed state". Agora os eventos `error`/`end` expulsam a conexão morta do
  cache (e o erro passou a contar como falha de conexão), e esse erro
  específico de enfileiramento — a consulta nunca saiu do cliente — faz a
  execução descartar e repetir uma vez numa conexão nova; o `USE` de troca
  de banco segue o mesmo caminho. `db/sessoes.ts`, `db/consulta.ts`,
  `shared/sql-versao.ts` e teste unitário do classificador.
- **Metadados mais rápidos ao expandir** (2026-12-12): `detalhesTabela` (3
  consultas sequenciais ao expandir tabela na árvore) passou a rodar em
  paralelo no pool, com `SHOW TRIGGERS ... LIKE` filtrando no servidor;
  `edicao.estrutura` serializou colunas+índices únicos e agora os busca em
  paralelo; `listarEsquemaCompleto` (autocomplete) e `listarColunas`
  (designer/edição) ganharam cache de 60 s com dedup no processo principal —
  os mesmos padrões de `listarObjetos`, invalidados juntos em
  `invalidarObjetos` (DDL/reconexão). Virtualizar a árvore foi descartado:
  com grupos/seções fechados não renderizando filhos e o memo da Fase 1, o
  custo real está nas idas ao servidor. `db/metadados.ts`, `db/edicao.ts`.
- **Tooltip global nos botões de ação** (2026-12-12): novo componente `Dica`
  global — elementos com `data-tip` mostram a dica num elemento fixo (sem
  corte por `overflow` das barras/grade), com 500 ms de atraso proposital
  para não piscar ao varrer o mouse. Convertidos os `title` de ação da barra superior, abas de
  conexão/sub-abas, rodapé do editor, barra de edição, grade, árvore (limpar
  filtro, recarregar, expandir/recolher), histórico, seletor de tema e dock de
  túneis (65 pontos); `title` de dado por linha/célula continua nativo de
  propósito, para não virar flash ao rolar. Botões de ícone ganharam
  `aria-label` onde faltava. `Dica.tsx` e componentes das superfícies.
- **Hitbox das abas** (2026-12-12): clique (e duplo clique) nas abas de conexão
  e nas sub-abas de consulta agora vale na área inteira que acende no hover,
  não só sobre o texto — botões de túnel/fechar e o input de renomear seguem
  decidindo sozinhos. `BarraConexoes.tsx`, `PainelConexao.tsx`.
- **Hover mais responsivo** (2026-12-12): a duração padrão das transições
  caiu de 150 ms para 0 ms (`--default-transition-duration` zerado após
  teste na árvore e na grade — feedback imediato), as linhas da
  árvore e as abas de conexão passaram a animar só cores
  (`transition-colors`) em vez de todas as propriedades, e o hover de
  Ctrl+clique no editor (`EditorSQL`) foi throttled por `requestAnimationFrame`
  com escrita de cursor só quando o estado muda — antes, cada `mousemove`
  fazia leitura de layout e escrita de estilo. Tooltips nativos (`title`)
  seguem com o atraso padrão do Chromium, que o CSS não controla. Arquivos:
  `index.css`, `ArvoreObjetos.tsx`, `BarraConexoes.tsx`, `EditorSQL.tsx`.
  Arquivos da otimização de digitação:
  `App.tsx`, `EditorSQL.tsx`, `GradeResultado.tsx`, `BarraLateral.tsx`,
  `PainelConexao.tsx`, `shared/sql.ts`, `main/workspace.ts`, `main/config.ts`,
  `main/temas/repositorio.ts`, `main/index.ts`.
- **Casca memoizada e contexto preguiçoso no editor** (2026-12-12): segunda
  fase da otimização. Os callbacks do `App` para `PainelConexao` e
  `BarraLateral` viraram wrappers estáveis (dependem só do id da conexão e
  leem a sessão via refs); a `BarraLateral` ganhou `memo` com comparador por
  fatias da conexão (id/estado/sessão/bancos/banco selecionado), então a
  árvore de objetos não re-renderiza mais a cada tecla no editor; a grade
  ganhou `memo` com props estáveis vindas do `PainelConexao`
  (`origemExecucao` memoizada, wrappers de reexecutar/exportar/aplicar edição/
  cancelar/localizar estáveis, `mesmoSql` sem copiar os textos). No editor, o
  cálculo da instrução sob o cursor (rótulo do botão/F9 global) deixou de
  varrer o documento a cada tecla: seleção é imediata, cursor é trailing de
  100 ms com flush ao sair do editor — scripts grandes não pagam O(n) por
  tecla (o F9 dentro do editor já lia o documento na hora). Na árvore, as
  listas por grupo (`doTipo`/`itensVisiveis`) são memoizadas por banco e as
  colunas só são filtradas para tabela aberta. Arquivos: `App.tsx`,
  `PainelConexao.tsx`, `GradeResultado.tsx`, `BarraLateral.tsx`,
  `ArvoreObjetos.tsx`, `EditorSQL.tsx`. Pendentes para medir com servidor
  lento/script de MBs: virtualização da árvore, edição de célula isolada e
  texto do editor fora do estado do React.

### Grade de resultados

- **Linha da célula ativa destacada** (2026-12-12): ao clicar/navegar até uma
  célula, a linha inteira passa a ter a cor de seleção do tema (`bg-selecao`),
  derivada da célula ativa (não das linhas marcadas por checkbox, que seguem
  com `bg-marca/15` para Copy/Compare) e mantendo o anel de destaque da célula
  clicada. Vale também para linhas novas; excluídas continuam riscadas.
  `GradeResultado.tsx`.

### Árvore de objetos

- **Contador de linhas honesto** (2026-12-12): o número ao lado das tabelas
  vinha de `TABLE_ROWS`, que no InnoDB é estimativa das estatísticas do índice
  (diferenças de centenas para o `COUNT(*)` são possíveis). Agora a consulta
  traz o motor: MyISAM/MEMORY (exatos) ficam como estão; InnoDB ganha o
  prefixo `≈`, tooltip explicando e clique no número roda o `COUNT(*)` exato
  daquela tabela (com spinner), trocando para o valor exato. `db/metadados.ts`,
  `ArvoreObjetos.tsx`, `shared/tipos.ts` e i18n.
- **Digitar na árvore não filtra mais** (2026-12-12): removido o comportamento
  herdado do SQLyog em que digitar com o foco na árvore jogava o texto para o
  filtro de bancos. Com um campo de filtro por grupo e `Ctrl+F` focando a
  busca do nó em contexto, o desvio só atrapalhava. Bancos filtram pelo campo
  próprio; grupos/tabelas, pelo `Ctrl+F` ou pelo campo do grupo. Linha
  removida da Ajuda (atalhos da árvore) e chave `help.typeFilter` apagada.
  `ArvoreObjetos.tsx`, `DialogoAjuda.tsx`, `i18n.ts`.

### Debug

- **Cobertura na coluna da timeline** (2026-12-13): no layout em colunas, o
  card de cobertura saiu do fim da pilha de Locals/Watches (onde ficava
  inutilizável com a lista cheia) para a coluna da timeline, empilhada acima
  dela como seção principal. Cada seção retrai sozinha para uma faixa
  clicável (cobertura no topo, timeline embaixo), a outra assumindo a
  coluna; ambas expandidas dividem meio a meio. O toggle interno de
  mostrar/ocultar eventos da timeline foi removido (redundante com o
  retrair da seção). A barra de controles do debug (restart/stop/play/
  passos/monitor) saiu do rodapé da janela para um card centralizado no
  rodapé do painel de código; o rodapé da janela só aparece com
  avisos/erros. `DialogoDebug.tsx`.
- **Poll da janela de debug sem re-render ocioso** (2026-12-12): o estado
  recebido a cada 150 ms só entra via `setEstado` quando muda de fato
  (`estadoDebugIgual` compara status/linha/frame/frames/resultados/avaliação/
  variáveis; eventos e módulos novos sempre contam) — pausado e parado, a
  janela não re-renderiza mais ~6,6×/s. `LinhaCodigo` virou `memo` (props só
  dados). Primeira fatia da decomposição do componente monolítico antes das
  frentes de batching/edit-and-continue/replay. `DialogoDebug.tsx`; E2E de UI
  cobre o fluxo completo. Segunda fatia: o loop de poll saiu para o hook
  `usePollDebug` (com a guarda de igualdade), `FragmentoVariavel` virou
  `memo` com handlers estáveis por ref no pai e `SaidaDebug` ganhou `memo`.
  Terceira fatia: as seções Pilha, Cobertura, Trace, Watches, Avaliação,
  Locais, Parâmetros, Breakpoints e Código saíram do corpo do componente
  para `Painel*` próprios com props explícitas (setters encapsulados no
  pai); o `DialogoDebug` mantém só estado, efeitos e a montagem do layout.
  `DialogoDebug.tsx`; E2E de UI verde em container xvfb + MariaDB 11.
- **Rede de segurança do engine de debug** (2026-12-12): a suíte de
  integração ganhou testes executados de `step_over`/`step_out` (a lógica de
  profundidade nunca tinha rodado: step-over não entra no callee, step-out
  volta ao chamador), `REPEAT`/`ELSEIF`/`ITERATE`, pausa em `SIGNAL` do
  usuário (breakpoint automático no ponto `signal`) e cursor com
  `capturarExcecoes` pausando no erro e abortando a cópia — 15 testes no
  total. `gravarBreakpoints` virou upsert: preserva `hits` ao editar
  breakpoints no meio da execução (antes apagava e reinseria zerando a
  contagem) e valida tudo antes de tocar no banco.
  `tests/debug-engine.test.ts` e `main/db/debug.ts`.
- **Batching de eventos do debugger** (2026-12-12, engine v16): os eventos
  do checkpoint/trace são acumulados em variáveis de sessão da conexão do
  executor e gravados com um INSERT em lote (`buffer_evento` +
  `flush_events`), em vez dos ~5 statements por instrução de antes. O lote
  é despejado na pausa (a janela lê o snapshot da tabela), no logpoint, ao
  passar de ~60 KB de buffer, na saída do frame raiz e no encerramento da
  sessão na camada Node. Textos livres vão como `X'hex'` no SQL montado,
  sem depender de escaping/sql_mode; `checkpoint_fn` (functions/triggers)
  mantém o insert imediato, sem SQL dinâmico. `main/db/debug-sql.ts`,
  `main/db/debug.ts` e `tests/debug-engine.test.ts` (3 testes novos do
  modo bufferizado, 18 no total).
- **Editar e reiniciar na janela de debug** (2026-12-12): o cabeçalho do
  código ganhou **Edit code** (pausado): abre o fonte da rotina num editor
  dentro da própria janela de debug e reinicia a sessão com o texto
  editado, reaproveitando os valores atuais dos parâmetros (variáveis
  locais voltam ao DECLARE; triggers ficam de fora na 1ª versão). Como o
  MySQL não troca o código de uma rotina em execução, é restart do início
  — não continuação no ponto — mas a definição original do servidor
  continua sendo a restaurada ao encerrar. `DialogoDebug.tsx`,
  `main/db/debug.ts` (`ddlEditado` no pedido) e i18n.
- **Replay de evento na timeline (step-back)** (2026-12-12, engine v17):
  com um evento selecionado no modo histórico, o botão de replay encerra a
  sessão e reexecuta a rotina do início com parâmetros e variáveis locais
  do snapshot daquele evento (locais injetados logo após os `DECLARE`s),
  pausando na N-ésima ocorrência da instrução. O `run_cursor` do engine
  ganhou contagem de ocorrências (`cursor_occurrence`/`cursor_seen` no
  control); efeitos não determinísticos (NOW(), RAND(), escritas externas)
  podem divergir do replay. `main/db/debug-sql.ts`, `main/db/debug.ts`,
  `shared/instrumentador-procedure.ts`, `DialogoDebug.tsx` e i18n; testes
  de engine, unitário e E2E de UI cobrem o fluxo.
- **Trace de bloco aninhado com 9 argumentos** (2026-12-12): o `enter`
  emitido para `BEGIN...END` aninhado chamava `ohmy_dbg.trace` com 7
  argumentos (faltavam `p_err_no`/`p_sql_state`), falhando com o erro 1318
  "Incorrect number of arguments for PROCEDURE ohmy_dbg.trace; expected 9,
  got 7" em procedimentos com bloco interno. Os demais pontos (raiz,
  checkpoint, exceção) já emitiam 9. Teste de regressão confere a contagem
  em toda chamada gerada. `shared/instrumentador-procedure.ts` e
  `tests/instrumentador.test.ts`.
- **Contrato de aridade e gate de release** (2026-12-12): o bug acima chegou
  às releases v0.77.0/v0.78.0 porque nenhum teste exercitava `BEGIN` aninhado
  instrumentado (o unitário tinha só o bloco de handler, não instrumentado;
  o engine de integração só usava o `BEGIN` raiz) e o workflow de release
  rodava apenas typecheck/build. Agora o teste unitário deriva a aridade
  esperada das definições reais (`CRIAR_TRACE`/`CRIAR_CHECKPOINT`), a suíte
  de integração ganhou probe com blocos aninhados executado no servidor, e o
  `release.yml` roda `npm test` e a suíte do engine (MariaDB 11 e MySQL 8,
  jobs dos quais o `build` depende) antes de empacotar. `tests/instrumentador.test.ts`,
  `tests/debug-engine.test.ts`, `.github/workflows/release.yml`.
- **Binlog fora da sessão de debug** (2026-12-12): as conexões usadas pelo
  debug/engine (prefixo `debug-`) e o pool de metadados tentam
  `SET SESSION sql_log_bin=0`, mantendo `ohmy_dbg`, a cópia temporária e o
  restore fora do binlog sem alterar o binlog global. A janela mostra
  **Session binlog off** ou avisa quando falta `SUPER`/
  `SYSTEM_VARIABLES_ADMIN`; no modo sem rollback, avisa que o DML mantido não
  será binlogado/replicado. `db/binlog.ts`, `db/sessoes.ts`, `db/debug.ts`,
  i18n e testes unitários.
- **Menos escritas no control** (2026-12-12): o incremento de `event_count`
  passou a ir junto da atualização de linha do checkpoint; eventos continuavam
  um insert por checkpoint (depois agrupados em lote pelo batching da v16,
  abaixo). `ENGINE_VERSION` 15 em `debug-sql.ts` à época; testes de engine.
- **Time travel de inspeção (P2)** (2026-12-12): clicar num evento da timeline
  mostra o snapshot daquele instante — código na linha/módulo, variáveis no
  **Locals** e selo **Historical** — com navegação anterior/próximo e **Back to
  current**. Edição, data breakpoint e avaliação ficam desabilitados no modo
  histórico; os watches continuam live. É playback, não rewind: continuar,
  step ou pausar volta ao modo atual. `DialogoDebug.tsx`, `shared/variaveis.ts`
  e i18n; E2E cobre abrir/fechar o snapshot.
- **Just My Code / caixa-preta (P2)** (2026-12-12): o painel Breakpoints ganhou
  a lista **Black box** com padrões `banco.rotina`, `banco.*` e `rotina`. O F7
  num `CALL` que casa executa a chamada inteira (step over), sem instrumentar o
  callee nem abrir o frame; o próximo checkpoint do chamador pausa normalmente.
  A lista fica no `localStorage` e é atualizada durante a pausa.
  `shared/blackbox.ts`, `debug.ts`, `ipc.ts`, preload, `DialogoDebug.tsx` e i18n;
  E2E cobre o step over.
- **Espelho de variáveis sob demanda (P2)** (2026-12-12): o instrumentador não
  emite mais `SET @ohmy_dbg_v_<nome>` antes de cada checkpoint. O checkpoint
  chama `mirror_vars(p_vars)` somente ao pausar ou avaliar uma condição,
  montando o espelho a partir do snapshot; em free-run o custo por variável
  desaparece. `debug-sql.ts` (`ENGINE_VERSION` 14 à época), `debug.ts` e
  `instrumentador-procedure.ts`; testes de engine e E2E do debugger.
- **Múltiplas expressões no console** (2026-12-12): a janela imediata aceita
  várias expressões por envio, uma por linha ou separadas por `;`, avaliadas em
  ordem; a primeira com erro interrompe o lote. O campo virou textarea
  (`Shift+Enter` quebra linha) e cada expressão continua gerando sua própria
  entrada, com inspeção e reuso. `DialogoDebug.tsx`, `shared/sql.ts` e i18n;
  E2E cobre três expressões e a parada no erro.
- **Linha pausada destacada no editor** (2026-12-12): a janela de debug envia a
  linha atual no status e o editor principal destaca `cm-linha-debug` quando a
  aba da mesma conexão/banco/rotina está ativa; o destaque some ao continuar ou
  encerrar. `StatusJanelaDebug`, `EditorSQL.tsx`, `PainelConexao.tsx`, `App.tsx`
  e `index.css`; E2E cobre.
- **Cópia/exportação da pilha** (2026-12-12): o cabeçalho da pilha copia o stack
  trace em texto e exporta JSON com rotina, status, linha atual, frames e dados
  do erro. `DialogoDebug.tsx` e i18n; E2E cobre a cópia.
- **Interpolação em logpoints** (2026-12-12): a mensagem do logpoint aceita
  `{variavel}` e é exibida na timeline com o valor do snapshot; placeholders
  desconhecidos ficam como estão. A interpolação roda no main ao ler os eventos
  (`shared/logpoint.ts`), sem mudar o engine. `debug.ts` e i18n; teste unitário.
- **Console do Immediate window (P2)** (2026-12-12): cada expressão avaliada
  entra num log com expressão, resultado e erro; clicar na expressão reutiliza,
  clicar no resultado abre o inspetor e **Clear** limpa o log. O histórico
  `↑`/`↓` continua. (Avaliação em lote por envio: ver entrada anterior.) `DialogoDebug.tsx`
  e i18n; E2E cobre.
- **Inspeção de JSON/BLOB (P2)** (2026-12-12): variáveis, watches, resultados do
  Immediate window, chips inline e células da aba **Saída** abrem um inspetor
  com o valor completo, aba **JSON** formatada quando aplicável e dump **Hex**
  dos bytes UTF-8, com cópia. Valores binários abrem direto no Hex; objetos JSON
  aninhados ainda não têm expansão em árvore. `DialogoInspecionarValor.tsx`,
  `DialogoDebug.tsx` e i18n; E2E cobre.
- **Valores inline (P2)** (2026-12-12): a linha pausada mostra chips
  `variável = valor` das variáveis usadas nela; no mock de trigger, usa
  `NEW.col`/`OLD.col`. O botão **Inline** alterna e a preferência fica no
  `localStorage`. O instrumentador preserva as linhas, então o painel continua
  exibindo a fonte original. `DialogoDebug.tsx` e i18n; E2E cobre.
- **Comparação de result sets (P2)** (2026-12-11): na aba **Saída**, dois
  result sets podem ser comparados com alinhamento por coluna-chave (ou ordem
  das linhas), destaque de alteradas/adicionadas/removidas e opção de ocultar
  as iguais. Colunas exclusivas e chaves duplicadas são avisadas.
  `shared/comparacao-resultados.ts`, `DialogoCompararResultados.tsx`,
  `DialogoDebug.tsx` e i18n; testes unitários e E2E cobrem a comparação.
- **Mock de trigger para UPDATE/DELETE** (2026-12-11): o campo **Preencher a
  partir do DML** agora aceita UPDATE e DELETE além de INSERT. UPDATE usa o
  WHERE para ler a linha atual (`OLD.*`) e avalia as expressões do SET para
  `NEW.*`; colunas fora do SET herdam a linha atual. DELETE preenche `OLD.*`.
  INSERT continua com literais/defaults. O SQL não é executado; `WHERE` é
  obrigatório em UPDATE/DELETE. `shared/trigger-insert.ts`, `main/db/debug.ts`,
  `DialogoDebug.tsx` e i18n; testes de parser e E2E cobrem o UPDATE.
- **Exportação de result sets (P2)** (2026-12-11): cada result set da aba
  **Saída** pode ser copiado como TSV para o clipboard ou exportado em CSV/JSON
  pelo diálogo de salvar. `shared/resultado-debug.ts`, `DialogoDebug.tsx` e
  i18n; testes unitários e E2E cobrem a cópia TSV e a presença das exportações.
- **Cobertura (P2)** (2026-12-11): nova aba **Cobertura** no debugger com
  instruções executadas/não executadas, hits por linha e tempo aproximado
  (precisão de segundos), agrupados por módulo. Os hits são cumulativos mesmo
  com o limite de eventos da timeline. `DialogoDebug.tsx` e i18n; E2E cobre.
- **Watch pelo painel Locals** (2026-12-11): o ícone de olho ao lado de cada
  variável adiciona/remove o watch fixo sem digitar o nome; o campo do painel
  **Watches** continua para expressões ou nomes digitados. `DialogoDebug.tsx` e
  i18n; E2E cobre.
- **Preencher mock a partir de INSERT** (2026-12-11): no modo **Debug as
  procedure** de triggers, um campo aceita um `INSERT` de uma linha e preenche
  os parâmetros `NEW.*` com os literais; campos ausentes usam o default da
  coluna quando possível (literal, `AUTO_INCREMENT` = 0,
  `CURRENT_TIMESTAMP`/`CURDATE`/`CURTIME`). Expressões e colunas geradas ficam
  para preenchimento manual; o SQL não é executado.
  `shared/trigger-insert.ts`, `shared/instrumentador-procedure.ts`,
  `DialogoDebug.tsx`, `main/db/debug.ts` e i18n; testes unitários e E2E.
- **Trigger como procedure** (2026-12-11): a opção **Debug as procedure** agora
  atende triggers. O corpo é convertido em procedure temporária e cada
  `NEW.col`/`OLD.col` usado no corpo vira um parâmetro `IN` com o tipo real da
  coluna; os valores são preenchidos em **Parâmetros**. O trigger original não
  é alterado; o disparo real continua em modo trace. `shared/instrumentador-
  procedure.ts`, `main/db/debug.ts`, `DialogoDebug.tsx` e i18n; testes de
  conversão e E2E.
- **Result sets incrementais** (2026-12-11): o `CALL` é lido pelo protocolo do
  `mysql2` e cada result set é publicado na aba **Saída** assim que chega,
  inclusive com a sessão pausada. O coletor fica em `src/main/db/resultados.ts`;
  teste de integração e E2E cobrem a leitura antes do fim do `CALL`.
- **Atalhos configuráveis / VS-like** (2026-12-11): Configurações → Debugger
  permite escolher **Clássico** (F7/F8/Shift+F8/F9/F10) ou **estilo VS**
  (F11/F10/Shift+F11/F5/Ctrl+F10). A janela de debug lê a preferência ao abrir
  e ao voltar o foco; a barra de ícones e a ajuda refletem o preset.
  `shared/atalhos-debug.ts`, `DialogoDebug.tsx`, `TelaConfiguracoes.tsx`,
  `main/config.ts` e `i18n.ts`; teste unitário.
- **Lock entre instâncias** (2026-12-11): a conexão de debug adquire
  `GET_LOCK` por `banco.rotina`; outra instância do app não consegue depurar a
  mesma rotina ao mesmo tempo. O lock é liberado no encerramento e cai junto com
  a conexão em caso de queda. `main/db/debug.ts`.
- **sql_mode/charset da rotina** (2026-12-11): a conexão de debug aplica o
  `sql_mode` e o par charset/collation gravados na rotina (via
  `information_schema.ROUTINES` ou `mysql.proc` no 5.1). O `DEFINER` continua
  preservado no DDL. `main/db/debug.ts`.
- **Aviso forte de cópia temporária** (2026-12-11): a janela mostra uma faixa
  fixa avisando que a rotina é uma cópia temporária, que a original não é
  alterada e que a cópia será removida ao final. `DialogoDebug.tsx` e
  `i18n.ts`.

## 0.78.0 — 2026-12-11

### Ajuda

- **Tela de ajuda em sidebar** (2026-12-11): os atalhos foram separados em
  grupos (Geral, Editor SQL, Árvore, Debug e Grade) com navegação lateral,
  busca por ação/tecla e resultados por grupo; o conteúdo do grupo aparece à
  direita. `DialogoAjuda.tsx` e `i18n.ts`.

### Abas

- **Reordenar abas arrastando** (2026-12-11): as abas de conexão e as sub-abas
  de consulta podem ser movidas umas sobre as outras. A ordem fica no workspace
  e a aba ativa é preservada. `BarraConexoes.tsx`, `PainelConexao.tsx`,
  `App.tsx` e `shared/lista.ts`; teste unitário.

### Debug

- **Function depurada como procedure temporária** (2026-12-11): functions
  ganharam a opção **Debug as procedure (step by step)**. O corpo é convertido
  em uma procedure temporária (com OUT para o retorno), permitindo pausa,
  F7/F8/F10, Locals, watches e edição; a function original não é alterada e o
  retorno aparece em Parameters. Preserva `SQL SECURITY` da function.
  `funcaoComoProcedimento` em `shared/instrumentador-procedure.ts`,
  `main/db/debug.ts` e `DialogoDebug.tsx`; testes unitário e de engine.
- **Rótulo de `WHILE` preservado** (2026-12-11): o instrumentador mantém
  `laco: WHILE ... END WHILE laco;`; antes o rótulo era perdido e a rotina
  falhava com um erro de sintaxe no `CREATE`. `instrumentador-procedure.ts`;
  teste unitário.
- **Precisão com espaço nos tipos** (2026-12-11): `DECIMAL(12, 2)`,
  `DOUBLE(10, 2)` e equivalentes passam a ser reconhecidos nas declarações;
  antes o instrumentador recusava a rotina com “tipo da variável não
  reconhecido”. `instrumentador-procedure.ts`; teste unitário.
- **Ajuste temporário de `max_allowed_packet`** (2026-12-11): ao abrir o debug
  de uma rotina com DDL a partir de 4 KB, o app eleva o limite global para
  64 MB antes de abrir a conexão de debug e restaura o valor original depois de
  criar os planos. Cobre rotinas cujo `CREATE PROCEDURE` instrumentado passa do
  limite padrão de 1 MB (ex.: `scanntech_promocao_v4`, ~4 MB). Exige `SUPER`;
  sem permissão, o erro real é exibido com orientação. `main/db/debug.ts`.
- **DDL e comandos administrativos como caixa-preta** (2026-12-11):
  `CREATE`/`DROP`/`ALTER`/`TRUNCATE`/`RENAME`, `KILL`, `START TRANSACTION`,
  `COMMIT`, `ROLLBACK`, `SAVEPOINT` e `RELEASE` passam a ser aceitos como
  instruções com checkpoints ao redor. DDL/`TRUNCATE`/`COMMIT` não são desfeitos
  pelo rollback do debug. `instrumentador-procedure.ts`; teste unitário.

### Conexões

- **Pastas de conexões** (2026-12-11): a tela de conexões (`Ctrl+K`) ganhou a
  mesma sidebar da tela de favoritos, com **Todas**, **Sem pasta** e pastas
  criadas pelo usuário. Cada pasta tem nome, **cor** e contador; renomear,
  recolorir ou excluir não remove as conexões (elas ficam sem pasta). O
  seletor de pasta em cada conexão move o perfil. `TelaConexoes.tsx`,
  `shared/tipos.ts`, `main/perfis.ts`, `main/ipc.ts`, `preload/index.ts`,
  `App.tsx`, `main/backup.ts` e `i18n.ts`.

## 0.77.0 — 2026-12-11

### Árvore de objetos

- **Atalhos no menu de contexto** (2026-12-11): os itens mostram o atalho
  alinhado à direita — `Enter` (ver dados/definição), `F6` (editar), `Ctrl+C`
  (copiar nome) e `Del` (excluir). `ArvoreObjetos.tsx` e `MenuContexto.tsx`.
- **Exclusão de objetos com confirmação destrutiva** (2026-12-11): o menu e a
  tecla `Delete`/`Backspace` sobre o nó abrem o diálogo **Excluir
  permanentemente**, com o SQL, o aviso de irreversibilidade e a confirmação
  pelo nome do objeto. Cobre tabelas, views, procedimentos, funções, triggers,
  eventos e índices; ao concluir, a árvore recarrega.
  `shared/exclusao-arvore.ts`, `DialogoExcluirObjeto.tsx`, `App.tsx`,
  `ArvoreObjetos.tsx`, `BarraLateral.tsx` e `i18n.ts`; teste unitário.
- **Ctrl+C copia o nome** do nó focado na árvore (banco, tabela, coluna,
  índice, trigger ou objeto), além do item **Copiar nome** do menu.
- **Schemas de sistema protegidos** (2026-12-11): o item de exclusão e o atalho
  `Delete` ficam desabilitados em `mysql`, `sys`, `information_schema` e
  `performance_schema`, com dica no menu; a exclusão manual pelo editor continua
  possível. `shared/exclusao-arvore.ts`, `ArvoreObjetos.tsx`,
  `MenuContexto.tsx` e `i18n.ts`; teste unitário.

### Interface

- **Configurações em sidebar** (2026-12-11): a tela ganhou navegação lateral
  (Geral, Aparência, Workspace, Backup, Atualizações), busca por ajuste e o
  conteúdo à direita, com a versão no rodapé da sidebar. `TelaConfiguracoes.tsx`
  e `i18n.ts`.

### Manutenção

- **Actions atualizadas para Node 24** (2026-12-11): `checkout@v7`,
  `setup-node@v7`, `upload-artifact@v7`, `download-artifact@v8` e
  `action-gh-release@v3` nos workflows de CI e release.

### Debug

- **Breakpoint de dados** (2026-12-11): o painel Locals ganhou o ícone de
  atividade ao lado de cada valor. O checkpoint compara o HEX serializado da
  variável com `data_breakpoints.ultimo_valor` e pausa quando muda; o valor
  atual é semeado ao ligar. Engine v13, com a tabela `data_breakpoints` e o
  cursor no `checkpoint`. `main/db/debug-sql.ts`, `main/db/debug.ts`,
  `shared/tipos.ts`, `shared/i18n.ts` e `DialogoDebug.tsx`; testes no engine e
  E2E.
- **Watches de expressão** (2026-12-11): o painel Watches aceita variáveis ou
  expressões, persiste a lista por rotina e reavalia as expressões a cada pausa
  usando o canal de Evaluate; variáveis simples continuam lendo o snapshot.
  `DialogoDebug.tsx`, `shared/i18n.ts`; E2E cobre `1 + 1` no frame pausado.
- **SQL dinâmico em caixa-preta** (2026-12-11): `PREPARE`/`EXECUTE`/
  `DEALLOCATE` passaram a ser aceitos como instruções comuns: o instrumentador
  coloca checkpoints ao redor, mas não instrumenta o SQL gerado. A janela mostra
  um aviso; o restante da rotina (cursor, controle de fluxo, variáveis e CALLs)
  continua depurável. `instrumentador-procedure.ts`, `DialogoDebug.tsx`,
  `i18n.ts`; testes unitário, de engine e E2E.

## 0.76.0 — 2026-12-11

### Abas

- Abas de script mostram `*` quando o conteúdo difere do último save/abertura.
  Fechar a aba ou a conexão com alterações abre um diálogo com **Salvar**,
  **Não salvar** e **Cancelar**; no fechamento da conexão, todas as abas sujas
  são salvas em sequência. O descarte de workspace continua fechando tudo de
  uma vez, sem perguntar por aba.
- Salvar em arquivo associa a aba ao caminho e renomeia o título para o nome do
  arquivo salvo; o `*` desaparece em seguida. Abrir arquivo e carregar favorito
  também definem a base de comparação.

### Edição de objetos

- A aba criada por **Editar objeto** não guarda mais a definição/referência
  original do objeto (`AbaConsulta.seguranca`). Toda execução com DDL, inclusive
  a edição de procedures/funções/triggers/events/views, passa pelo executor
  seguro por script.
- O pré-voo agora recupera o alvo real de cada `DROP`/`CREATE` (inclusive
  `banco.nome` diferente do banco da aba). Se o usuário trocar o banco apenas no
  `DROP` e o `CREATE` falhar, a recuperação recria o objeto que foi realmente
  removido, em vez de usar a referência antiga da aba.
- A recriação faz `USE` no schema do alvo antes do `CREATE`, porque o
  `SHOW CREATE` devolve o nome sem schema; sem isso a recuperação caía no banco
  atual. `shared/restauracao-script.ts` e `tests/restauracao-script.test.ts`
  cobrem a sequência.

### SSH

- O cadastro da conexão ganhou **Iniciar túnel exposto ao conectar**, com
  endereço de escuta e porta (padrão `0.0.0.0:13306`). A porta é exposta
  automaticamente após a conexão SSH.
- Se o bind falhar (porta ocupada, IP inexistente) ou o mesmo perfil for aberto
  duas vezes na mesma porta, a sessão do banco continua funcionando: o cabo
  fica cinza com a corrente quebrada e o diálogo do túnel abre com o motivo,
  permitindo trocar a porta.
- `conexoes:testar`/`conexoes:bancos` não expõem a porta em conexões
  auxiliares. Normalização em `shared/tunel.ts`, coberta por
  `tests/tunel.test.ts`.

### Grade

- Digitar numa célula já entra em edição (o caractere digitado substitui o
  valor) e `↑`/`↓` durante a edição confirmam e vão para a célula de cima/baixo.
- Clicar novamente dentro da célula em edição mantém o input ativo e posiciona
  o cursor, em vez de confirmar e sair.
- `Ctrl+V` cola o conteúdo do clipboard na célula ativa; blocos TSV (Excel,
  LibreOffice e a própria grade) preenchem várias células e criam linhas novas
  quando passam do fim. O parser fica em `shared/grade-colar.ts`.

### Editor

- O editor SQL não quebra mais linhas automaticamente; o texto rola
  horizontalmente, preservando o alinhamento e a leitura de consultas longas.

### Formatação

- Corrige a perda do `BY` em `GROUP BY`/`ORDER BY` dentro de subconsultas, que
  virava `GROUP id_prod`/`ORDER id_prod`. Cláusulas compostas dentro de
  parênteses agora são preservadas inteiras, sem quebra de linha.
  Regressão coberta em `tests/formatador.test.ts` e validada com `EXPLAIN` em
  uma base de teste.
- Funções desconhecidas e funções reservadas (`LEFT`, `DATE`,
  `CURRENT_TIMESTAMP`, `DATABASE`, etc.) agora ficam coladas ao parêntese, sem
  espaço. Apenas palavras de cláusula (`IN`, `VALUES`, `EXISTS`...) mantêm o
  espaço antes de `(`.

### Debug

- **Functions, triggers e events** (2026-12-10): o instrumentador e o runner
  passaram a aceitar os quatro tipos de rotina. Functions e triggers executam
  em **modo trace** (eventos, hits e logpoints, sem pausa) porque o MySQL
  proíbe SQL dinâmico dentro deles e mantém os locks MyISAM do engine até o fim
  do statement externo; para isso o engine ganhou a procedure `checkpoint_fn`,
  sem `PREPARE`/`EXECUTE`. O corpo de um event é convertido em um `CREATE
  PROCEDURE` temporário preservando as linhas, então events pausam, avaliam
  expressões e restauram como as procedures. Em functions e triggers, a
  condição de breakpoint não é avaliada e o Evaluate fica desabilitado;
  triggers exigem o DML de disparo no painel. Engine v11. Arquivos:
  `shared/instrumentador-procedure.ts`, `main/db/debug-sql.ts`,
  `main/db/debug.ts`, `shared/tipos.ts`, `shared/i18n.ts`,
  `renderer/.../DialogoDebug.tsx`, `renderer/.../App.tsx` e
  `renderer/.../ArvoreObjetos.tsx`; testes em `tests/instrumentador.test.ts`,
  `tests/debug-engine.test.ts` e `tests/e2e/debug-ui.mjs`.
- **Step into sob demanda** (2026-12-11): a abertura instrumenta apenas a
  rotina raiz. No **F7** sobre um `CALL` ainda não instrumentado, o main lê o
  `SHOW CREATE` do callee, aplica o DDL em uma conexão auxiliar e o callee abre
  o próprio frame (`frameProprio`, com `enter_frame`/`leave_frame`); a janela
  recebe fonte/pontos do módulo novo via `EstadoDebug.modulosNovos`. Recursão
  usa um frame por invocação. Arquivos: `shared/instrumentador-procedure.ts`,
  `main/db/debug.ts`, `shared/tipos.ts` e
  `renderer/.../DialogoDebug.tsx`; testes em `tests/instrumentador.test.ts`,
  `tests/debug-engine.test.ts` e `tests/e2e/debug-ui.mjs`.
- **SQLSTATE/errno estruturados** (2026-12-11): eventos de exceção guardam
  `err_no`/`sql_state`; o `trace` recebe os dois campos e a UI mostra `SQLSTATE`
  e `errno` na timeline e no rodapé, com a pilha de chamadas disponível no
  painel. Engine v12
  (colunas migradas em `garantirAmbiente`). Arquivos: `main/db/debug-sql.ts`,
  `main/db/debug.ts`, `shared/instrumentador-procedure.ts`, `shared/tipos.ts`,
  `shared/i18n.ts` e `DialogoDebug.tsx`; teste no engine.
- **Editar variável e Immediate Window** (2026-12-11): clicar no valor de um
  local pausado abre o editor; o `checkpoint` avalia a expressão e entrega o
  valor ao bloco gerado pelo instrumentador, que aplica no local quando a
  execução continua (`control.edit_*`). O Immediate Window mantém histórico em
  `localStorage` e aceita `↑`/`↓`; functions/triggers em trace não editam.
  Arquivos: `main/db/debug.ts`, `main/ipc.ts`, `preload/index.ts`,
  `shared/instrumentador-procedure.ts`, `shared/tipos.ts`, `shared/i18n.ts` e
  `DialogoDebug.tsx`; testes no engine e E2E da UI.
- **Ajustes na janela de debug**: o resumo de instruções/variáveis saiu da
  linha visível do cabeçalho (onde truncava) e virou tooltip do título; o aviso
  de cópia temporária (**temporary copy · …**) ficou ao lado do nome da rotina,
  em vez de alinhado à direita, e o botão **Monitor** saiu do cabeçalho para a
  barra de ferramentas do rodapé, perto do chip da `StatusBar` da janela
  principal. A dica escrita de atalhos do cabeçalho foi removida; os atalhos
  continuam nos tooltips dos botões e na ajuda. A ajuda (F1) ganhou a seção
  **Debug window** com F7–F10 e a nota de modo trace. `DialogoDebug.tsx`,
  `DialogoAjuda.tsx` e `i18n.ts`.
- **Break on exception de runtime**: em MySQL 5.6+ cada statement é envolvido
  em um `EXIT HANDLER FOR SQLEXCEPTION`; o debugger pausa no erro, registra
  errno/SQLSTATE/mensagem e reemite o erro original com `RESIGNAL`. MySQL 5.5
  continua sem pause em erro de runtime (sem `RESIGNAL`). Engine v10.
- **Cursores**: procedures com `DECLARE CURSOR`, `OPEN`, `FETCH` e `CLOSE`,
  `DECLARE CONDITION` e handlers simples ou `BEGIN...END` agora são
  instrumentadas e depuráveis. O corpo do handler não recebe checkpoints; no
  MySQL 5.5 as chamadas internas do engine são isoladas por um handler NOT
  FOUND vazio para não acionar o handler do cursor. Engine atualizado para v9.
- **Guard de produção**: abrir debug em host remoto (banco, SSH ou jump) pede
  confirmação com os endpoints; o aviso aparece uma vez por servidor em cada
  execução e loopback não pergunta.
- **Sem rollback opcional**: o painel de parâmetros oferece **Não fazer
  ROLLBACK no final**, com aviso de que o DML será confirmado, e **Ler dados
  não confirmados (READ UNCOMMITTED)** para a janela principal enxergar a
  transação em andamento; o isolamento volta ao normal ao encerrar.
- **E2E da UI**: `tests/e2e/debug-ui.mjs` (`npm run test:debug-ui`) abre a
  janela, pausa, valida lock de banco/conexão, Monitor e liberação após Stop.
- **Trace copiável/exportável**: a timeline copia e exporta JSON e mostra o
  intervalo desde o evento anterior (precisão de segundos do `em`).
- **Conflito de restauração guiado**: quando o hash da rotina muda, a janela
  oferece **Manter minha versão**, **Restaurar original** ou cancelar.
- **Janela de debug**: posição/tamanho persistem em `debug-janela.json`, com
  clamp nos monitores visíveis; tema e idioma mudam ao vivo na janela aberta.
- **CI MySQL 5.7/5.5**: jobs `engine-mysql57` e `engine-mysql55` no workflow,
  além do E2E da UI com xvfb. MySQL 5.1 segue validado manualmente.
- **Sessão única com contexto travado**: enquanto a janela de debug está
  preparada ou a sessão está `running`/`paused`, a conexão e o banco do debug
  não podem ser trocados, fechados ou reconectados. Outras conexões continuam
  livres para consulta. A conexão em debug ganha o ícone de bug na
  `BarraConexoes`, a árvore mostra “Banco travado durante o debug” e o botão
  **Monitor** volta para a conexão/aba da rotina original.
- **Sem segunda sessão**: com uma sessão ativa ou janela preparada, o botão de
  debug e o **Trace routine** da árvore ficam bloqueados, mesmo após trocar
  de conexão; qualquer chamada passa por `abrirJanelaDebug` e recebe o aviso
  para finalizar a sessão atual. Sessões concluídas/erro/canceladas liberam.
- **Debugger interativo de rotinas**: o painel **Trace routine** agora
  pausa a execução e aceita **F7** (step in), **F8** (step over),
  **Shift+F8** (step out), **F9** (continuar até o próximo breakpoint) e
  **F10** (executar até o cursor), com botões equivalentes.
- Breakpoints por linha no gutter do código exibido no painel; podem ser
  adicionados/removidos antes ou durante a sessão.
- **Watcher ao vivo** das variáveis do frame atual, destaque de valores
  alterados, pilha de chamadas e valores finais de `OUT`/`INOUT`.
- O código do painel acompanha o frame atual: ao entrar em uma procedure
  chamada, a fonte dela é exibida (e a pilha permite voltar). Breakpoints são
  por módulo/linha, inclusive nas procedures chamadas.
- **Debug de cópia temporária pelo editor**: o botão de bug da barra superior
  extrai o `CREATE` de procedure/function/trigger/event da aba ativa (mesmo com
  edições não salvas), cria
  uma cópia `__ohmy_dbg_...`, instrumenta e executa a cópia, e a dropa no final.
  A rotina original não é alterada; se o app cair, a limpeza de órfãs remove a
  cópia.
- **Breakpoints no gutter do editor principal**, persistidos por rotina, com
  condição SQL, hit count, logpoint, ativação/desativação e modo temporário
  (some após a primeira pausa) no painel de debug.
- **Locais por frame**: a pilha seleciona o frame, o watcher mostra o snapshot
  daquele frame e o Evaluate resolve variáveis simples em frames externos.
- **Result sets e warnings** da rotina capturados ao final e exibidos no painel.
- **Restauração segura**: verificação do `SHOW CREATE` aplicado, botão
  **Restaurar manualmente** e encerramento gracioso que espera a restauração.
- **Debug em janela separada**: o debugger abre em uma janela própria,
  maximizada, com o código no centro e abas Locais/Breaks/Watch/Pilha/Trace à
  direita. Em janelas largas, o layout alterna para **colunas**: Parâmetros/
  Breakpoints à esquerda, código no centro, Locals/Watches/Evaluate/Pilha à
  direita e uma dock inferior retrátil com o trace completo. A escolha do
  layout persiste em `oh-my-sql:debug-layout`.
- **Editor principal livre**: a janela de debug não bloqueia edição, outros
  bancos, dump, backup, importação ou cópia. A integração é só o gutter de
  breakpoints: os pontos são enviados na abertura e mudanças na janela de debug
  são enviadas por IPC para a janela principal (e gravadas no `localStorage`
  compartilhado), voltando para o gutter do editor.
- **Acabamento da janela de debug**: o botão textual Close do rodapé foi
  removido; o aviso da cópia temporária fica ao lado do selo; a abertura mostra
  um loader no botão de bug (mantido até a janela ficar visível) e na janela;
  ao restaurar, a janela usa a altura da janela principal.
- **Timeline em coluna direita**: no layout em colunas, a linha do tempo saiu
  da dock inferior e virou uma coluna fixa à direita, redimensionável; ao
  recolher, a coluna desaparece e um botão flutuante no canto inferior direito
  a reabre (largura e estado persistidos em `oh-my-sql:debug-timeline-*`). No
  layout em abas ela continua como aba Trace.
- **DECLARE com múltiplas variáveis**: o instrumentador agora aceita
  `DECLARE chave, chavetmp VARCHAR(44) DEFAULT ''` e tipos com precisão como
  `DECIMAL(10,2)`, que antes falhavam na detecção do tipo.
- **Alternância editor ↔ debugger**: a `StatusBar` mostra um chip com a rotina e
  o estado do debug; clicar nele foca a janela de debug. O botão `Monitor` no
  cabeçalho do debugger volta para o editor. Assim dá para consultar dados na
  janela principal enquanto a rotina está pausada.
- **Uma sessão por vez**: com status `running`/`paused`, o botão de depurar
  fica desabilitado; a janela existente é reutilizada/focada.
- **Saída, filtro e marcadores**: a aba **Saída** mostra result sets/warnings, a
  linha do tempo tem filtro e contador, os pontos `SIGNAL` são marcados no
  gutter e as abas mostram contagens.
- **Barra de ferramentas de debug** no rodapé do painel, inspirada no Android
  Studio: restart, stop, resume, pause (no próximo checkpoint), step over/in/out,
  run to cursor e mute de breakpoints, com tooltips dos atalhos. A barra
  aparece desde a abertura, alinhada à esquerda; o play verde inicia a sessão e,
  quando pausada, continua.
- **Baixa latência e limites**: o checkpoint acorda a cada 20 ms (configurável
  em `control.sleep_ms`), o timeout de pausa é por tempo (padrão 5 min) e o
  número de eventos por sessão é limitado (padrão 100k).
- **Watches** fixados pelo usuário, atualizados em tempo real com o frame atual.
- O código do painel agora usa as **cores de sintaxe do tema**; ao passar o
  mouse sobre uma variável do frame atual, o tooltip mostra o valor corrente.
- **Evaluate** de expressões SQL no frame pausado: o instrumentador espelha as
  variáveis em `@ohmy_dbg_v_<nome>` e o `checkpoint` executa um `SELECT`
  preparado, devolvendo o resultado ou o erro sem despausar a rotina.
- Antes de abrir/iniciar o painel, sessões órfãs são limpas e a definição é
  relida do servidor; isso evita instrumentar duas vezes uma rotina que ficou
  instrumentada por uma queda anterior.
- Instrumentador reescrito para procedures com parâmetros `IN`/`OUT`/`INOUT`,
  blocos `BEGIN...END` aninhados, `IF/ELSEIF/ELSE`, `CASE`, `WHILE`, `REPEAT`,
  `LOOP` com labels, `LEAVE`/`ITERATE` e `CALL` entre rotinas instrumentadas.
  Procedures chamadas por `CALL` viram frames, permitindo step in/out entre
  elas; chamadas fora do subconjunto continuam como caixa-preta.
- Recuperação de sessões órfãs: ao iniciar o engine, sessões `running` de um
  processo que morreu são encerradas, as rotinas originais são restauradas a
  partir de `ohmy_dbg.routines` e a sessão é marcada como encerrada.
- `ohmy_dbg` ganhou a tabela `meta` (versão do engine), a tabela `control`
  (ação, cursor, breakpoints, frame/linha atuais) e as procedures
  `checkpoint`, `enter_frame` e `leave_frame`. A rotina continua sendo
  restaurada em `finally` após sucesso, erro, stop ou queda do app (na próxima
  inicialização).
- **Compatibilidade com MySQL 5.1 no debugger**: engine v8 evita
  `DATETIME(6)`/`NOW(6)`, `JSON_OBJECT`, `SIGNAL` e `GET DIAGNOSTICS`; o stop usa
  `ohmy_dbg.abortar`, as variáveis viajam em HEX e o GET DIAGNOSTICS só é usado
  em 5.6+. Conexões começam em `utf8` e sobem para `utf8mb4` quando o servidor
  suporta; o dump usa `SET NAMES` da sessão e tabelas novas do designer seguem
  o charset da conexão. Validado em MySQL 5.1.37 real, 5.5.62, 8.0.46 e
  MariaDB 11.8.
- **Recuperação de órfãs mais robusta**: a limpeza de sessões de um processo
  morto agora roda antes do DDL do engine e espera o `KILL` encerrar a thread,
  evitando travar em metadata lock de um checkpoint pausado.
- **Break on exception**: a opção `pararEmExcecao` cria breakpoints nos pontos
  `SIGNAL`/`RESIGNAL` e, em MySQL 5.6+, pausa no erro de runtime antes de
  reemitir; no 5.5, sem `RESIGNAL`, o erro só aparece no final.
- **Teste de integração do engine** (`tests/debug-engine.test.ts`): cobre
  pausa, step, condição/hit/log, breakpoint temporário, run to cursor, timeout,
  stop e limite de eventos contra um servidor real; roda com
  `OHMY_DEBUG_TEST_PORT` e é pulado por padrão. O CI cobre MySQL 8.0, 5.7,
  5.5 e MariaDB, além do E2E da UI; MySQL 5.1 segue validado manualmente.
- Ainda fora do escopo: SQL dinâmico e step back.

### Versão

- A versão exibida em Configurações agora vem de `app.getVersion()`
  (`package.json`), eliminando a cópia em `src/renderer/src/marca.ts` e a
  divergência entre a versão do pacote e a mostrada na interface. Arquivos:
  `src/main/ipc.ts`, `src/preload/index.ts`, `src/shared/tipos.ts`,
  `src/renderer/src/componentes/TelaConfiguracoes.tsx`, `src/renderer/src/marca.ts`
  e `README.md`.

### Documentação

- O README foi reduzido a porta de entrada e o manual operacional passou para
  `docs/guia-uso.md`, com `docs/instalacao.md`, `docs/recursos.md`,
  `docs/arquitetura.md`, `docs/release.md` e `docs/limitacoes.md`. O índice fica
  em `docs/README.md`. Também foram corrigidas referências obsoletas do debugger
  e do `AGENTS.md`.

## 0.75.0 — 2026-12-09

`Execução segura de scripts e objetos DDL, contadores da árvore mais confiáveis e melhorias no cadastro de favoritos/conexões.`

### Interface

- O banco selecionado na árvore agora é indicado apenas pelo nome em **negrito**
  e na cor da marca, sem faixa/fundo de seleção.
- **Duplo clique na aba de conexão** abre o cadastro do perfil para edição.
- O diálogo de salvar/editar favorito agora permite **criar uma pasta nova**
  pelo botão **+** ao lado do seletor, sem cancelar o cadastro; a pasta criada já
  fica selecionada para o favorito.

### Correções

- A contagem e a lista dos grupos de rotinas/triggers/eventos da árvore agora
  são atualizadas depois de um DDL e em **Recarregar metadados**. Uma falha
  isolada ao consultar `ROUTINES`/`EVENTS` (permissão ou system tables
  desatualizadas) não impede mais o carregamento de triggers.
- Scripts com DDL executados no editor — abertos de arquivo **ou colados** —
  ganharam proteção: o app captura snapshots de triggers, rotinas, eventos e
  views antes dos `DROP` e restaura os objetos originais se um `CREATE` falhar.
  A execução respeita `DELIMITER` quando presente e também entende blocos
  `BEGIN...END` sem a diretiva; tabelas/colunas e dados não são cobertos.
- A edição de triggers, rotinas, eventos e views guarda a definição original e
  executa o script instrução por instrução. Se o novo `CREATE` falhar depois do
  `DROP`, o objeto original é restaurado automaticamente; se a restauração
  falhar, o erro traz o SQL original para recuperação manual. DDL não é
  transacional no MySQL/MariaDB, então a proteção é compensatória.

## 0.74.2 — 2026-12-09

`Instalação da atualização com progresso visível, sem parecer travada.`

### Correções

- A instalação da atualização voltou a exibir a janela de progresso do
  instalador NSIS. Antes ela rodava com `/S` (silenciosa), parecendo travada
  entre o download e a reabertura do app. Continua sem o segundo prompt e
  reabre automaticamente na versão nova.

## 0.74.1 — 2026-12-09

`Tema claro padrão, atualização em uma etapa, histórico com SQL real, avisos na edição inline e F12 de INSERT.`

### Interface

- O tema claro **oh-my-SQL** passou a usar a paleta do One Light e virou o
  **padrão**; o tema escuro continua como **oh-my-SQL (Dark)**. O nativo
  **One Light** foi removido (quem o usava cai no novo oh-my-SQL).
- Ao aceitar **Download and install**, a atualização é instalada e o app
  reinicia automaticamente ao concluir o download; o segundo diálogo de
  reinício não aparece mais.
- Nova aba **History/Histórico** por conexão, aberta pelo ícone de relógio na
  barra superior: lista SQLs executados e o SQL real das edições inline, com
  horário, duração, linhas, erros e avisos. A exibição é compacta, em estilo log
  de console. A aba pode ser fechada e reaberta; **Clear history** limpa os
  registros imediatamente, sem confirmação. O histórico é de sessão e não entra
  no workspace.

### Correções

- Edição inline: warnings do MySQL/MariaDB (por exemplo, texto enviado para uma
  coluna `INT` em modo não estrito) agora são lidos com `SHOW WARNINGS` e
  exibidos em um **toast âmbar clicável** com a mensagem completa. Antes a
  alteração era aplicada silenciosamente (o valor podia virar `0` sem aviso).
- `F12` agora reconhece `INSERT INTO` e `INSERT IGNORE INTO` e quebra a lista de
  colunas uma por linha; antes a lista ficava toda na mesma linha, como se fosse
  parâmetro de função.

### Desempenho

- A árvore só consulta os contadores de linhas quando o grupo **Tables** é
  aberto; abrir a base deixou de disparar essa consulta. Os contadores passaram
  a usar `information_schema.TABLES.TABLE_ROWS` (aproximado) em vez de
  `SHOW TABLE STATUS`, reduzindo o custo em bases com muitas tabelas.

## 0.74.0 — 2026-12-09

`Enter na árvore, Ctrl+clique em rotinas, favoritos editáveis, rodapé de ações, reload da grade e instalação menor.`

### Interface

- **Enter** sobre uma tabela/view selecionada na árvore abre os dados, igual ao
  duplo clique; em rotinas/triggers/eventos abre a definição.
- **Ctrl+clique** numa chamada `rotina(` no editor abre a função/procedure para
  edição, se o usuário tiver `ALTER ROUTINE` + `CREATE ROUTINE` (ou
  `ALL PRIVILEGES`) no escopo; sem permissão, mostra um aviso.
- Clicar na estrela de uma aba já vinculada agora abre o favorito em **modo de
  edição** (título, observações e pasta preenchidos) em vez de oferecer um novo
  cadastro. O diálogo de edição ganhou **Excluir favorito** à esquerda, visível
  só nesse modo, com confirmação e desvinculação da aba.
- Os botões de **favorito**, **abrir**, **salvar** e **inserir** arquivo, além
  de **expandir editor**, saíram da barra de sub-abas e foram para o **rodapé do
  editor**, com o expandir alinhado à direita. A barra de abas fica só com as
  abas e o **+**; com muitas abas, a estrela não flutua mais sobre elas e os
  botões não somem com a rolagem.
- Cada grupo da árvore (**Tables**, **Procedures**, **Functions**, **Triggers**
  e **Events**) mostra um spinner no cabeçalho enquanto seu metadado carrega em
  segundo plano, ao lado do contador.
- A barra do resultado ganhou um botão de **reload** ao lado do `L<n>`: ele
  reexecuta a instrução que gerou a grade, mantendo a linha/origem e o modo de
  edição, e fica desabilitado enquanto a consulta roda.
- O grupo **Events** da árvore mostra no cabeçalho o estado global do
  `event_scheduler` do servidor (`ON`, `OFF` ou `DISABLED`) e, ao expandir, a
  linha `event_scheduler: <estado>`. O STATUS individual de cada evento continua
  separado; um evento ENABLED não roda com o scheduler global desligado.
  `SET GLOBAL event_scheduler = ON|OFF` executado no editor atualiza o badge
  automaticamente ao concluir. Mudanças feitas por outro cliente são relidas ao
  voltar o foco/visibilidade da janela, no máximo uma vez a cada 5 s.
- A dica do formulário SSH agora deixa explícito que o **Database host/port** é o
  MySQL visto do último SSH server (normalmente `127.0.0.1:3306`) e **não** a
  porta local do cabo/túnel. O README ganhou o caso “porta do cabo não é porta do
  banco” no troubleshooting de conexão SSH.

### Instalação

- O pacote passou a levar apenas os locales **en-US** e **pt-BR** do Chromium
  (`electronLanguages` no `electron-builder.yml`), removendo cerca de **49 MB**
  no Windows e **7,6 MB** no Linux.

## 0.73.2 — 2026-12-09

`Windows portable, diagnóstico de falha no forward SSH e conexão mais clara.`

### Atualizações

- Novo artefato **Windows portable** (`oh-my-SQL-<versão>-portable-x64.exe`):
  executa sem instalar, extraindo para a pasta temporária. Indicado para testes
  e máquinas sem permissão de instalação.

### Correções

- Falhas de `forwardOut` no túnel SSH agora são registradas e anexadas ao erro
  da sessão, junto de uma dica com o host/porta do banco e do SSH. Antes o
  mysql2 mostrava apenas “Connection lost: The server closed the connection.”,
  escondendo se o destino do banco estava errado, sem forwarding ou se o MySQL
  encerrou o handshake.

## 0.73.1 — 2026-12-09

`Discard workspace fecha conexões/abas e limpa o estado; tela de ajuda com atalhos (F1).`

### Interface

- **Tela de ajuda** com os atalhos, aberta pelo botão `?` da barra superior, pelo
  link da tela inicial ou por **F1**. Agrupa Geral, Editor SQL, Árvore de objetos
  e Grade de resultados; `Esc` ou o fundo fecham.

### Correções

- **Discard workspace** agora fecha as conexões e abas atuais, limpa o estado
  do app (esquemas, túneis, execuções) e remove `workspace.json` e o marcador
  `sessao-ativa`. A remoção entra na fila depois das gravações pendentes, então
  o arquivo antigo não é recriado; a próxima abertura não restaura nada.

## 0.73.0 — 2026-12-08

`Backup portátil, favoritos em pastas, arquivos .sql, Ctrl+S, temas oh-my-SQL (Dark/Light) com editor, SSH agent, RPM e detecção de queda de conexão.`

### Interface

- Tema padrão renomeado para **oh-my-SQL (Dark)** e trocado para a paleta
  escura própria (`#282a3a`, `#ffd76d`, `#ff657a`, etc.).
- **oh-my-SQL (Light)** adicionado como tema nativo claro, logo abaixo do tema
  padrão no seletor.
- **Editor de tema** em Configurações → Aparência: abre como painel lateral
  (sem escurecer o app), duplica o tema atual, expõe os 13 tokens da interface
  e os 13 da sintaxe, aplica prévia ao vivo e salva como tema **personalizado**
  (seção Custom no seletor). O lápis no seletor edita o tema salvo no mesmo
  `id`; **Salvar como novo** cria uma cópia. Removível e incluído no backup.
- Nos filtros da árvore, `↓` no fim do texto foca o primeiro resultado
  (objeto/coluna/banco) e `↑` no início volta ao cabeçalho do grupo/seção; no
  meio da palavra as setas movem o cursor.
- `Ctrl+F` na árvore foca a busca do contexto do nó: filtro do grupo para
  objetos e cabeçalhos (Views, Procedures, Functions, Triggers, Events, Tables),
  busca de Columns para coluna ou tabela/view aberta e filtro de bancos no nó do
  banco. Grupos fechados são abertos para receber o foco; índices/triggers de
  tabela usam o filtro do grupo Tables.
- A estrela de favoritos foi para o **início da faixa de abas** (fixa ao rolar):
  preenchida quando a aba ativa veio de um favorito, âmbar com um ponto quando o
  SQL foi alterado e vazada nas abas comuns. `Ctrl+S`/o botão Salvar atualizam
  o favorito e limpam o aviso.
- Carregar um favorito na aba atual agora sincroniza o documento do editor
  imediatamente (antes o texto antigo continuava na tela).
- A estrela acompanha a largura do gutter do editor, mantendo a borda vertical
  contínua com 1, 2 ou 3 dígitos de número de linha.
- **Backup completo portátil** em Configurações: exporta/importa um `.ohmysql`
  com conexões (senhas e chaves SSH), favoritos/pastas, workspace, configurações
  e temas, cifrado com passphrase (AES-256-GCM + scrypt). Funciona entre Linux e
  Windows; a importação re-cifra os segredos com o `safeStorage` local.
- **Favoritos em pastas**: lista lateral com Todas/Sem pasta e pastas, contagem,
  criação, renomeação e exclusão; seletor de pasta em cada favorito e no diálogo
  de salvar. Excluir uma pasta move os favoritos para Sem pasta.
- `Ctrl+S`/`Cmd+S` no editor salva a aba ativa: no arquivo associado ou, se o
  script veio de um favorito, atualiza o SQL desse favorito preservando título e
  observações.
- **Abrir arquivo SQL** cria uma aba com o nome do arquivo (truncado com `...`
  quando necessário); **Salvar** grava no mesmo caminho (ou pede o destino na
  primeira vez); **Inserir script do arquivo** insere o conteúdo na
  seleção/cursor da aba ativa, sem criar outra aba.
- O filtro global da árvore agora filtra apenas bancos; cada grupo, inclusive
  **Tables**, tem o seu próprio filtro por nome.
- O botão **Recarregar bancos** foi para o cabeçalho **Objects**, alinhado à
  direita com o **Recarregar metadados** da barra de filtro.
- Os grupos **Views**, **Procedures**, **Functions**, **Triggers** e **Events**
  ganharam filtro próprio por nome, com contador `visíveis/total`, limpeza pelo
  X/`Esc` e mensagem de nenhum resultado.

### SSH

- Nova autenticação **SSH agent** para o servidor SSH e para o jump host, usando
  as chaves do `ssh-agent` (`SSH_AUTH_SOCK`; no Windows, o agente do OpenSSH) —
  útil para chaves com passphrase ou de hardware.
- Bastions que só oferecem `keyboard-interactive` agora autenticam com a senha
  configurada; antes a conexão era recusada mesmo com a senha correta.
- O perfil preserva `autenticacao: 'agente'` ao salvar (antes era convertida
  para chave) e a opção aparece no formulário para os dois saltos.

### Atualizações

- O instalador do Windows passou a ser **one-click** e a atualização roda em
  modo silencioso (`/S` + `--force-run`): baixa, fecha o app, instala e reabre
  na versão nova, sem as páginas de Next/Next.
- Novo alvo **`.rpm`** (Fedora/openSUSE) no build e no workflow de release;
  `.rpm` e `.deb` agora se atualizam pelo próprio app com `dnf`/`apt` via
  `pkexec`/`sudo`, em vez de abrir a página da release.

### Correções

- **Queda de conexão**: quando o túnel/rede cai, a sessão é descartada e o app
  marca a aba como fechada, mostra o ícone quebrado, limpa a árvore, cancela as
  execuções pendentes, desabilita os botões de gerenciamento e remove o túnel
  do dock. Antes a interface continuava dizendo "conectada" e a reconexão pela
  tela de conexões podia não fazer nada.
- Reconectar pelo botão da barra lateral ou pelo duplo clique na tela de
  conexões volta a abrir a sessão e atualizar a árvore.
- **Backup do banco** e **copiar banco** ficam desabilitados quando a conexão
  ativa cai ou está fechada; antes o banco selecionado continuava no estado e os
  botões permaneciam clicáveis.
- **Hover dos temas claros**: a paleta aplicava o `painel2` como `--painel2`,
  mas o CSS lia `--painel-2`, então o fundo de hover ficava sempre com o cinza
  escuro padrão (`#2f343d`) em qualquer tema (quase preto no One Light e nos
  temas claros do VS Code). A variável agora casa com o utilitário
  `bg-painel2`.
- Temas do VS Code sem `type` no JSON (Light+, Visual Studio Light, Solarized
  Light…) eram importados como escuros e agora usam a luminância do fundo para
  decidir o tipo; os temas já salvos são corrigidos na leitura.

## 0.72.0 — 2026-12-08

`F6` na árvore, filtro pelo grupo Tables, recarga de metadados, conexões por aba,
desempenho do designer e da árvore, diálogos com tamanho fixo e correções de
eventos/atalhos.

### Interface

- `F6` na árvore edita o item selecionado: tabela abre o designer, índice abre
  o designer na aba de índices (ou colunas, se PRIMARY), e rotinas, funções,
  triggers e eventos abrem a aba de edição com DROP/CREATE.
- Clicar no grupo **Tables** já filtra pelas tabelas daquele banco, sem precisar
  selecionar uma tabela antes.
- Tamanho fixo também na lista de conexões, favoritos, formulário de conexão,
  configurações, dump, cópia, importação, comparação de linhas e prévia de
  edição — filtrar, mostrar mensagens ou trocar o conteúdo não redimensiona
  mais a janela.
- Botão **Recarregar metadados** na árvore de objetos: descarta o cache da
  conexão e recarrega as bases abertas, além de limpar detalhes de tabelas.
- O designer de tabelas mantém o mesmo tamanho ao alternar entre Colunas,
  Índices, FKs, Opções e SQL.

### Desempenho

- O designer de tabelas abre com `SHOW FULL FIELDS`, `SHOW KEYS` e
  `SHOW TABLE STATUS` em paralelo no pool de metadados, em vez de consultas
  sequenciais ao `information_schema`. O esquema completo da base passa a ser
  carregado só ao abrir a aba de chaves estrangeiras.
- As FKs do designer usam `KEY_COLUMN_USAGE` + `REFERENTIAL_CONSTRAINTS`
  separadas; o JOIN anterior podia levar dezenas de segundos em servidores
  grandes.
- A árvore abre com `SHOW FULL TABLES` e carrega rotinas/eventos/triggers e os
  contadores de linhas em segundo plano, mantendo os contadores visíveis sem
  bloquear a listagem.

### Correções

- Cada aba de script passa a ter a própria conexão MySQL: consultas em abas
  diferentes rodam em paralelo, sem uma consulta lenta enfileirar as demais.
- O **Cancel** atinge somente a consulta da aba ativa; as outras continuam, e
  uma aba cuja consulta já terminou não fica mais com loading indefinido.
- O erro do `KILL QUERY` não aparece como falha da consulta cancelada.
- `Esc` no designer fecha somente o diálogo; não limpa mais o filtro da árvore
  atrás. A árvore ignora teclas enquanto há um modal aberto, e o designer captura
  o `Esc` antes da propagação.

## 0.71.0 — 2026-12-08

Filtro e ordenação na grade, zoom por roda do mouse, status dos eventos e
melhorias de workspace/conexão.

### Interface

- Filtro local na barra da grade: ícone de funil abre um diálogo com busca de
  coluna, condição, valor, várias condições e combinação **E/OU**. O filtro vale
  só para as linhas carregadas e mantém visíveis linhas novas e edições
  pendentes. O diálogo abre com altura fixa para a lista de colunas não ficar
  cortada.
- Clique no título de uma coluna da grade ordena o resultado (ascendente →
  descendente → sem ordenação), sem reexecutar a consulta; `NULL` fica no fim.
- `Ctrl`/`Cmd` + roda do mouse no editor SQL aumenta/diminui a fonte, com o
  tamanho salvo nas configurações.
- `Ctrl`/`Cmd` + roda do mouse sobre a árvore de objetos ajusta a fonte da
  interface, como o zoom do editor.
- Eventos na árvore aparecem em **verde** quando habilitados e em **vermelho**
  quando parados, com o status no tooltip.

### Correções

- Reconectar uma conexão após editar o perfil (ex.: usuário com mais
  permissões) invalida o cache de metadados e recarrega a árvore, exibindo
  rotinas/triggers que antes não apareciam.
- A lista de conexões mostra o selo **OPEN** e o ponto em **vermelho** quando a
  aba está aberta mas a conexão caiu (âmbar enquanto conecta, verde conectada).
- Workspace passa a gravar a conexão e a aba de script ativas de forma síncrona
  ao fechar, além da gravação em toda execução; a restauração localiza a
  conexão salva mesmo quando algum perfil não existe mais.
- Conexão com MySQL 5.0/5.1 e senha antiga (`mysql_old_password`): a resposta do
  switch legado passa a incluir o terminador nulo exigido pelo servidor, que
  devolvia `Bad handshake`.
- O `LIMIT` automático não é mais inserido antes de um literal no fim da
  consulta (ex.: `... WHERE nome = 'x'`).

## 0.70.3 — 2026-12-08

### Interface

- Espaçamento da seção **Updates** em Configurações alinhado ao das demais
  seções (margem abaixo do Workspace e antes do rodapé).

## 0.70.2 — 2026-12-08

### Atualizações

- O diálogo passa a mostrar as notas de **todas** as versões entre a instalada
  e a mais recente (`fullChangelog`), com o número da versão em cada bloco, em
  vez de apenas as notas da versão de destino.

## 0.70.1 — 2026-12-08

### Interface

- Os créditos em Configurações agora abrem o repositório do projeto ao clicar
  em `elethryck`.

## 0.70.0 — 2026-12-08

Primeira versão estável da linha 0.70.0, consolidando as betas 1–3.

### Correções

- Notas da release: as quebras de linha do Markdown (que o GitHub envia como
  `<br>`) viram espaço, títulos ganham espaçamento e listas ficam sem linhas em
  branco entre os itens.

## 0.70.0-beta.3 — 2026-12-08

### Atualizações

- Seção **Updates** em Configurações com a versão atual e o botão **Check for
  updates**; a verificação manual deixa de depender do menu **Help** oculto.
- Notas da release exibidas como texto simples: o HTML do feed do GitHub é
  convertido (parágrafos, listas e links) antes de aparecer no diálogo.
- O corpo da release no GitHub passa a ser extraído da seção correspondente do
  `CHANGELOG.md` pelo workflow, com as notas automáticas do GitHub em seguida.

### Correções

- Notas da release deixam de aparecer como HTML cru no diálogo de atualização.
- Verificação manual acessível em Configurações, sem depender do menu oculto.

## 0.70.0-beta.2 — 2026-12-08

### Atualização

- Release de teste do fluxo de atualização da beta.1: mesma base da beta.1,
  com a versão incrementada para validar aviso, notas, download e reinício.

## 0.70.0-beta.1 — 2026-12-08

### Primeira beta

- Reúne as novidades das versões 0.69.0 (SSH com jump host, cofre de chaves,
  porta local para o ERP, palavras-chave em maiúsculas e dock de túneis) e a
  base de atualização via GitHub Releases.
- Builds beta (`-` na versão) passam a considerar releases prerelease; builds
  estáveis continuam no canal stable.
- Galeria/documentação com prints das conexões SSH, dock de túneis, editor com
  palavras-chave em maiúsculas e diálogo de atualização beta.

## 0.69.0 — 2026-12-08

### Adicionado

- **Palavras-chave em maiúsculas no editor**: ao digitar espaço, `(`, `,`,
  operador ou `Enter` depois de uma palavra-chave/função MySQL, a palavra é
  convertida para maiúsculas; strings, comentários e identificadores entre
  crases ficam intactos.
- **Conexão por SSH com jump host**: perfil com SSH server e `ProxyJump`
  opcional, autenticação por chave privada ou senha. Chave, passphrase e senha
  SSH ficam no cofre do sistema (`safeStorage`); o renderer só vê o nome da
  chave e indicadores de segredo guardado.
- **Porta local do túnel SSH**: cada aba de conexão SSH tem o ícone de cabo;
  ao ativar, uma **dock de túneis ativos** mostra porta + conexão à direita e
  permanece visível ao trocar de aba. O ERP/outras ferramentas usam o mesmo
  túnel e credenciais MySQL; endpoint com cópia e aviso para bind fora de
  `127.0.0.1`.

## 0.68.0 — 2026-12-07

### Documentação

- README reformulado para refletir o estado atual (0.68.0), com uma seção de
  **Recursos e diferenciais** destacando a **comparação de linhas**, o
  **controle fino do workspace**, as múltiplas sessões, o cancelamento
  resiliente, o limite configurável de resultados e a busca/navegação por
  teclado.
- Novas seções para comparação de linhas, limite de resultados e busca/
  substituição no editor; atalhos, limitações e próximos passos atualizados.
- Descrição do fluxo de publicação e de como testar as atualizações.
- Galeria de telas em `docs/prints/` com o tema padrão, One Monokai, One Light e
  o diálogo de comparação de linhas; bloco do README marcado para facilitar a
  substituição das imagens.

### Corrigido

- O campo **Rows/Linhas** agora aparece também quando a consulta tem `LIMIT`,
  mostrando o valor declarado desabilitado — antes ele simplesmente sumia.
- Cancelar uma consulta e executar outra em seguida não deixa mais o erro/estado
  da execução antiga sobrescrever o novo resultado (token por aba).
- `F9` com a conexão fechada mostra o aviso para reconectar em vez de não fazer
  nada.

### Infraestrutura

- Workflow `.github/workflows/release.yml`: build Windows/Linux em tag `v*`,
  validação de versão, `typecheck`, empacotamento e publicação dos artefatos
  (NSIS, AppImage, `.deb` e arquivos `latest*.yml`) numa release do GitHub.

## 0.67.0 — 2026-12-07

### Adicionado

- **Base de atualizações via GitHub Releases** com `electron-updater`:
  verificação silenciosa no arranque e a cada 24 h, menu **Help → Check for
  updates…** e diálogo com versão, notas da release, **Download and install**,
  **Later** e **Skip this version**. A versão pulada fica em `config.json`.
- AppImage/NSIS podem baixar e instalar pelo próprio app; `.deb` abre a página
  da release para download manual. Em desenvolvimento a checagem fica desligada
  e informa que só funciona no app empacotado.
- `publish: github` no `electron-builder.yml` apontando para
  `elethryck/oh-my-SQL`.

## 0.66.0 — 2026-12-07

### Corrigido

- **Cancelar com a conexão caída**: se o `KILL QUERY` não puder ser enviado
  (rede/servidor inacessível), o app tenta por poucos segundos e então encerra
  a sessão local à força. O loading e o botão Cancel somem na hora, a conexão
  fica como **closed** com o botão **Reconnect** e não é mais necessário matar
  o processo do app.
- Erros ao cancelar agora são exibidos; o antigo aviso genérico de “nada para
  cancelar” foi removido desse fluxo.

## 0.65.0 — 2026-12-07

### Corrigido

- A recarga disparada pelo campo de limite agora mostra **Running…** e o botão
  **Cancel** na própria grade, inclusive quando a consulta termina rápido. O
  valor é lido direto do campo no `Enter`, evitando usar um valor antigo.

## 0.64.0 — 2026-12-07

### Adicionado

- **Limite configurável no rodapé da grade**: campo numérico com o valor atual
  (padrão 500). Pressione `Enter` para recarregar o resultado com a nova
  quantidade; `0` desativa o truncamento e mostra todas as linhas. O valor é
  salvo nas preferências e usado tanto na execução inicial quanto nas
  recargas.

## 0.63.0 — 2026-12-07

### Alterado

- **Limite aplicado no servidor**: quando um `SELECT` simples não tem `LIMIT`,
  o app envia `LIMIT 501` ao servidor em vez de baixar a tabela inteira e cortar
  só na grade. As 500 linhas exibidas continuam iguais e o aviso de truncamento
  é mantido. Consultas com `LIMIT` declarado não são reescritas.
- Scripts com várias instruções e consultas com `INTO`, `FOR UPDATE`,
  `LOCK IN SHARE MODE` ou `PROCEDURE` continuam sem reescrita (corte apenas na
  exibição), para não alterar a semântica.

## 0.62.0 — 2026-12-07

### Adicionado

- **Navegação por teclado na grade de resultados**: setas movem entre células;
  `Home`/`End` vão ao início/fim da linha; `Ctrl+Home`/`Ctrl+End` ao
  início/fim do resultado; `PageUp`/`PageDown` pulam uma tela; `Tab`/`Shift+Tab`
  percorrem as células e liberam o foco nas pontas. Funciona também em
  resultados somente leitura e rola automaticamente até linhas virtualizadas.
- `Tab` dentro da edição de célula confirma o valor e foca a célula seguinte.

## 0.61.0 — 2026-12-07

### Alterado

- **Limite padrão de resultados**: consultas sem `LIMIT` passam a exibir no
  máximo **500 linhas** (antes 5.000), com o aviso de truncamento.
- **`LIMIT` declarado prevalece**: se a instrução tiver `LIMIT` literal
  (`LIMIT n`, `LIMIT n OFFSET m` ou `LIMIT m, n`), o limite de exibição passa a
  ser o valor digitado, mesmo para 100 mil linhas. `LIMIT` em subconsultas é
  ignorado no cálculo.

## 0.60.0 — 2026-12-07

### Adicionado

- **Cancelar consulta em andamento**: enquanto uma execução roda, o painel de
  resultados exibe **Running…** com um botão **Cancel** — tanto no estado vazio
  quanto acima de um resultado anterior. O cancelamento usa `KILL QUERY` numa
  conexão auxiliar e mantém a sessão aberta; o erro de interrupção aparece na
  aba.

## 0.59.0 — 2026-12-07

### Alterado

- **Confirmação de conexão**: os botões **Cancelar**, **Conectar sem salvar** e
  **Salvar e conectar** agora ocupam a mesma largura/altura e ficam em uma única
  linha, nessa ordem. O diálogo ficou um pouco mais largo para acomodar os
  rótulos em PT-BR e EN.

## 0.58.0 — 2026-12-07

### Adicionado

- **Busca no Table Designer**: a aba Columns ganhou filtro por nome, tipo ou
  comentário, com contador de resultados, botão de limpar, `Ctrl+F` para focar
  e `Esc` para limpar. A linha em edição continua visível mesmo que deixe de
  casar com o filtro.

## 0.57.0 — 2026-12-07

### Alterado

- **Visual da busca do editor**: o painel deixou de ocupar toda a largura e
  virou um cartão compacto no rodapé, dimensionado pelo conteúdo. Campos e
  botões agora têm a mesma altura e espaçamento, os checkboxes ficam alinhados
  com os rótulos e o painel acompanha o tema claro/escuro.

## 0.56.0 — 2026-12-07

### Adicionado

- **Busca do editor localizada**: o painel de localizar/substituir do editor
  agora usa os rótulos do idioma da interface (`editor.search.*`).
- **`Ctrl+H`** abre a busca já com o foco no campo de substituição.

## 0.55.0 — 2026-12-07

### Adicionado

- **`Ctrl+F` na árvore**: foca o filtro de colunas da tabela em contexto,
  abrindo o grupo Columns se necessário. Sem tabela expandida, foca o filtro
  principal. No próprio filtro, apenas seleciona o texto.

## 0.54.0 — 2026-12-07

### Adicionado

- **Filtro por digitação**: com o foco na árvore de objetos, começar a digitar
  preenche o campo de filtro e move o foco para ele, como uma busca rápida.
  Campos de texto (inclusive a busca de colunas) continuam funcionando
  normalmente.

## 0.53.0 — 2026-12-07

### Adicionado

- **Seleção nos detalhes da tabela**: colunas, índices e triggers agora ficam
  destacados ao clicar ou focar, com navegação por `↑`/`↓` entre os registros e
  `→`/`←` para abrir, entrar, recolher e voltar ao nó pai.
- **Busca em Columns**: campo de filtro dentro do grupo de colunas, por nome ou
  tipo; `Esc` limpa e `↑`/`↓` no campo levam ao cabeçalho ou à primeira coluna.

## 0.52.0 — 2026-12-07

### Adicionado

- **Sidebar redimensionável**: arraste a borda direita para ajustar a largura
  entre 200 e 560 px; a largura é salva entre sessões.

## 0.51.0 — 2026-12-07

### Alterado

- O botão principal do formulário de conexão passou de **Salvar** para
  **Conectar**. Se a conexão é nova ou foi alterada, o app pergunta se deseja
  salvar antes; é possível salvar e conectar, conectar sem salvar ou cancelar.
  Sem alterações, conecta direto.

### Corrigido

- Falhas ao salvar/conectar agora fecham a confirmação e exibem o erro no
  formulário.

## 0.50.0 — 2026-12-07

### Adicionado

- **Várias conexões no mesmo servidor**: abrir uma conexão salva cria uma nova
  aba/sessão mesmo que o perfil já esteja aberto; cada aba tem id próprio e as
  repetidas recebem sufixos `(1)`, `(2)`.
- Ao salvar uma conexão nova, ela é aberta automaticamente, sem precisar voltar
  à tela de conexões.

## 0.49.0 — 2026-12-07

### Adicionado

- **Vários bancos por conexão**: o campo Banco(s) aceita nomes separados por
  `;` (`cortex;cortex_teste`); a árvore mostra apenas esses bancos e o primeiro
  vira o contexto inicial. Em branco, exibe todos.
- **Lupa de bancos** no formulário de conexão: conecta com as credenciais
  informadas, lista os bancos acessíveis, filtra e adiciona por duplo clique.

## 0.48.1 — 2026-12-07

### Corrigido

- O filtro permanece ao selecionar índices e triggers de uma tabela. O escopo
  do filtro (`tabelas`/`bancos`) agora é independente do tipo do objeto
  selecionado, então clicar/editar uma trigger não redesenha a árvore nem
  limpa o filtro.

## 0.48.0 — 2026-12-07

### Melhorado

- Triggers da árvore e dos detalhes da tabela agora usam `SHOW TRIGGERS` em vez
  de `information_schema.TRIGGERS`, acelerando bases com centenas de triggers.
- Hosts, usuários e nomes de banco são normalizados ao salvar/conectar: bytes
  nulos e espaços das pontas são removidos (corrige hosts colados de túneis,
  como `100.89.29.92\0`).

## 0.47.0 — 2026-12-07

### Corrigido

- O filtro da árvore não é mais limpo ao selecionar outra tabela; a lista e o
  foco da tabela escolhida permanecem.

### Adicionado

- Botão **X** dentro do campo de filtro e `Esc` para limpar o filtro.

## 0.46.0 — 2026-12-07

### Adicionado

- **Copiar seleção**: as linhas marcadas são copiadas para a área de
  transferência no formato TSV do TXT (cabeçalho + linhas, CRLF).
- **Comparar seleção**: diálogo compara as linhas marcadas campo a campo e
  destaca os valores diferentes, com resumo da quantidade de campos divergentes.

## 0.45.0 — 2026-12-07

### Adicionado

- **Editor em tela cheia**: botão na barra de sub-abas expande o editor sobre
  toda a janela e o restaura; texto, cursor, seleção e histórico são mantidos,
  e a grade fica oculta durante o modo expandido.

## 0.44.0 — 2026-12-07

### Melhorado

- **Formatador SQL**: rotinas (`PROCEDURE`, `FUNCTION`, `TRIGGER`, `EVENT`) agora
  indentam `BEGIN`, `IF/ELSEIF/ELSE`, `LOOP`, `WHILE`, `REPEAT` e
  `END IF`/`END LOOP` com 4 espaços por nível.
- Scripts múltiplos formatados juntos ficam separados por uma linha em branco.
- O divisor de instruções reconhece `IF (...)`/`WHILE (...)` no início da
  instrução, então `F9`/`F12` tratam a rotina inteira.

### Adicionado

- **Tab/Shift+Tab no editor**: recuo e desrecuo de blocos com 4 espaços,
  semelhante ao VS Code.

## 0.43.0 — 2026-12-07

### Melhorado

- Abertura de bases em servidores carregados: pool de metadados separado da
  conexão de consultas, lista de objetos em uma única consulta `UNION`, cache de
  60 s, deduplicação de requisições e prefetch em background das bases ativa e
  das abas abertas. DDL continua forçando a recarga.

## 0.42.0 — 2026-12-07

### Alterado

- O **Create trigger** do grupo geral de Triggers agora usa o mesmo scaffold do
  grupo Triggers da tabela: `CREATE ... TRIGGER ...` sem aspas/crases, banco
  preenchido e `<TABLE_NAME>_EVENT_ACTION`/`ON banco.<TABLE_NAME>` no geral. Na
  tabela, o nome e o `ON` usam a tabela real.

## 0.41.0 — 2026-12-07

### Adicionado

- **Cópia rápida na grade**: `Ctrl+C` copia o valor da célula ativa sem precisar
  selecionar o texto; funciona também em resultados somente leitura.
- **Navegação da árvore por teclado**: `↑`/`↓` movem a seleção, `→`
  expande/entra no primeiro filho e `←` recolhe ou sobe para o pai.
- **Conexões com senha antiga**: opção **Senha antiga (pré-4.1)** e plugin
  `mysql_old_password` no processo principal.

### Corrigido

- Os checkboxes de seleção de linha da grade não desmarcam mais as linhas já
  selecionadas ao marcar uma a uma. A coluna de seleção inteira agora alterna a
  linha, evitando que um clique ao lado do checkbox caia na linha e zere a
  seleção.

## 0.40.0 — 2026-12-07

### Alterado

- **Seções recolhíveis na tabela**: Columns, Indexes e Triggers começam
  recolhidas e só renderizam o conteúdo quando abertas, evitando listas enormes
  em tabelas com centenas de colunas.

### Adicionado

- **Menu de contexto de índice**: criar, editar, excluir e gerenciar índices.
  Criar/editar/gerenciar abrem o designer na aba Índices; excluir roda
  `DROP INDEX` (ou `DROP PRIMARY KEY` no índice primário) após confirmação.

## 0.39.0 — 2026-12-07

### Adicionado

- **Triggers na árvore da tabela**: o grupo Triggers fica sempre visível e
  oferece **Create trigger** ao clicar no cabeçalho, no botão `+` ou no menu de
  contexto, abrindo um scaffold no formato `CREATE ... TRIGGER ...` com banco e
  tabela preenchidos e nome no padrão `<tabela>_EVENT_ACTION`
  (`cortex.loja_EVENT_ACTION`); `BEFORE/AFTER INSERT/UPDATE/DELETE` permanece
  como placeholder, com comentário de `DEFINER` e sem `DELIMITER`
  (`modeloTriggerTabela`).
- Triggers vinculados podem ser abertos com duplo clique e têm o mesmo menu dos
  triggers globais (ver definição, editar, copiar nome).

## 0.38.0 — 2026-12-07

### Adicionado

- **Destaque na árvore**: o objeto selecionado fica realçado e o filtro muda de
  escopo — tabela filtra as tabelas do banco dela; banco (ou nada) filtra os
  bancos.
- **Detalhes da tabela**: expandir uma tabela mostra Columns (tipo, NULL, PK),
  Indexes (colunas e unicidade) e os Triggers vinculados, com cache invalidado
  após DDL.
- IPC `schema:detalhes` e `metadados.detalhesTabela`.

## 0.37.0 — 2026-12-07

### Adicionado

- **Designer de tabelas**: criar e alterar tabelas visualmente em abas de
  colunas (tipo, NULL, default, auto incremento, PK, comentário), índices,
  chaves estrangeiras, opções (engine/charset/collation/comentário) e prévia do
  SQL gerado.
- Validação de nomes/tipos, chave primária, AUTO_INCREMENT e índices/FKs.
- `CREATE TABLE` para novas tabelas e `ALTER TABLE` comparativo para existentes,
  com suporte a renomear colunas (`CHANGE COLUMN`).

## 0.36.0 — 2026-12-07

### Adicionado

- **Importação de script SQL**: escolhe `.sql`, conexão e banco inicial
  opcional; leitura em streaming com suporte a `DELIMITER`, strings e
  comentários; progresso/cancelamento e opção de parar no primeiro erro (ou
  continuar e listar os erros). A árvore do destino é atualizada ao concluir.
- **Barra superior** com botões para criar banco, backup, importar e copiar,
  preenchendo o espaço entre a execução e o seletor de tema.
- Diálogo **Criar banco** e IPC `schema:criarBanco`; após criar, o banco entra na
  lista e é selecionado.

## 0.35.0 — 2026-12-07

### Adicionado

- **Copiar banco entre conexões abertas**: origem e destino podem ser hosts
  diferentes ou duas bases na mesma conexão; o banco de destino é criado
  automaticamente se não existir.
- Seleção de objetos com **filtro**, limpar filtro, marcar/desmarcar todos e
  checkbox por grupo/objeto.
- Banco de destino em **dropdown** com os bancos existentes do servidor de
  destino e a opção **New database…** para digitar um nome novo. Quando o
  destino é o mesmo servidor, o banco de origem não aparece na lista e o nome
  digitado é validado: usar o mesmo nome do banco de origem bloqueia a cópia
  (inclusive variações de maiúsculas/minúsculas).
- Modo estrutura+dados, somente estrutura ou somente dados; `DROP` no destino;
  INSERT em lote ou linha a linha; ignorar `DEFINER`; copiar triggers
  associados.
- Cópia em streaming com progresso e cancelamento; views/rotinas/triggers/
  eventos recriados e triggers depois dos dados.

## 0.34.1 — 2026-12-07

### Corrigido

- A lista de objetos do dump não é mais limitada a 340 px: ocupa a altura
  disponível do diálogo e rola dentro dela.
- O filtro de objetos ganhou um **X** para limpar o texto digitado.

## 0.34.0 — 2026-12-07

### Adicionado

- Duplo clique na área vazia da barra de conexões abre a tela de conexões.
- Duplo clique na área vazia das abas de script cria uma nova aba de consulta
  (mesmo efeito do `+`).
- O tooltip do `+` da barra de conexões agora diz **New connection (Ctrl+K)**
  em vez de “New query”.

## 0.33.1 — 2026-12-07

### Corrigido

- Cabeçalho **OBJECTS** da barra lateral na mesma altura (36 px) da barra de
  abas de conexão, alinhando as duas colunas.

## 0.33.0 — 2026-12-07

### Adicionado

- **Backup do banco como SQL dump** pelo menu de contexto do banco, com:
  - modo estrutura/dados/ambos;
  - seleção por objeto (tabelas, views, procedures, funções, triggers, eventos)
    com filtro e marcar/desmarcar todos os visíveis;
  - `CREATE DATABASE`, `USE`, `DROP ... IF EXISTS`, `FOREIGN_KEY_CHECKS=0`,
    ignorar `DEFINER`, BLOB em HEX e versão no cabeçalho;
  - INSERT linha a linha ou em lote;
  - `SET GLOBAL max_allowed_packet` opcional no início (com restauração);
  - progresso por objeto/linhas e cancelamento;
  - streaming de dados e gravação atômica do arquivo;
  - `DELIMITER` para rotinas/triggers/eventos e triggers depois dos dados.
- **Exportação do resultado como INSERTs** (SQL), com tabela alvo, `CREATE
  TABLE` e `DROP` opcionais, linha/bulk e uso das linhas marcadas ou todas.
- Menu **Exportar** unificado na grade: CSV, Excel (XLSX), XML, TXT e SQL.

## 0.32.0 — 2026-12-06

### Alterado

- **`F9` volta a abrir sempre em Read only**, inclusive para consultas de uma
  tabela; o duplo clique na célula não entra mais em edição sozinho. O `F8`
  é quem executa e seleciona a primeira tabela para edição.
- Abrir uma tabela pela árvore continua entrando direto em modo de edição.
- Cancelar as alterações pendentes ou trocar de banco/tabela **não pede
  confirmação**; as pendências são descartadas direto.
- O salvamento não pede confirmação para uma linha (inclusive exclusão única).
  A prévia com SQL/`EXPLAIN` aparece somente quando o lote altera mais de uma
  linha.

## 0.31.0 — 2026-12-06

### Alterado

- **`F8` agora executa a consulta** (como `F9`) e já entra em modo de edição:
  seleciona a primeira tabela da consulta mesmo em joins, em vez de deixar a
  grade em **Read only**.
- O atalho `F8` deixou de salvar alterações; o salvamento continua pelo botão
  **Salvar** (que não mostra mais `(F8)`).
- `Shift+F8` executa o script inteiro e entra em modo de edição.

## 0.30.0 — 2026-12-06

### Alterado

- A prévia do SQL do resultado agora usa a **linha do editor** (`L1`, `L3`…)
  em vez de tags `#SQLn`: o rótulo indica onde a instrução começa, sem precisar
  numerar as instruções. O tooltip traz o SQL completo e a linha; o duplo
  clique continua localizando a instrução no editor.

## 0.29.0 — 2026-12-06

### Adicionado

- **Prévia do SQL do resultado** na barra da grade: `#SQLn` + instrução
  executada, com quebras de linha trocadas por espaço, truncamento visual e
  tooltip com o SQL completo.
- O número da instrução é calculado pelo script do editor; mover o cursor
  depois da execução não altera a indicação.
- **Duplo clique** na prévia localiza e seleciona a instrução no editor, usando
  o intervalo guardado no momento da execução (só age se o texto ainda
  coincidir).

## 0.28.0 — 2026-12-06

### Adicionado

- Tema **oh-my-SQL (Default Theme)**: paleta escura própria com fundo
  `#282c34` no editor e na área de conteúdo. Passa a ser o tema padrão para
  instalações novas.

## 0.27.0 — 2026-12-06

### Adicionado

- Tema nativo escuro adicional, com paleta própria: fundo `#2d2a2e`, texto
  `#fcfcfa`, rosa `#ff6188`, laranja `#fc9867`, amarelo `#ffd866`, verde
  `#a9dc76`, ciano `#78dce8`, roxo `#ab9df2` e a escala de cinzas
  `#19181a–#fcfcfa`. Interface e sintaxe do editor usam a mesma família.

## 0.26.0 — 2026-12-06

### Adicionado

- A árvore de objetos recarrega automaticamente após `CREATE`, `DROP`,
  `ALTER` ou `RENAME` (funções, procedures, triggers, eventos, views e
  tabelas), abrindo o banco e o grupo do objeto afetado.
- O banco alvo é lido do próprio DDL quando o nome é qualificado
  (`cortex_teste.fn_teste`), mesmo que a aba esteja apontando para outro.
- O cache de autocomplete do banco é invalidado depois do DDL.

## 0.25.0 — 2026-12-06

### Adicionado

- Checkbox **Salvar a senha** no formulário de conexão. Desmarcado, a senha
  não é gravada no disco: fica apenas na memória do processo principal e é usada
  nas conexões daquela execução.
- Ao reabrir o app, perfis sem senha salva pedem a senha num diálogo, que
  também permite salvá-la. Erros de autenticação aparecem no próprio diálogo.
- Perfis sem senha salva aparecem na restauração de workspace com a conexão
  fechada e o botão **Reconectar** — que abre o diálogo de senha.

## 0.24.0 — 2026-12-06

### Adicionado

- **Autossalvamento a cada execução**: o conteúdo da aba é enviado para o
  workspace assim que uma instrução é executada, em segundo plano e sem
  bloquear a interface, independentemente de "Salvar workspace"/
  "Restaurar workspace".
- **Recuperação de queda**: um marcador `sessao-ativa` identifica encerramento
  abrupto (energia, travamento, kill). Na abertura seguinte, com a restauração
  desligada, o app reabre automaticamente a conexão e a última aba usada, com o
  script preservado, e avisa no rodapé.
- Gravação do workspace assíncrona, serializada e com rename atômico, para não
  competir com a interface nem corromper o JSON.

## 0.23.1 — 2026-12-06

### Adicionado

- Colunas que participam de **índices únicos** (inclusive compostos) nas linhas
  duplicadas ficam destacadas em âmbar, com tooltip explicando que o valor
  precisa ser alterado antes de salvar. Evita conflito de chave única ao
  duplicar registros para teste.
- A estrutura da tabela agora lê `information_schema.STATISTICS` (NON_UNIQUE = 0)
  e devolve `indicesUnicos`.

## 0.23.0 — 2026-12-06

### Alterado

- **Duplicar linha** agora insere a cópia na própria grade, logo abaixo da
  linha de origem, já com os valores preenchidos e `(Auto)` nas colunas
  auto-incremento. A cópia fica destacada e com foco na primeira coluna
  editável; o usuário ajusta o que precisar (inclusive chaves únicas) e só
  então salva com `F8`/botão.
- Cópias enfileiradas da mesma linha mantêm a ordem de criação; o botão
  inserir continua acrescentando ao fim.

## 0.22.0 — 2026-12-06

### Adicionado

- **Prévia antes de gravar lotes**: quando a edição inline altera mais de uma
  linha (updates, inserts e/ou deletes), o app abre um diálogo com o SQL gerado
  e o `EXPLAIN` de cada instrução, o total de linhas por tipo e as opções
  **Voltar**, **Descartar alterações** e **Aplicar alterações**.
- IPC `edicao:previa`, que monta o SQL com os valores já escapados e roda
  `EXPLAIN` sem tocar nos dados.
- Uma única exclusão continua usando a confirmação simples; um único update ou
  insert é aplicado direto, sem diálogo.

## 0.21.1 — 2026-12-06

### Alterado

- O seletor de edição agora lista **apenas as tabelas citadas na consulta**
  (`FROM`/`JOIN`), em vez de todas as tabelas do banco. Em `select * from
  a_receber`, por exemplo, a lista mostra só `a_receber`.
- A tabela de uma tabela só continua sendo pré-selecionada; joins abrem em
  **Read only** e o usuário escolhe qual das tabelas da consulta editar.
- Colunas usam os metadados de origem do MySQL (`orgTable`/`orgName`): num
  join, só as colunas da tabela escolhida são editáveis e o `UPDATE` usa o nome
  real da coluna, mesmo com alias. Chave primária ambígua continua bloqueando.

## 0.21.0 — 2026-12-06

### Adicionado

- **Edição inline na grade**: seletor de banco e tabela acima do resultado
  (auto-preenchido para `SELECT` de uma tabela só), edição por célula com duplo
  clique/`F2`, `Ctrl+0` para `NULL`, `Enter` confirma e `Esc` cancela.
- Botões **inserir linha**, **duplicar**, **excluir selecionadas**, **salvar**
  (`F8`) e **cancelar**. Alterações ficam pendentes, destacadas na grade, até o
  salvamento; exclusões pedem confirmação.
- Gravação em transação, localizando cada linha pela chave primária original.
  A edição só habilita quando a tabela tem PK e as colunas dela aparecem no
  resultado; joins, agregações e views ficam em somente leitura.

### Corrigido

- O valor editado passa a aparecer imediatamente na célula (antes só o marcador
  de alteração era exibido).

## 0.20.1 — 2026-12-06

### Alterado

- Barra superior: ordem **conexões → favoritos → executar → executar script**.
- O botão **Executar** deixou de ficar preenchido em repouso; o realce da marca
  aparece apenas ao passar o mouse (e continua desabilitado sem aba executável).

## 0.20.0 — 2026-12-06

### Adicionado

- **Exportação pela grade**: checkbox por linha (com `Ctrl`/`Shift` para
  seleção múltipla), selecionar todas e botões **CSV**, **XLSX**, **XML** e
  **TXT** no rodapé. Sem linhas marcadas, exporta o resultado inteiro.
- CSV com BOM e separador `;` (abre direto no Excel em pt-BR), TXT separado por
  tabulação, XML com uma `<linha>` por registro e XLSX via SheetJS.

### Alterado

- O antigo IPC `exportar:csv` foi substituído por `exportar:grade`, que atende
  os quatro formatos e reaproveita a seleção da grade.

## 0.19.3 — 2026-12-06

### Alterado

- Novo ícone do aplicativo (arte própria, 512×512, fundo transparente) aplicado
  na janela, barra de tarefas, atalhos e instaladores.

## 0.19.2 — 2026-12-06

### Alterado

- Ícone revertido para o tile azul anterior enquanto um novo ícone é preparado.

## 0.19.1 — 2026-12-06

### Alterado

- Ícone do aplicativo gerado a partir da arte do logo **sem o nome**, com fundo
  transparente e enquadramento quadrado para ficar legível em tamanhos pequenos
  (barra de tarefas, atalhos e barra superior).

## 0.19.0 — 2026-12-06

### Adicionado

- **Favoritos**: salvar o script da aba ativa com título e observações; tela de
  favoritos com filtro por título, observações ou SQL; carregar na aba atual ou
  abrir em nova aba; excluir. Guardados em `favoritos.json` na pasta de dados.
- **Renomear abas**: duplo clique no título da aba abre a edição em linha
  (`Enter` confirma, `Esc` cancela).

## 0.18.3 — 2026-12-06

### Alterado

- Licença trocada de MIT para **Apache License 2.0**, mantendo as mesmas
  permissões (uso comercial, modificação, distribuição, uso privado) e tornando
  obrigatória a preservação do crédito: avisos de copyright e o arquivo `NOTICE`.
  Adicionado `NOTICE` com a atribuição e crédito visível nas configurações.

## 0.18.2 — 2026-12-06

### Corrigido

- O tamanho da interface não fazia efeito: quase todo o texto usa classes rem
  (`text-xs`, `text-sm`), que não herdam do `font-size` do body. Agora o tamanho
  é aplicado como escala do webContents (13 = 100%), com o editor compensando a
  escala para manter exatamente o tamanho escolhido nele.

## 0.18.1 — 2026-12-06

### Alterado

- A aplicação abre sempre maximizada.

## 0.18.0 — 2026-12-06

### Adicionado

- Restauração progressiva: as abas do workspace aparecem imediatamente em
  estado "Conectando…" (com spinner em cada aba) e ficam disponíveis assim que a
  conexão responde, sem esperar as demais.
- Conexões restauradas em paralelo (até 4 por vez, começando pela aba ativa).

### Alterado

- A splash fecha assim que as abas são colocadas na tela; o carregamento das
  conexões continua em segundo plano, visível em cada aba.

## 0.17.1 — 2026-12-06

### Corrigido

- A janela principal aparecia por trás da splash durante a restauração: agora
  ela fica oculta e só é exibida quando a splash fecha.

## 0.17.0 — 2026-12-06

### Adicionado

- Conexões que não puderam ser restauradas aparecem como aba marcada: ícone de
  corrente quebrada em vermelho, texto em vermelho, aviso na barra lateral e no
  painel e botão **Reconectar**. As abas e scripts salvos são preservados.
- A splash agora espera a restauração do workspace terminar (mínimo de 1 s,
  limite de segurança de 25 s) e a barra de progresso ficou indeterminada.

### Corrigido

- Execução e carregamento de metadados ficam bloqueados enquanto a conexão da
  aba está fechada, sem perder o conteúdo do editor.

## 0.16.3 — 2026-12-06

### Alterado

- Caption da janela no formato `oh-my-SQL v0.16.3`.

## 0.16.2 — 2026-12-06

### Alterado

- Removidos o logo e o nome do aplicativo da barra superior; a identificação
  fica no caption da janela, agora com a versão na frente (`0.16.2 — oh-my-SQL`).

## 0.16.1 — 2026-12-06

### Alterado

- Splash com fundo transparente (sem o cartão branco), logo em 456 px e brilho
  suave que mantém o texto azul-escuro legível sobre qualquer fundo.
- Janela da splash dobrada para 720×480.

## 0.16.0 — 2026-12-06

### Adicionado

- Splash de abertura: janela sem moldura com o logo e barra de progresso,
  exibida por pelo menos 1 s enquanto a janela principal carrega.

## 0.15.0 — 2026-12-06

### Adicionado

- Identidade visual com os novos logos: wordmark na tela inicial, ícone na barra
  superior e novo ícone do aplicativo (janela, barra de tarefas e atalhos),
  gerado a partir da arte fornecida.
- Configurações → **Aparência**: seleção de fonte e tamanho para a interface e
  para o editor SQL, com prévia e limites de tamanho. As escolhas são gravadas
  no `config.json` e aplicadas por variáveis CSS.

## 0.14.0 — 2026-12-06

### Adicionado

- Colunas do grid redimensionáveis: arraste a borda direita do cabeçalho para
  ajustar; duplo clique volta à largura automática. As larguras são mantidas
  entre abas e consultas durante a sessão.

### Alterado

- Largura mínima de coluna reduzida para 60 px para permitir colunas estreitas.

## 0.13.1 — 2026-12-06

### Corrigido

- **Grid de resultados não rolava**: a seção do painel tinha `min-height: auto`
  e crescia com o conteúdo, então o container do grid ficava com a altura de
  todas as linhas e o app cortava o excedente. Com `min-h-0`, o grid passa a
  rolar dentro da janela (testado com 378 linhas em `backoffice181.a_receber`).
- Conexão que não responde agora falha com mensagem útil em vez do erro técnico:
  "Sem resposta de host:porta…" para timeout, além de mensagens específicas
  para conexão recusada e host não encontrado. Há um prazo de 15 s como rede de
  segurança.

## 0.13.0 — 2026-12-06

### Alterado

- Botões da barra superior agora são somente ícones, todos 32×32, com o rótulo
  no tooltip.
- Removido o seletor de banco do painel de consulta: o autocomplete segue o
  banco selecionado na árvore de objetos.
- Removida a barra de ferramentas do painel (executar, executar script, banco e
  CSV). O botão de cancelar passou para a barra superior e só aparece durante a
  execução.

### Removido

- Exportação para CSV pelo painel. A exportação será refeita a partir da grade
  de resultados, com seleção de registros e múltiplos formatos (CSV, Excel, XML
  e TXT).

## 0.12.1 — 2026-12-06

### Corrigido

- Preferências de workspace passaram do `localStorage` para o `config.json`,
  gravado de forma síncrona pelo processo principal — o valor não se perde mais
  ao fechar logo após a troca.
- O idioma do `config.json` agora é a fonte da verdade no arranque: antes, o
  efeito de gravação do `localStorage` sobrescrevia o config antes da leitura,
  e o app abria sempre no idioma anterior.

## 0.12.0 — 2026-12-06

### Adicionado

- Barra superior de 48 px com logo, **Connections**, **Run**, **Run script**,
  seletor de temas e botão de configurações. A barra lateral passou a mostrar
  apenas os objetos.
- Tela de configurações com idioma, salvar workspace ao fechar, restaurar
  workspace ao abrir e ação para descartar o workspace salvo.

### Corrigido

- O seletor de idioma abria para fora da janela: ele ficava na borda esquerda da
  barra lateral com ancoragem à direita. A escolha de idioma passou para a tela
  de configurações.

## 0.11.0 — 2026-12-06

### Adicionado

- Sessões salvas: ao fechar, o app grava conexões abertas, banco selecionado e
  todas as abas com seus scripts; ao abrir, reconecta e recria as abas.
- Falha de reconexão em uma conexão não impede as demais; um aviso lista as que
  falharam.
- Gravação em `workspace.json` na pasta de dados do usuário, com debounce e
  também no fechamento da janela.

## 0.10.2 — 2026-12-06

### Corrigido

- `OR` recuado com 4 espaços na formatação, alinhando o fim da palavra com
  `WHERE` e `AND` (mesmo alinhamento à direita do padrão Oracle).

## 0.10.1 — 2026-12-06

### Alterado

- Layout do `F12` passou para o padrão Oracle: campos alinhados sob o primeiro,
  `FROM`/`WHERE` recuados, `JOIN` alinhado sob a primeira tabela e `AND`/`OR`
  sob o `WHERE`. Espaço antes do parêntese de listas (`INSERT INTO t (a, b)`,
  `VALUES (1, 2)`), mantendo funções coladas (`COUNT(*)`).

## 0.10.0 — 2026-12-06

### Adicionado

- Formatação de SQL com `F12`, no mesmo alvo do `F9` (seleção ou instrução sob o
  cursor). Regras: uma cláusula por linha, campos um por linha, parâmetros de
  função intactos (sem quebra dentro de parênteses), `AND`/`OR` no início da
  linha e palavras-chave em maiúsculas.
- Formatador em `src/shared/formatador-sql.ts`, com tokenizador próprio que
  preserva strings, identificadores entre crases e comentários, e não quebra o
  `AND` de `BETWEEN … AND …`.

## 0.9.1 — 2026-12-06

### Alterado

- `F9` passou a valer com o foco em qualquer lugar do app: fora do editor,
  reaproveita o último contexto do editor ativo — seleção (mesmo com várias
  instruções, executa todas) ou a instrução onde o cursor estava.

## 0.9.0 — 2026-12-06

### Adicionado

- Execução da **instrução sob o cursor**: com o cursor em qualquer linha, `F9`
  executa apenas aquela instrução, mesmo que ela ocupe várias linhas. A seleção
  continua tendo prioridade.
- Botão **Run script** (e `Ctrl+Shift+F9`/`Shift+F9`) para executar o documento
  inteiro.
- Divisor de instruções em `src/shared/sql.ts`, ciente de strings,
  identificadores entre crases, comentários e blocos `BEGIN ... END`, para não
  cortar procedures, funções, triggers e eventos no meio.
- O botão principal muda de rótulo: Run selection, Run statement ou Run.

## 0.8.2 — 2026-12-06

### Corrigido

- Seleção invisível ao marcar a própria linha do cursor. O CodeMirror desenha a
  seleção numa camada abaixo das linhas e o tema base pinta `.cm-activeLine` com
  `#99eeff33`, o que lavava o azul da seleção. A linha ativa deixou de ter
  preenchimento (o destaque fica na numeração) e a regra de seleção passou a
  vencer a do tema base por especificidade.

## 0.8.1 — 2026-12-06

### Corrigido

- O botão **Run** executava sempre o documento inteiro, ignorando a seleção; só
  `F9`/`Ctrl+Enter` respeitavam o trecho. Agora o botão também executa exatamente
  o texto selecionado (inclusive quando a seleção é SQL inválido, que é o
  comportamento esperado).
- O destaque da seleção no editor era quase invisível: o tema base escuro do
  CodeMirror tem uma regra mais específica para `.cm-selectionBackground` e
  vencia a do tema da aplicação. A regra passou a usar o mesmo seletor, e as
  cores de seleção dos temas nativos ficaram mais evidentes.

## 0.8.0 — 2026-12-06

### Adicionado

- Execução de seleção explícita: com texto selecionado no editor, o botão passa
  a **Run selection** e executa apenas o trecho.
- Atalho `F9` para executar, junto com `Ctrl+Enter`. Dentro do editor respeita a
  seleção; com o foco fora dele, executa a consulta inteira.
- Seção de atalhos no README.

## 0.7.0 — 2026-12-06

### Adicionado

- Item **Edit** no menu de contexto de views, procedimentos, funções, triggers e
  eventos: abre uma aba com o código atual do objeto, pronto para ajustar e
  executar. Para rotinas usa `DROP ... IF EXISTS` + `CREATE`; para views usa
  `CREATE OR REPLACE`.
- Endpoint `schema:definicao` no processo principal, lendo o DDL via `SHOW CREATE`
  e extraindo a coluna correta (ignora `sql_mode` e demais metadados).

### Corrigido

- Mensagens geradas no processo principal (limite de linhas, múltiplas
  instruções, erros de definição e diálogo de CSV) agora seguem o idioma da
  interface.

## 0.6.0 — 2026-12-06

### Adicionado

- Menu de contexto na árvore de objetos (botão direito):
  - na base: selecionar banco, nova consulta, atualizar e criar tabela, view,
    procedimento, função, trigger ou evento;
  - no grupo: criar o objeto do grupo e atualizar;
  - em tabela/view: ver dados, ver definição, copiar nome;
  - em rotina/trigger/evento: ver definição, copiar nome.
- Os itens de criação abrem uma aba com o DDL de partida preenchido para a base.
- Internacionalização: interface em inglês (padrão) e português, com seletor na
  barra lateral, preferência persistida e menu da aplicação traduzido.

### Alterado

- Textos da interface migrados para chaves de tradução centralizadas.

## 0.5.0 — 2026-12-06

### Adicionado

- Seleção de banco na árvore: clicar numa base a marca como contexto de
  execução da conexão (borda e fundo de destaque, nome em negrito).
- Execução passa a enviar o banco selecionado e o processo principal aplica
  `USE` antes de cada instrução, então consultas sem nome de banco rodam na
  base marcada. Verificado com `SELECT DATABASE()`.
- A base selecionada aparece no seletor do editor e na barra de status.
- Abrir dados de tabela ou definição de rotina também seleciona a base do objeto.
- A seta de expandir/recolher ficou separada do clique que seleciona.

## 0.4.0 — 2026-12-06

### Adicionado

- Explorador de objetos com grupos expansíveis por categoria: Tabelas, Views,
  Procedimentos, Funções, Triggers e Eventos, cada um com contagem e estado de
  expansão próprio. Grupos vazios ficam desabilitados.
- Duplo clique em rotina, trigger ou evento abre uma aba com a definição
  (`SHOW CREATE`), do mesmo jeito que tabelas e views abrem os dados.
- O filtro de objetos abre automaticamente os grupos que têm correspondência e
  esconde os demais.

## 0.3.0 — 2026-12-06

### Alterado

- Navegação refeita: as conexões saíram da barra lateral e viraram **abas de
  primeiro nível**. Cada conexão aberta guarda suas próprias sub-abas de
  consulta, com sessão e bancos independentes.
- A barra lateral agora é só de objetos e ocupa a altura inteira.
- A tela inicial ganhou o botão **Nova conexão**, que abre a lista de conexões
  salvas, com filtro por nome, servidor, usuário ou banco, navegação por setas e
  abertura por `Enter` ou duplo clique (`Ctrl+K` abre de qualquer lugar).
- `Ctrl+T` cria uma consulta na conexão ativa e `Ctrl+W` fecha a sub-aba ativa.
- Voltar a editar uma conexão aberta reconecta mantendo as abas.

## 0.2.1 — 2026-12-06

### Corrigido

- A janela podia nunca aparecer em máquinas virtuais sem aceleração 3D
  (Wayland com `vmwgfx`, por exemplo): o evento `ready-to-show` não disparava e
  a janela ficava criada mas invisível. Agora há um prazo de 2,5 s que exibe a
  janela de qualquer forma, além de log em `did-fail-load`.
- Flag `--sem-gpu` (ou `OH_MY_SQL_SEM_GPU=1`) para forçar renderização por
  software quando o ambiente gráfico não compõe a janela.

## 0.2.0 — 2026-12-06

### Adicionado

- Temas de interface e de sintaxe inspirados em editores open source: One
  Monokai (padrão), Dracula, Monokai, Darcula e One Light. A paleta da interface
  e as cores do editor vêm da mesma fonte (`src/shared/temas.ts`), e o CodeMirror
  recebe uma extensão de tema derivada dela.
- Importação de temas no formato do VS Code:
  - detecção automática das extensões de tema instaladas no VSCodium/VS Code
    (`contributes.themes`), com rótulos traduzidos via `package.nls*.json`;
  - importação de arquivos `.json` e `.vsix`, com JSONC, `include` entre temas,
    alfa (`#rrggbbaa`) achatado sobre o fundo e conversão de `colors` +
    `tokenColors`;
  - temas importados persistidos em `temas.json` na pasta de dados do usuário.
- Seletor de temas com seções (nativos, importados, encontrados no VSCodium),
  amostra de cores por tema e remoção de temas importados.

### Alterado

- Produto renomeado para **oh-my-SQL** (nome, pacote, instalador, ícone e ponte
  `window.ohMySql`).
- Ícone refeito com a paleta One Monokai.
- Botões preenchidos usam `--texto-marca`, garantindo contraste em temas claros
  e escuros.

### Corrigido

- Erro de inicialização (`Cannot access 'fundo' before initialization`) na
  conversão de temas com cor de fundo transparente.

## 0.1.0 — 2026-12-06

Primeira versão utilizável do cliente SQL.

### Adicionado

- Aplicação Electron + React + TypeScript + Tailwind 4, com build para Windows
  (NSIS) e Linux (AppImage, .deb).
- Cadastro, edição, teste e remoção de conexões MySQL/MariaDB.
- Senhas cifradas com o cofre do sistema (`safeStorage`), com fallback ofuscado
  quando o cofre não está disponível.
- Navegador de objetos por base: tabelas, views, procedimentos, funções,
  triggers e eventos, com filtro e contagem aproximada de linhas.
- Abas de consulta com CodeMirror 6 (dialeto MySQL), execução por `Ctrl+Enter`,
  execução da seleção e suporte a múltiplas instruções.
- Autocomplete de tabelas e colunas a partir do `information_schema`, com seletor
  de base por aba e atualização do esquema sem recriar o documento.
- Grade de resultados virtualizada, com tipos de coluna, `NULL` distinto de
  string vazia, cabeçalho fixo e redimensionamento vertical entre editor e grid.
- Cancelamento de consulta em andamento via `KILL QUERY` em conexão auxiliar.
- Exportação de resultados para CSV (UTF-8 com BOM, separador `;`).
- Workflow de CI que compila os dois alvos e publica os instaladores.

### Corrigido durante o desenvolvimento

- Distinção entre resultado de uma e de várias instruções: o mysql2 devolve
  formatos diferentes para `SELECT` único, múltiplos `SELECT` e instruções sem
  retorno; a normalização agora usa o formato de `fields` como sinal.
- Largura das colunas da grade passou a considerar o nome e a etiqueta de tipo.

### Conhecido

- Resultados limitados a 5.000 linhas por consulta.
- Sem edição inline na grade, importação de CSV/SQL e designer de tabelas.
- Geração do `.deb` exige `libxcrypt-compat` em distribuições com glibc nova
  (o CI usa Ubuntu, onde funciona).
