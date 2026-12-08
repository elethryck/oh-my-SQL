# oh-my-SQL

Cliente SQL desktop para MySQL e MariaDB, com versões para **Windows** e **Linux**.

Interface em inglês (padrão) ou português, tema padrão baseado no **One Monokai**
e suporte a temas do VS Code/VSCodium.

## Estado atual

**Versão 0.67.0** — atualizado em 07/12/2026 e validado contra um MariaDB
11.8.8 real:

- Cadastro de conexões com teste de conexão e senha protegida pelo cofre do
  sistema (`safeStorage`: DPAPI no Windows, libsecret no Linux).
- Navegação por conexões em abas, cada uma com suas sub-abas de consulta
  (veja [Navegação](#navegação)).
- Explorador de objetos com grupos expansíveis por categoria (Tabelas, Views,
  Procedimentos, Funções, Triggers e Eventos), contagem por grupo, filtro por
  escopo e destaque do objeto selecionado. Duplo clique em tabela/view abre os
  dados; em rotina, trigger ou evento abre a definição (`SHOW CREATE`).
- Ao expandir uma tabela: **Columns**, **Indexes** e **Triggers** em seções
  recolhíveis (fechadas por padrão), com menu de contexto dos índices e scaffold
  de trigger vinculado à tabela.
- **Designer de tabelas** para criar/alterar colunas, índices, chaves
  estrangeiras, engine/charset/collation e comentário, com prévia do SQL.
- **Backup, cópia e importação**: dump SQL por objeto, cópia entre conexões ou
  bancos e importação de scripts `.sql` em streaming, com progresso e
  cancelamento.
- **Metadados em segundo plano** em servidores carregados: pool separado para
  `information_schema`, uma consulta única para objetos, cache de 60 s e
  prefetch das bases em uso. Triggers são lidos por `SHOW TRIGGERS`, mais rápido
  que `information_schema.TRIGGERS` em bases com centenas de triggers.
- Abas de consulta com editor SQL (CodeMirror 6, dialeto MySQL), destaque de
  sintaxe e execução por `Ctrl+Enter` (executa a seleção, se houver).
- **Cópia rápida de célula**: clique na célula e use `Ctrl+C` para copiar o
  valor sem precisar selecionar o texto.
- **Editor em tela cheia**: o botão de expandir na barra de sub-abas ocupa a
  janela inteira; o mesmo botão restaura a divisão editor/grade.
- **Árvore navegável por teclado**: `↑`/`↓` movem a seleção; `→` expande ou
  entra no primeiro filho; `←` recolhe ou sobe para o pai.
- **Senha antiga (pré-4.1)**: opção no formulário de conexão para usuários
  `mysql_old_password`, com o plugin de autenticação antigo implementado no
  processo principal.
- Autocomplete de schema: tabelas e colunas da base **selecionada na árvore**.
  O esquema é lido do `information_schema` ao selecionar o banco.
- Execução de várias instruções de uma vez, com exibição do último conjunto de
  linhas.
- Grade de resultados virtualizada, cabeçalho fixo, tipo de cada coluna,
  distinção entre `NULL` e string vazia, redimensionamento vertical entre
  editor e grid e **colunas redimensionáveis** (arraste a borda do cabeçalho;
  duplo clique volta à largura automática).
- Cancelamento de consulta em andamento via `KILL QUERY`.
- Exportação do resultado por linha de seleção (checkbox na grade) em **CSV**,
  **Excel (xlsx)**, **XML** e **TXT**, ou do conjunto inteiro quando nada está
  marcado. `Ctrl`/`Shift` no clique também selecionam linhas.
- **Edição inline** no resultado: o seletor de banco/tabela acima da grade
  lista apenas as tabelas citadas no `FROM`/`JOIN` da consulta. A edição é
  habilitada quando a tabela escolhida tem chave primária no resultado; colunas
  de outras tabelas do join ficam em somente leitura. O `F9` abre sempre em
  **Read only**; o `F8` executa igual e seleciona a primeira tabela da consulta
  para edição. Abrir uma tabela pela árvore também já entra em modo de edição.
  Duplo clique (ou `F2`) edita a célula, `Ctrl+0` grava `NULL`, `Enter`
  confirma, `Esc` cancela; o botão **Salvar** aplica as alterações em
  transação. Inserir, duplicar e excluir linhas também ficam pendentes até
  salvar. Cancelar alterações e trocar de tabela não pedem confirmação. Quando
  o lote altera **mais de uma linha**, o app mostra a prévia com o SQL gerado e
  o `EXPLAIN` de cada instrução antes de aplicar (uma linha é aplicada direto);
  ali é possível voltar ou descartar.

## Próximas implementações previstas

Prioridades para o próximo ciclo:

1. **Importação de CSV** — escolher arquivo, delimitador e mapeamento de
   colunas, inserindo em lote e reaproveitando o progresso/cancelamento da
   importação SQL.
2. **Teste de carga da árvore** — validar o comportamento com tabelas de 500+
   colunas; se necessário, adicionar busca/filtro dentro de
   Columns/Indexes/Triggers.
3. **Fechamento da release** — rodar `typecheck`/`build`, validar no MariaDB
   local e no perfil Windows, gerar AppImage/NSIS e atualizar o CHANGELOG.

Backlog próximo: túnel SSH e TLS configurável (CA/cliente), editor de índices
com prefixo/expressão e suporte à sintaxe de temas `.tmTheme`.

## Navegação

- A tela inicial traz o botão **Nova conexão**, que abre a lista de conexões
  salvas. Em qualquer momento, `Ctrl+K` abre a mesma lista.
- Na lista, o filtro busca por nome, servidor, usuário ou banco; as setas
  navegam, `Enter` ou duplo clique abrem a conexão.
- Cada conexão aberta vira uma **aba no topo**. Dentro dela, cada consulta roda
  em uma **sub-aba** — `Ctrl+T` cria, `Ctrl+W` fecha.
- Abrir uma conexão salva sempre cria uma **nova aba**, mesmo que o mesmo perfil
  já esteja aberto; as abas recebem sufixos `(1)`, `(2)` para diferenciar.
- No formulário de conexão, o botão principal é **Connect/Conectar**. Se a
  conexão ainda não foi salva ou tem alterações, o app pergunta se deseja
  salvar antes; é possível **salvar e conectar**, **conectar sem salvar** ou
  cancelar. Sem alterações, conecta direto. Na confirmação, os três botões
  ficam em uma única linha, com a mesma largura e altura.
- Durante uma execução, o painel de resultados mostra **Running…** com um botão
  **Cancel** (também há um botão de parar na barra superior). O cancelamento usa
  `KILL QUERY` e mantém a conexão aberta. Se a rede caiu e o KILL não puder ser
  enviado, o app encerra a sessão local em poucos segundos e mostra
  **Reconnect**, em vez de ficar carregando indefinidamente.
- Na grade de resultados, as setas navegam pelas células; `Home`/`End` vão ao
  início/fim da linha, `Ctrl+Home`/`Ctrl+End` ao início/fim do resultado,
  `PageUp`/`PageDown` rolam uma tela, `Tab`/`Shift+Tab` percorrem as células e
  `Ctrl+C` copia a célula ativa. `Enter`/`F2` (ou digitar) inicia a edição.
- A barra lateral mostra apenas os **objetos** da conexão ativa, ocupando a
  altura inteira. Ao expandir uma base aparecem as categorias — Tabelas, Views,
  Procedimentos, Funções, Triggers e Eventos — com a contagem de cada uma.
- Duplo clique em tabela/view abre uma sub-aba com os dados; em rotina, trigger
  ou evento, abre a definição via `SHOW CREATE`.
- **Clicar numa base a seleciona** como contexto de execução da conexão. O app
  envia `USE` antes de cada instrução, então consultas sem nome de banco rodam
  na base selecionada. A seleção aparece na árvore, no seletor do editor e na
  barra de status.

## Idioma

A interface abre em **inglês** e pode ser trocada para **português** pelo seletor
ao lado do tema, na barra lateral. A escolha é persistida e vale também para o
menu da aplicação (`File`/`Arquivo`, `Edit`/`Editar`, `View`/`Exibir`).

## Abertura

Ao iniciar, uma splash breve (janela sem moldura, 720×480, fundo transparente)
mostra o logo com uma barra de progresso enquanto a janela principal carrega.
Ela fica pelo menos 1 s e fecha assim que as abas do workspace são colocadas na
tela — as conexões seguem em segundo plano. A janela principal fica **oculta**
até a splash sair, então o app não aparece por trás dela. Há um limite de
segurança de 25 s.

## Layout

Uma barra superior de 48 px atravessa a janela com as ações globais, todas em
botões de ícone 32×32 (o rótulo aparece no tooltip):

- conexões;
- executar — conforme o contexto (seleção ou instrução do cursor);
- executar script — o documento inteiro;
- cancelar — aparece apenas com consulta em andamento;
- à direita, seletor de temas e configurações.

A janela abre sempre maximizada. O caption mostra o nome e a versão
(`oh-my-SQL v0.67.0`). Abaixo
da barra ficam a barra lateral (só objetos) e, à direita, as abas de conexão com
as sub-abas de consulta. Arraste a borda direita da barra lateral para
redimensioná-la (200–560 px); a largura fica salva entre sessões.

## Configurações

O botão de engrenagem abre a tela de configurações:

- **Idioma** — inglês (padrão) ou português;
- **Aparência** — fonte e tamanho da interface (escala real do app, 13 = 100%)
  e do editor SQL, com prévia;
- **Salvar workspace ao fechar** — grava conexões, banco selecionado e abas;
- **Restaurar workspace ao abrir** — reconecta e recria as abas da última sessão;
- **Workspace salvo** — descarta o arquivo salvo (a sessão atual continua igual).

As preferências ficam em `config.json`, junto do idioma e do tema, na pasta de
dados do usuário; o workspace em si fica em `workspace.json` no mesmo lugar.

## Sessões salvas

Ao fechar o app, o workspace é gravado em `workspace.json` na pasta de dados do
usuário (`~/.config/oh-my-SQL` no Linux): conexões abertas, banco selecionado,
abas de consulta, títulos e o SQL de cada uma.

Na próxima abertura, as abas são recriadas **na hora**, cada conexão em estado
"Conectando…" com animação própria. Até 4 conexões são abertas em paralelo,
começando pela aba ativa, e cada uma fica disponível assim que responde — quem
só usa uma ou duas não espera as demais. Se alguma não responder, a aba é
mantida com os scripts e marcada como fechada: ícone de corrente quebrada em
vermelho, aviso "Conexão fechada" na barra lateral e no painel, com botão
**Reconectar**. Os **resultados** não são gravados — apenas os scripts, que
podem ser executados de novo com `F9`.

A gravação é feita com atraso de 700 ms após cada mudança (e novamente ao fechar
a janela), então não atrapalha a digitação.

## Atalhos

| Atalho | Ação |
|---|---|
| `Ctrl+K` | Abre a lista de conexões |
| `Ctrl+T` | Nova consulta na conexão ativa |
| `Ctrl+W` | Fecha a sub-aba ativa |
| `Ctrl+Enter` / `F9` | Executa a seleção; sem seleção, a instrução onde está o cursor |
| `Ctrl+Shift+F9` / `Shift+F9` | Executa o script inteiro |
| `F8` | Executa como o `F9` e entra em modo de edição (primeira tabela da consulta) |
| `Shift+F8` | Executa o script inteiro e entra em modo de edição |
| `F12` | Formata a seleção ou a instrução do cursor |
| `Ctrl+C` na grade | Copia o valor da célula ativa |
| `Tab` no editor | Recua o bloco selecionado em 4 espaços |
| `Shift+Tab` no editor | Desfaz o recuo do bloco selecionado |
| `↑` / `↓` na árvore | Move a seleção entre os nós visíveis |
| `→` na árvore | Expande o nó ou entra no primeiro filho |
| `←` na árvore | Recolhe o nó ou sobe para o pai |

O botão principal muda de rótulo conforme o contexto: **Run selection** com texto
selecionado, **Run statement** com o cursor em uma instrução. O botão **Run
script** ao lado executa o documento inteiro.

O `F8` é o atalho de execução já em modo de edição: seleciona a primeira
tabela da consulta em vez de deixar a grade em **Read only**. O `F9` sempre
abre em **Read only**.

O `F9` vale com o foco em qualquer lugar do app: fora do editor ele usa o último
contexto do editor (a seleção, se houver, senão a instrução onde o cursor estava).
Uma seleção com várias instruções é executada por inteiro.

A instrução é delimitada pelo ponto e vírgula, mas o corte respeita strings,
identificadores entre crases, comentários e blocos `BEGIN ... END` (usados em
procedures, funções, triggers e eventos) — então uma rotina de várias linhas é
executada por inteiro quando o cursor está dentro dela.

## Editor em tela cheia

Na barra de sub-abas, o botão de expandir (ícone de cantos) coloca o editor
sobre toda a janela, escondendo temporariamente a barra superior, a barra
lateral e a grade de resultados. O editor continua o mesmo: texto, cursor,
seleção e histórico de undo são preservados. Use o botão de restaurar (o mesmo
ícone, agora de minimizar) para voltar à divisão editor/grade.

## Formatação (F12)

O `F12` formata a seleção ou, sem seleção, a instrução onde está o cursor — o
mesmo alvo do `F9`. O layout segue o padrão Oracle: cláusulas recuadas à
esquerda, campos alinhados sob o primeiro e condições alinhadas sob o `WHERE`.

Rotinas (`PROCEDURE`, `FUNCTION`, `TRIGGER` e `EVENT`) usam 4 espaços por nível
de bloco, com `BEGIN`, `IF`/`ELSEIF`/`ELSE`, `LOOP`, `WHILE`, `REPEAT` e
`END IF`/`END LOOP` indentados. Vários scripts formatados juntos ficam
separados por uma linha em branco.

No editor, `Tab` recua o bloco selecionado em 4 espaços e `Shift+Tab` remove o
recuo.

```sql
SELECT p.nome,
       COUNT(*) AS total,
       IF(p.ativo = 1, 'sim', 'nao') AS status
  FROM produtos p
       INNER JOIN categorias c ON c.id = p.categoria_id
 WHERE p.preco > 10.5
   AND p.ativo = 1
    OR p.destaque = 1
 GROUP BY p.nome
 ORDER BY total DESC
 LIMIT 100;
```

- `FROM` e `WHERE` recuados para terminar na mesma coluna do `SELECT`;
- `JOIN` alinhado sob a primeira tabela do `FROM`;
- `AND` e `OR` no início da linha, sob o `WHERE`; o `AND` de
  `BETWEEN x AND y` não quebra;
- **nada de quebra dentro de parênteses**, então parâmetros de função e listas
  `IN (...)` ficam intactos;
- palavras-chave e funções conhecidas em maiúsculas; strings, crases e
  comentários preservados.

## Backup e exportação

**Banco de dados** → menu de contexto → **Backup/Export → Backup Database As SQL
Dump…**. O diálogo permite:

- modo **somente estrutura**, **somente dados** ou **estrutura + dados**;
- seleção **por objeto** (tabelas, views, procedures, funções, triggers e
  eventos), com **filtro**, marcar/desmarcar todos os visíveis e checkbox por
  grupo;
- `CREATE DATABASE`, `USE`, `DROP ... IF EXISTS`, `FOREIGN_KEY_CHECKS=0`,
  ignorar `DEFINER`, BLOB em HEX e versão do servidor no cabeçalho;
- INSERT **linha a linha** ou **em lote** (500 linhas / ~1 MB);
- `SET GLOBAL max_allowed_packet` no início do dump (valor em MB, com restauração
  do valor antigo no fim) para reduzir falhas na reimportação;
- progresso por objeto/linhas e **cancelamento**.

O dump usa streaming das tabelas, grava em arquivo temporário e renomeia só no
fim. Rotinas, triggers e eventos usam `DELIMITER`; triggers entram depois dos
dados para não dispararem no restore. O banco de destino é escolhido no diálogo
nativo.

A **exportação do resultado** (menu **Exportar** no rodapé da grade) tem CSV,
Excel (XLSX), XML, TXT e **SQL (INSERTs)**. No SQL, escolhe-se a tabela alvo
(selecionada na grade ou a única da consulta), se inclui `CREATE TABLE`/`DROP`,
e INSERT linha a linha ou em lote; usa as linhas marcadas ou todas.

## Designer de tabelas

No menu do banco, **New table (designer)…**; no menu de uma tabela,
**Design table…**. Abas:

- **Colunas** — nome, tipo, NULL, default, AUTO_INCREMENT, PK e comentário;
- **Índices** — nome, colunas e UNIQUE;
- **Chaves estrangeiras** — colunas, tabela/colunas referenciadas e ações;
- **Opções** — engine, charset, collation e comentário;
- **SQL** — o DDL gerado, com cópia.

Novas tabelas geram `CREATE TABLE`; existentes geram `ALTER TABLE` comparando
com a estrutura atual. A validação bloqueia nomes duplicados, PK inexistente,
AUTO_INCREMENT sem chave, índices/FKs inválidos etc. O apply executa o script e
atualiza a árvore.

## Importar script SQL

O botão **Importar** na barra superior (ou o menu de contexto do banco) abre um
diálogo para escolher um arquivo `.sql` e a conexão de destino. O banco inicial é
opcional — use quando o script não tiver `USE`/`CREATE DATABASE`.

- Leitura em streaming, comando por comando, com **progresso** e **cancelar**.
- Suporta `DELIMITER` (procedures, funções, triggers, eventos), strings,
  comentários e `/*! ... */`.
- Opção **parar no primeiro erro**; desmarcada, continua e lista os erros.
- Ao concluir, a árvore da base de destino é atualizada.

A barra superior ganhou também **criar banco**, **backup** e **copiar banco**
para a conexão/banco ativo.

## Copiar banco entre conexões

**Menu do banco → Copy Database…** copia objetos entre **quaisquer conexões
abertas**. A origem é o banco do menu; o destino escolhe:

- a **conexão** (somente conexões abertas);
- o **banco de destino**, num dropdown com os bancos existentes do servidor,
  ou **New database…** para digitar um nome novo — se não existir, é criado com
  o charset/collation da origem.

A árvore de objetos tem o mesmo filtro, **limpar filtro**, marcar/desmarcar
todos e seleção por grupo/objeto. Opções:

- estrutura + dados, somente estrutura ou somente dados;
- `DROP` dos objetos no destino;
- INSERT em lote ou linha a linha;
- ignorar `DEFINER`;
- copiar triggers associados às tabelas selecionadas.

Os dados vão em streaming com progresso e cancelamento. Tabelas são criadas
antes dos dados, views/rotinas/triggers/eventos depois, e os triggers por último
para não dispararem durante a cópia. O `USE` e o `FOREIGN_KEY_CHECKS` da conexão
de destino são restaurados ao final.

## SQL que gerou o resultado

A barra da grade mostra **`L<n>`** — a linha do editor onde o SQL começa — e
uma prévia da instrução que originou aquele resultado, com quebras de linha
trocadas por espaço. O texto é cortado quando não cabe, mas o tooltip traz o
SQL completo e a linha. **Duplo clique** na prévia seleciona a instrução
correspondente no editor (quando ela ainda está no mesmo lugar; o intervalo é
guardado no momento da execução). Mover o cursor depois de executar não muda a
indicação.

## Árvore de objetos

O objeto clicado fica destacado e define o **escopo do filtro**:

- tabela selecionada → o campo passa a filtrar as tabelas do banco dela
  (o hint mostra “Filter tables in *banco*”);
- banco selecionado ou nenhum objeto → o campo filtra os nomes dos bancos.

O perfil pode definir vários bancos no campo **Banco(s)**, separados por `;`
(ex.: `cortex;cortex_teste`). A conexão mostra somente esses bancos na árvore;
o primeiro é o contexto inicial. Em branco, aparecem todos os bancos acessíveis.
A lupa ao lado do campo lista os bancos do servidor usando as credenciais do
formulário; duplo clique acrescenta o banco à lista.

Selecionar outra tabela, um **índice** ou um **trigger** da tabela também
**não limpa o filtro** nem redesenha a lista; a seleção e o foco permanecem. O
filtro é limpo pelo **X** dentro do campo, por `Esc`, ou ao selecionar outro
banco de dados.

Ao expandir uma tabela, a árvore mostra **Columns**, **Indexes** e **Triggers**.
As três seções vêm **recolhidas por padrão** e só renderizam o conteúdo quando
abertas — útil em tabelas com centenas de colunas. Clique no cabeçalho para
expandir/recolher.

No grupo **Triggers** (sempre presente, mesmo sem triggers):

- o botão **+** ou o menu de contexto abre um scaffold
  `CREATE ... TRIGGER ...`; o mesmo modelo é usado pelo **Create trigger** do
  grupo global de Triggers. Sem aspas ou crases, o banco é preenchido e o nome
  segue `<tabela>_EVENT_ACTION` (`cortex.loja_EVENT_ACTION` na tabela,
  `cortex.<TABLE_NAME>_EVENT_ACTION` no grupo geral). No grupo geral a tabela
  fica `<TABLE_NAME>`; na tabela, o `ON` usa o nome real
  (`cortex.loja`). `BEFORE/AFTER INSERT/UPDATE/DELETE` permanece como
  placeholder, com comentário de `DEFINER` e sem `DELIMITER`;
- cada trigger listado tem duplo clique para ver a definição e o mesmo menu dos
  triggers globais: ver definição, editar e copiar nome.

Nos **Indexes**, o menu de contexto de um índice oferece **Create index**,
**Edit index**, **Drop index…** e **Manage indexes**. Criar/editar/gerenciar
abrem o designer na aba Índices; excluir executa o `DROP INDEX` após
confirmação. No `PRIMARY`, a edição abre a aba Colunas (PK) e a exclusão usa
`DROP PRIMARY KEY`.

Tabelas, rotinas e eventos vêm de `information_schema`; os triggers usam
`SHOW TRIGGERS`, que é bem mais rápido em bases com muitas triggers. O resultado
fica em cache até a próxima revisão da árvore. Para não travar a árvore em servidores carregados, essas consultas usam
um **pool separado** da conexão de trabalho, a lista de objetos é buscada numa
**única consulta** e o resultado fica em cache por 60 s. As bases da conexão
ativa e das abas abertas são pré-carregadas em segundo plano; um DDL força a
recarga.

Depois de executar um `CREATE`, `DROP`, `ALTER` ou `RENAME`, a árvore recarrega
sozinha o banco afetado (mesmo que o nome seja qualificado e o contexto seja
outro), abre o grupo do tipo criado (funções, procedures, triggers…) e atualiza
o cache de autocomplete. Rotinas criadas/editadas pelo menu de contexto usam
esse mesmo caminho quando o script é executado com `F9`.

## Senha da conexão

O formulário de conexão tem a opção **Salvar a senha**. Desmarcada, a senha é
usada apenas na memória do processo principal e não vai para o `perfis.json`;
ao reabrir o app, a conexão pede a senha num diálogo, que também oferece
salvá-la dali em diante. Isso é útil em manutenções feitas na máquina do
cliente, quando a senha do banco não deve ficar armazenada.

Para servidores legados, a opção **Senha antiga (pré-4.1)** habilita o plugin
`mysql_old_password` (hash de 16 bytes). O servidor precisa aceitar esse método
(`secure_auth=0` no MariaDB/MySQL antigo). É um protocolo inseguro e deve ser
usado apenas para compatibilidade temporária.

Hosts e nomes colados de túneis/terminais são normalizados: bytes nulos e
espaços nas pontas são removidos. Para um túnel SSH, use um encaminhamento
local (`127.0.0.1` + porta local); o app não abre túneis por conta própria.

Perfis antigos (sem a opção) continuam com a senha salva normalmente.

## Proteção contra fechamento abrupto

Cada vez que uma instrução é executada, o conteúdo da aba ativa é gravado em
`workspace.json` **na hora e em segundo plano**, mesmo com "Salvar workspace"
ou "Restaurar workspace" desligados. A gravação é assíncrona e não bloqueia a
interface.

O app mantém um marcador de sessão aberta. Se ele encontrar esse marcador na
abertura, sabe que a execução anterior caiu (energia, travamento, kill) e, com
a restauração desligada, reabre automaticamente a conexão e a aba que estava em
uso, com o script como estava. Aviso no rodapé confirma a recuperação.

## Favoritos

O botão de **estrela** no fim da faixa de abas salva o script da aba ativa, com
um título e observações opcionais. A estrela da barra superior abre a lista de
favoritos, com filtro por título, observações ou SQL.

Na lista, é possível carregar o script na **aba atual** (duplo clique ou
**Load**) ou abrir em uma **nova aba**, além de excluir. Os favoritos ficam em
`favoritos.json` na pasta de dados do usuário.

Abas também podem ser renomeadas com **duplo clique no título**.

## Menus de contexto

Clique com o botão direito em qualquer nó da árvore:

| Onde | Opções |
|---|---|
| Base de dados | Selecionar banco, nova consulta, atualizar, **criar** tabela, view, procedimento, função, trigger ou evento e **Nova tabela (designer)** |
| Grupo (Tabelas, Views, Procedimentos…) | **Criar** o objeto daquele grupo e atualizar |
| Tabela | Ver dados, **designer da tabela**, ver definição, copiar nome |
| Índice | Criar, editar, excluir e gerenciar índices |
| View | Ver dados, ver definição, **editar**, copiar nome |
| Procedimento, função, trigger, evento | Ver definição, **editar**, copiar nome |

Os itens de criação abrem uma aba com o DDL de partida já preenchido para a base
selecionada (`CREATE TABLE`, `CREATE VIEW`, `CREATE PROCEDURE`, `CREATE FUNCTION`,
`CREATE TRIGGER`, `CREATE EVENT`), pronto para ajustar e executar.

**Editar** abre uma aba com o código atual do objeto e o caminho de volta:
`DROP ... IF EXISTS` seguido do `CREATE` armazenado pelo servidor (para views,
`CREATE OR REPLACE` sem o `DROP`). Basta ajustar o corpo e executar.

## Temas

Nativos:

| Tema | Origem |
|---|---|
| **oh-my-SQL (Default Theme)** (padrão) | Monokai Pro com o fundo do One Monokai |
| One Monokai | One Dark + cores do Monokai |
| Dracula | Zeno Rocha |
| Monokai | Wimer Hazenberg |
| Monokai Pro | Monokai Pro (paleta oficial) |
| Darcula | JetBrains |
| One Light | Atom One Light |

Além dos nativos, o seletor de temas (canto superior da barra lateral):

- **Detecta os temas instalados no VSCodium/VS Code** e importa com um clique,
  lendo `contributes.themes` das extensões e resolvendo os rótulos traduzidos
  (`package.nls*.json`). Funciona com as 12+ extensões de tema que o VSCodium
  já traz.
- **Importa arquivos** `.json` (color theme) e `.vsix` (extensão completa), com
  suporte a JSONC, `include` (herança entre temas) e cores com transparência
  (`#rrggbbaa`), que são achatadas sobre o fundo.
- Traduz o tema do VS Code para a paleta da aplicação **e** para a sintaxe do
  editor: `colors` do workbench (barra lateral, bordas, botões, seleção) e
  `tokenColors` (palavras-chave, strings, números, comentários, funções).
- Os temas importados ficam em `temas.json` na pasta de dados do usuário.

## Requisitos

- Node.js 20 ou superior (desenvolvido com Node 26)
- npm 10 ou superior

## Como rodar

```bash
npm install
npm run dev
```

O `npm install` baixa o binário do Electron. Se o ambiente bloquear scripts de
instalação, rode `node node_modules/electron/install.js` uma vez.

## Gerar instaladores

```bash
npm run dist:linux   # AppImage + .deb  → dist/
npm run dist:win     # instalador NSIS  → dist/
```

Em distribuições com glibc recente (Fedora 41+), a geração do `.deb` pelo
electron-builder precisa de `libxcrypt-compat`, porque o `fpm` embutido depende
de `libcrypt.so.1`. O AppImage não tem essa dependência. No CI (Ubuntu) os dois
alvos são gerados sem ajuste.

O instalador do Windows é gerado em máquina Windows ou via CI. O workflow em
`.github/workflows/build.yml` compila os dois alvos em runners nativos e publica
os artefatos.

## Estrutura

```
src/
  main/            processo principal (Node)
    index.ts       janela, menu, ciclo de vida
    ipc.ts         handlers IPC com resposta padronizada
    menu.ts        menu nativo da aplicação
    perfis.ts      perfis salvos + cifra de senha
    config.ts      preferências, idioma e tema
    workspace.ts   sessões, abas e recuperação após queda
    favoritos.ts   favoritos de SQL
    db/
      sessoes.ts   conexões mysql2, cancelamento por KILL QUERY
      metadados.ts information_schema (objetos, colunas, detalhes da tabela)
      consulta.ts  execução, serialização e limite de linhas
      edicao.ts    estrutura, tabelas e gravação transacional da grade
      designer.ts  estrutura completa para o designer de tabelas
    dump/
      sql.ts       escape, INSERTs, DROP, DELIMITER
      banco.ts     dump completo do banco em streaming
      copiar.ts    cópia de objetos entre conexões/bancos
    importar/
      divisor.ts   divisão de scripts com DELIMITER
      sql.ts       importação em streaming
    exportar/
      grade.ts     CSV, TXT, XML e XLSX do resultado
      insercoes.ts resultado como INSERTs
    temas/         importação de temas do VS Code/VSCodium
  preload/         ponte segura (contextBridge) → window.ohMySql
  shared/
    tipos.ts       contratos IPC e tipos de domínio
    i18n.ts        chaves EN/PT-BR
    sql.ts         divisão de instruções e detecção de DDL
    modelos-sql.ts scaffolds de CREATE
    designer-sql.ts validação e geração de CREATE/ALTER
    temas.ts       paletas da interface e da sintaxe
    fontes.ts      fontes e tamanhos
    formatador-sql.ts formatação (F12)
  renderer/        React 19 + Tailwind 4
    src/temas.ts       aplica a paleta como variáveis CSS
    src/editor-tema.ts tema do CodeMirror derivado da paleta
    src/componentes/   barra lateral, editor, grade, diálogos…
```

## Segurança

- `contextIsolation: true`, `nodeIntegration: false`.
- O renderer nunca recebe a senha: só um booleano `temSenha`.
- Links externos são abertos no navegador do sistema, nunca dentro do app.

Pendências de endurecimento: CSP explícita na janela e assinatura de código dos
instaladores (Windows Authenticode / repositório APT assinado).

## Limitações conhecidas

- Resultados limitados a **500 linhas** por consulta quando não há `LIMIT`: o
  app acrescenta `LIMIT 501` no servidor (para detectar truncamento) e exibe
  500, o restante é sinalizado. Se a instrução declarar `LIMIT`, vale o valor
  digitado, mesmo que seja 100 mil ou mais. Scripts com várias instruções e
  consultas com `INTO`, `FOR UPDATE` ou `LOCK IN SHARE MODE` não são
  reescritos; nesses casos o corte continua só na exibição.
- O rodapé da grade tem um campo **Rows/Linhas**: digite outro limite e pressione
  `Enter` para recarregar o resultado com a nova quantidade. `0` desativa o
  truncamento e mostra todas as linhas (responsabilidade do usuário; valores
  altos podem deixar o app lento). A escolha fica salva nas preferências. A
  recarga mostra **Running…** e o botão **Cancel** na grade.
- Sem importação de CSV (a importação de SQL já existe).
- A árvore carrega os detalhes da tabela ao expandir; as seções recolhem a
  renderização, mas tabelas com milhares de colunas ainda podem pedir busca ou
  virtualização dentro de Columns.
- O designer de índices cobre nome, colunas e UNIQUE; prefixos de índice e
  índices por expressão ainda não têm editor dedicado.
- A importação executa um comando por vez; arquivos que abusem de um único INSERT
  gigante dependem do `max_allowed_packet` do servidor de destino.
- A edição inline exige chave primária e só altera linhas cujas colunas da chave
  estejam no resultado; junções e agregações ficam em somente leitura até o
  usuário escolher a tabela com o seletor.
- A autenticação `mysql_old_password` depende de o servidor permitir o método
  antigo; é insegura e não funciona em MySQL 5.7+ com autenticação antiga
  removida.
- A exportação usa os valores já carregados na grade (até o limite exibido).
- Sem túnel SSH embutido nem configuração fina de TLS (há um interruptor
  SSL/TLS); para túnel, use um encaminhamento local e conecte em `127.0.0.1`.
- Exportar o resultado como INSERTs usa os valores exibidos na grade; colunas
  BLOB são exportadas pela representação textual do grid, não pelo binário
  original (para binários, use o dump do banco).
- Temas com sintaxe em `.tmTheme` (plist) não são lidos: a interface é importada,
  a sintaxe cai no padrão do tema.

## Identidade

Os temas vivem em `src/shared/temas.ts` (paletas da interface e da sintaxe) e a
aplicação em `src/renderer/src/temas.ts`. Para trocar a marca, ajuste também:

1. `src/renderer/src/marca.ts` — nome, descrição, versão e cores de conexão.
2. `package.json` (`name`, `productName`, `desktopName`) e `electron-builder.yml`
   (`appId`, `productName`, `shortcutName`).
3. `build/icon.png` (512×512) e `build/icon.ico`.

## Contribuindo

1. Abra uma issue descrevendo o problema ou a ideia.
2. Crie um branch a partir de `main`.
3. Rode `npm run typecheck` antes de abrir o pull request.
4. Descreva a mudança no `CHANGELOG.md`.

## Atualizações

No app empacotado, o **Help → Check for updates…** consulta a última release do
GitHub (`elethryck/oh-my-SQL`) pelo `electron-updater` e também faz uma verificação
silenciosa no arranque e a cada 24 h.

- Se houver versão nova, aparece um diálogo com a versão e as notas da release.
- **Download and install** baixa em segundo plano e depois oferece reiniciar.
- **Skip this version** grava a versão em `config.json` e não avisa novamente
  sobre ela (uma verificação manual ainda mostra).
- **AppImage** atualiza sozinho; **`.deb`** abre a página da release para
  download manual.
- Em desenvolvimento (`npm run dev`) as atualizações ficam desligadas.

A publicação usa `publish: github` no `electron-builder.yml`; os assets
(`latest.yml`, `latest-linux.yml`, instaladores) precisam estar numa release
publicada. O Windows ainda não tem assinatura de código; o instalador pode
mostrar avisos do SmartScreen até isso ser configurado.

## Licença

**Apache License 2.0** — veja [LICENSE](LICENSE) e o arquivo [NOTICE](NOTICE).

Permissiva como a MIT (uso comercial, modificação, distribuição e uso privado),
com duas diferenças que garantem o crédito: é obrigatório manter os avisos de
copyright e o conteúdo do `NOTICE` em cópias ou trabalhos derivados, e há uma
concessão explícita de patentes. Ao redistribuir, preserve o `NOTICE` e o
`LICENSE` junto do software.
