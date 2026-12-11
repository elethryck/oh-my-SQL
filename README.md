# oh-my-SQL

Cliente SQL desktop para MySQL e MariaDB, com versões para **Windows** e **Linux**.

Interface em inglês (padrão) ou português, temas próprios **oh-my-SQL**
(padrão, claro) e **oh-my-SQL (Dark)**, editor de temas e importação do VS
Code/VSCodium.

## Telas

<!-- INICIO: prints -->
<p align="center">
  <a href="docs/prints/tela-principal-default.png"><img src="docs/prints/tela-principal-default.png" width="49%" alt="Tela principal no tema oh-my-SQL (padrão, claro)"></a>
  <a href="docs/prints/tela-principal-dark.png"><img src="docs/prints/tela-principal-dark.png" width="49%" alt="Tela principal no tema oh-my-SQL (Dark)"></a>
</p>
<p align="center"><sub>Da esquerda para a direita: <b>oh-my-SQL</b> (padrão, claro) e <b>oh-my-SQL (Dark)</b>. A mesma tela mostra a árvore com Columns expandido, o editor, o rodapé de ações e o resultado com três linhas selecionadas. As capturas usam a conexão <b>Local</b> e o banco fictício <code>ohmy_demo</code>; nenhuma conexão por túnel ou base real aparece.</sub></p>

<p align="center">
  <a href="docs/prints/comparacao-linhas.png"><img src="docs/prints/comparacao-linhas.png" width="64%" alt="Diálogo de comparação de linhas"></a>
</p>
<p align="center"><sub>Comparação de linhas: campos com valores diferentes ficam destacados, com o valor de cada linha.</sub></p>
<!-- FIM: prints -->

As imagens ficam em `docs/prints/` com nomes fixos; para atualizá-las, substitua os
arquivos mantendo os nomes. O bloco acima está marcado com
`<!-- INICIO: prints -->` e `<!-- FIM: prints -->`; veja `docs/prints/README.md`
para o roteiro de captura.

## Novidades na 0.75.0

- **Execução segura de DDL**: scripts colados ou abertos de arquivo, além das
  abas de edição de objetos, agora guardam snapshots de triggers, rotinas,
  eventos e views e restauram os originais se um `CREATE` falhar.
- O mesmo vale para **edição de triggers/rotinas/eventos/views** pela árvore.
- **Contadores da árvore** são atualizados após DDL e em **Recarregar
  metadados**, mesmo quando uma consulta de rotinas/eventos falha.
- Criação de **pasta nova diretamente no diálogo de favorito**, sem cancelar o
  cadastro.
- **Duplo clique na aba de conexão** abre o cadastro do perfil para edição.
- O banco selecionado na árvore aparece apenas com nome em negrito e na cor da
  marca.

## Novidades na 0.74.0

- **Enter na árvore** abre a tabela/view selecionada como o duplo clique; em
  rotinas, triggers e eventos abre a definição.
- **Ctrl+clique em `rotina(`** no editor abre a função/procedure para edição
  (com cursor de mão), após confirmar existência e privilégios no servidor.
- **Favoritos**: clicar na estrela de uma aba já vinculada abre o favorito em
  modo de edição, com **Excluir favorito** no próprio diálogo.
- **Rodapé do editor**: favorito, abrir, salvar, inserir e expandir saíram da
  barra de abas e ficam sempre acessíveis, mesmo com muitas abas.
- **Reload na grade** reexecuta a instrução que gerou o resultado mantendo a
  linha/origem e o modo de edição.
- **Spinners por grupo** na árvore mostram quando tabelas, rotinas, triggers e
  eventos ainda estão carregando em segundo plano.
- **Events** exibe o estado global do `event_scheduler` (`ON`/`OFF`/`DISABLED`)
  e atualiza após `SET GLOBAL` ou ao voltar o foco da janela.
- A instalação ficou menor: os locales do Chromium não usados foram removidos
  (cerca de **49 MB** no Windows e **7,6 MB** no Linux).

## Recursos e diferenciais

### Comparação de linhas

Recurso pouco comum em clientes SQL: marque duas ou mais linhas na grade
(checkbox, `Ctrl` ou `Shift`) e clique em **Compare** no rodapé. O diálogo
compara **coluna a coluna** e destaca somente os campos com valores diferentes,
mostrando o valor de cada linha lado a lado. Funciona com **edições pendentes e
linhas novas** antes de salvar, e o **Copy** copia a seleção em TSV (com
cabeçalho e CRLF), pronta para Excel/Sheets. Bom para conferir o antes/depois de
um `UPDATE`, comparar registros parecidos ou descobrir exatamente qual campo
mudou.

### Debug de procedures

> **Status:** o debugger está no código de desenvolvimento e **não faz parte do
> release 0.75.0**. Ele será disponibilizado na próxima versão publicada.

O menu de contexto de uma procedure na árvore tem **Trace procedure**. Na aba
de edição, o botão de **bug** da barra superior depura o SQL atual criando uma
**cópia temporária** (`__ohmy_dbg_...`), sem alterar a rotina original; a cópia
é removida ao final. O debug abre em uma **janela separada**, maximizada, com o
código no centro e abas Locais/Breaks/Watch/Pilha/Trace à direita. Em janelas
largas, o layout alterna para **colunas**: Parâmetros/Breakpoints à esquerda,
código no centro, Locals/Watches/Evaluate/Pilha à direita e a timeline em uma
coluna fixa à direita, redimensionável; ao recolher, a coluna some e um botão
no canto inferior direito a reabre. A aba **Saída** mostra result sets/warnings, a
linha do tempo tem filtro e contador e os pontos `SIGNAL` são marcados no
gutter. O editor principal e os outros bancos continuam livres: a barra de
status mostra um chip com a rotina/estado e leva de volta ao debugger, e o
botão Monitor do debugger volta para o editor. Assim dá para consultar dados
enquanto a rotina está pausada. Os breakpoints do gutter são enviados para a
janela e as mudanças feitas nela voltam para o editor. Ele mostra o código com **breakpoints** no gutter,
parâmetros `IN`/`OUT`/`INOUT` e a execução pausada no primeiro passo. Ao entrar em uma procedure
chamada, o código exibido acompanha o frame; a pilha permite voltar. Use **F7**
(step in), **F8** (step over), **Shift+F8** (step out), **F9** (continuar até o
próximo breakpoint) e **F10** (executar até o cursor); os mesmos comandos têm
botões e uma barra de ícones no rodapé (estilo Android Studio) para restart,
stop, resume, pause, passos, run to cursor e mute de breakpoints; ela aparece
desde o início e o play verde inicia a sessão. O código usa
as cores de sintaxe do tema e, ao passar o mouse sobre uma
variável do frame atual, o tooltip mostra o valor dela. Procedures com
**cursores** (`DECLARE CURSOR`, `OPEN`, `FETCH`, `CLOSE`) e handlers
`NOT FOUND` são aceitas; o corpo do handler não recebe breakpoints. Em MySQL 5.6+,
erros de runtime (duplicate key, deadlock, etc.) pausam no statement e o erro
original é reemitido ao continuar. Breakpoints podem ser
criados no gutter do editor ou do painel, com condição, hit count, logpoint,
ativação/desativação e modo temporário; o **break on exception** pausa antes de
`SIGNAL`/`RESIGNAL` e em erros de runtime no MySQL 5.6+; a
pilha mostra os locais de cada frame e os result sets/warnings da rotina
aparecem ao final. O **watcher** mostra as variáveis do frame atual ao vivo; é possível
fixar variáveis em **Watches** e avaliar expressões SQL no frame pausado. A
pilha acompanha `CALL`s instrumentados e os valores finais de `OUT`/`INOUT`
aparecem ao terminar. A rotina é restaurada ao
final (inclusive em erro/stop) e sessões órfãs de uma queda do app são
recuperadas na próxima inicialização. Use somente em um servidor de testes: a
procedure fica temporariamente instrumentada.

### Workspace com controle fino

O workspace fica em `workspace.json` com conexões, banco selecionado, abas,
títulos e scripts. O controle é separado:

- **Salvar workspace ao fechar** e **Restaurar workspace ao abrir** são opções
  independentes;
- **Saved workspace → Discard** fecha todas as conexões e abas atuais, limpa o
  estado do app e descarta o workspace salvo (scripts não salvos são perdidos);
- mesmo com as duas opções desligadas, **toda execução protege o workspace** em
  segundo plano (gravação em fila + rename atômico, sem bloquear a interface);
- a **conexão e a aba de script ativas** são lembradas ao executar e ao fechar
  a janela (gravação síncrona no fechamento) e voltam selecionadas ao restaurar;
- um marcador de sessão detecta queda abrupta (energia, travamento, kill) e
  recupera a última aba usada;
- a restauração abre até quatro conexões em paralelo; as que não respondem ficam
  **fechadas**, com os scripts preservados e o botão **Reconnect**;
- **resultados não são gravados** — somente os SQLs, que podem ser reexecutados
  com `F9`.

### Múltiplas sessões no mesmo servidor

Cada conexão aberta é uma sessão própria (`ConexaoAberta.id`), mesmo quando usa
o mesmo perfil/servidor. Abrir o mesmo perfil cria outra aba, com sufixos
`(1)`, `(2)`; cada uma tem seu banco selecionado, suas abas de consulta e sua
thread independente. Salvar um perfil já aberto atualiza/reconecta todas as
instâncias.

### Cancelamento que não trava

Cada aba de script executa numa **conexão MySQL própria**, então consultas em
abas diferentes rodam em paralelo — uma consulta lenta não bloqueia a outra.
O botão **Cancel** aparece só na aba cuja consulta está rodando (na grade e na
barra superior) e usa `KILL QUERY` na thread daquela aba. As demais abas
continuam; se a rede caiu e o KILL não puder ser enviado, apenas a conexão da
aba é encerrada e recriada na próxima execução.

### Resultados sob controle

- Grade virtualizada com cabeçalho fixo, tipo por coluna, `NULL` distinto de
  string vazia e colunas redimensionáveis. Um clique no título da coluna ordena
  a exibição (ascendente → descendente → sem ordenação), sem reexecutar a
  consulta; `NULL` fica no fim e linhas novas vão para o final enquanto a
  ordenação estiver ativa.
- O ícone de **funil** na barra da grade abre o filtro local: coluna (com busca),
  condição e valor, com **Adicionar condição** para combinar várias colunas em
  **E** ou **OU**. O filtro age só nas linhas já carregadas (não reexecuta o
  SQL); linhas novas e com edições pendentes continuam visíveis.
- Limite padrão de **500 linhas**; um campo **Rows/Linhas** no rodapé permite
  trocar o valor e recarregar com `Enter`. **0 desativa o truncamento** e mostra
  tudo (a responsabilidade por valores altos é do usuário).
- Sem `LIMIT` declarado, o app acrescenta `LIMIT 501` **no servidor** para não
  baixar a tabela inteira. Com `LIMIT` na instrução, o valor digitado prevalece.
- Navegação por teclado: setas, `Home`/`End`, `Ctrl+Home`/`Ctrl+End`,
  `PageUp`/`PageDown`, `Tab`/`Shift+Tab`; `Ctrl+C` copia a célula ativa.
- `F9`/`Ctrl+Enter` executam a seleção ou a instrução do cursor; `F8` já entra
  em modo de edição; `Ctrl+Shift+F9`/`Shift+F9` executam o script inteiro.
- No **rodapé do editor**, os botões de arquivo abrem um `.sql` do disco em uma
  nova aba (título = nome do arquivo, truncado com `...`), salvam a aba ativa no
  mesmo arquivo (ou pedem o caminho na primeira vez) e inserem o conteúdo de um
  arquivo na posição do cursor. `Ctrl+S`/`Cmd+S` no editor salvam a aba ativa;
  se ela veio de um favorito, a gravação vai para o favorito. A barra de
  sub-abas fica só com as abas e o botão **+**; com muitas abas o favorito e os
  botões de arquivo não somem com a rolagem.
- **Ctrl + roda do mouse** ajusta a fonte: sobre o editor, o tamanho do SQL;
  sobre a árvore de objetos, o tamanho da interface. O valor fica gravado nas
  configurações; sem o modificador, a roda rola o conteúdo normalmente.

### Busca e navegação em todo o app

- Digitar com o foco na árvore leva o texto ao filtro; `Ctrl+F` foca a busca do
  contexto do nó: o filtro do grupo (Tables, Views, Procedures…) ou a busca de
  Columns quando o nó é uma coluna ou uma tabela/view aberta; no nó do banco,
  foca o filtro de bancos.
- Nos filtros da árvore, `↓` com o cursor no **fim** do texto sai do campo e
  seleciona o primeiro resultado (objeto do grupo, coluna ou banco); `↑` no
  **início** volta para o cabeçalho do grupo/da seção. No meio da palavra as
  setas movem o cursor normalmente.
- Columns tem busca por nome/tipo; Indexes e Triggers são selecionáveis e
  navegáveis por setas.
- No editor, `Ctrl+F` abre a busca e `Ctrl+H` a substituição; o painel usa o
  idioma da interface e vira um cartão compacto no rodapé do editor.
- `F12` formata a seleção/instrução no layout Oracle.

### Table Designer com busca

O designer cobre colunas, índices, chaves estrangeiras, engine/charset/collation
e comentário, com abas e prévia do SQL. A aba **Columns** tem filtro por nome,
tipo ou comentário, contador de resultados, `Ctrl+F` para focar e `Esc` para
limpar. A linha em edição continua visível mesmo que deixe de casar com o
filtro; o índice original é preservado para editar/remover a coluna certa.

### Backup, cópia e importação

- Dump SQL por objeto, com estrutura/dados/ambos, DROP, INSERT em lote ou linha
  a linha, `DEFINER`, BLOB em HEX, `max_allowed_packet` e progresso/cancelamento.
- Cópia entre conexões ou bancos, com criação do destino, seleção por objeto e
  triggers; streaming.
- Importação `.sql` em streaming, com `DELIMITER`, progresso e opção de parar no
  primeiro erro.

### SSH com jump host e porta local

- Conexão MySQL por túnel SSH, com **jump host (ProxyJump / `ssh -J`)** opcional.
- Chave privada e passphrase ficam no **cofre do sistema** (`safeStorage`); a
  interface só recebe o nome da chave e os indicadores de segredo guardado.
- Na aba da conexão, o ícone de cabo abre o **túnel local**: escolha endereço e
  porta e exponha a mesma conexão SSH para o ERP, scripts ou outras ferramentas
  usarem as credenciais MySQL.
- Aviso ao escutar fora de `127.0.0.1`; use Tailscale/VPN em vez de expor à
  rede.

<p align="center">
  <a href="docs/prints/tela-ssh-tunel.png"><img src="docs/prints/tela-ssh-tunel.png" width="49%" alt="Conexão SSH com dock de túneis ativos"></a>
  <a href="docs/prints/tela-ssh-perfil.png"><img src="docs/prints/tela-ssh-perfil.png" width="49%" alt="Cadastro de conexão com SSH e jump host"></a>
</p>
<p align="center"><sub>À esquerda: conexão SSH com a dock de túneis ativos (13310) e a aba Local Demo selecionada. À direita: cadastro com servidor SSH, chave no cofre e jump host.</sub></p>

### Palavras-chave automáticas no editor

Ao digitar um delimitador (espaço, `(`, `,`, operador ou `Enter`) depois de uma
palavra-chave ou função MySQL, o editor converte a palavra para maiúsculas
(`select` → `SELECT`, `count(` → `COUNT(`). Strings, comentários e
identificadores entre crases não são alterados.

<p align="center">
  <a href="docs/prints/tela-editor-maiusculas.png"><img src="docs/prints/tela-editor-maiusculas.png" width="70%" alt="Editor com palavras-chave em maiúsculas"></a>
</p>
<p align="center"><sub>O SQL estava sendo digitado em minúsculas; as palavras-chave/funções foram convertidas automaticamente.</sub></p>

## Estado atual

**Versão 0.75.0** — atualizado em 09/12/2026 e validado contra um MariaDB
11.8.8 real; o debugger também foi validado em MySQL 5.1.37, 5.5.62 e 8.0.46,
com SQL compatível com MySQL 5.1:

- Cadastro de conexões com teste, senha no cofre do sistema (`safeStorage`),
  senha opcional, autenticação antiga (`mysql_old_password`), vários bancos por
  perfil e SSL/TLS liga/desliga.
- Abas de conexão com múltiplas sessões no mesmo perfil/servidor; cada uma com
  sub-abas de consulta, banco e thread próprios. Salvar uma conexão nova ou
  alterada abre/reconecta a sessão automaticamente.
- Árvore de objetos com categorias, contagem, filtro por escopo, busca por
  digitação, navegação por teclado e detalhes de tabela (Columns, Indexes,
  Triggers) com seleção, busca de colunas e navegação por setas.
- Designer de tabelas com abas (Colunas/Índices/FKs/Opções/SQL), busca de
  colunas, validação e geração de `CREATE`/`ALTER`.
- Editor SQL CodeMirror 6 com dialeto MySQL, autocomplete por esquema, execução
  por seleção/instrução/script, formatação Oracle, palavras-chave em maiúsculas
  ao digitar e busca/substituição localizada (`Ctrl+F`/`Ctrl+H`), inclusive em
  tela cheia.
- Conexão por **SSH com jump host**, chave/passphrase no cofre e porta local
  opcional para o ERP usar o mesmo túnel.
- Grade virtualizada com cópia de célula, navegação por teclado, edição inline
  por chave primária, inserção/duplicação/exclusão de linhas, prévia com
  `EXPLAIN` para lotes e **comparação de linhas**. Avisos do servidor (como um
  texto truncado em coluna numérica) aparecem em um **toast âmbar clicável**
  com a mensagem completa.
- **Histórico de operações** por conexão: o botão de relógio na barra superior
  abre uma aba em estilo **log de console** com SQLs executados e o SQL real das
  edições inline (`UPDATE`/`INSERT`/`DELETE`), horário, duração, linhas e erros.
  A aba pode ser fechada e reaberta; **Clear history** limpa o histórico.
- Limite de resultados configurável (500 padrão, 0 = tudo), aplicado no servidor
  para `SELECT` simples sem `LIMIT`, respeitando `LIMIT` declarado.
- Cancelamento por aba com `KILL QUERY` na conexão daquela aba; abas diferentes
  executam em paralelo e o cancelamento de uma não afeta as outras.
- Backup/dump, cópia de banco e importação `.sql` com progresso e cancelamento.
- Workspace com salvar/restaurar independentes, descarte, proteção em toda
  execução, recuperação de queda abrupta e reconexão de abas.
- Metadados em segundo plano (pool separado, cache de 60 s, prefetch,
  `SHOW TRIGGERS`), árvore recarregada após DDL e cache de autocomplete
  invalidado.
- Temas nativos/importados, idioma PT/EN, favoritos, exportação CSV/XLSX/XML/TXT/
  SQL e atualizações via GitHub Releases.
- **Temas próprios oh-my-SQL (Dark/Light)** e **editor de tema** com prévia ao
  vivo, 13 tokens de interface + 13 de sintaxe e temas personalizados.
- **Backup portátil** `.ohmysql` com passphrase (conexões, senhas, chaves SSH,
  favoritos/pastas, workspace, config e temas), além de favoritos em pastas e
  abrir/salvar/inserir arquivos `.sql` com `Ctrl+S`.
- **SSH agent** e bastions com `keyboard-interactive`, além de chave/senha por
  salto e jump host.
- **Alvos AppImage, `.deb` e `.rpm`**; atualização silenciosa no Windows e via
  `dnf`/`apt` no Linux.
- **Detecção de queda de conexão** (túnel/rede) com aba fechada, árvore limpa e
  reconexão pela barra lateral ou pela lista de conexões.

## Próximas implementações previstas

1. **Importação de CSV** — arquivo, delimitador e mapeamento de colunas,
   inserindo em lote e reaproveitando o progresso/cancelamento da importação SQL.
2. **Túnel SSH e TLS configurável** — CA/cliente e verificação de identidade,
   além do liga/desliga atual.
3. **Editor de índices** com prefixo e expressões, e suporte à sintaxe de temas
   `.tmTheme`.
4. **Paginação opcional de resultados** — páginas com `LIMIT/OFFSET` e controles
   anterior/próxima; o modo atual (limite/0 = tudo) continua disponível.
5. **Release e assinatura** — workflow de build/publicação já preparado; definir
   SignPath.io ou outro certificado para o Windows.
6. **SSH mais seguro** — fingerprint/known_hosts e suporte a mais de um jump.

## Navegação

- A tela inicial traz o botão **Nova conexão**, que abre a lista de conexões
  salvas. Em qualquer momento, `Ctrl+K` abre a mesma lista.
- Na lista, o filtro busca por nome, servidor, usuário ou banco; as setas
  navegam, `Enter` ou duplo clique abrem a conexão. O selo **OPEN** é verde com
  a sessão conectada, âmbar enquanto conecta e **vermelho** quando a aba está
  aberta mas a conexão caiu.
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
  **Cancel** (também há um botão de parar na barra superior). Cada aba usa sua
  própria conexão; o cancelamento atinge só aquela consulta e as outras abas
  seguem carregando normalmente.
- Em uma conexão com SSH, o ícone de **cabo** na barra de sub-abas abre o
  diálogo do túnel local. Escolha o endereço/porta, ative e use o endpoint
  exibido no ERP (mesmas credenciais MySQL). Use `127.0.0.1` para o mesmo
  computador ou o IP da Tailscale/VPN quando o cliente estiver em outra máquina.
- Na grade de resultados, as setas navegam pelas células; `Home`/`End` vão ao
  início/fim da linha, `Ctrl+Home`/`Ctrl+End` ao início/fim do resultado,
  `PageUp`/`PageDown` rolam uma tela, `Tab`/`Shift+Tab` percorrem as células e
  `Ctrl+C` copia a célula ativa. `Enter`/`F2` (ou digitar) inicia a edição.
- A barra lateral mostra apenas os **objetos** da conexão ativa, ocupando a
  altura inteira. Ao expandir uma base aparecem as categorias — Tabelas, Views,
  Procedimentos, Funções, Triggers e Eventos — com a contagem de cada uma.
  **Duplo clique na aba de uma conexão** abre o cadastro do perfil para edição.
- Duplo clique ou **Enter** em tabela/view abre uma sub-aba com os dados; em
  rotina, trigger ou evento, abre a definição via `SHOW CREATE`.
- Eventos mostram um ponto/realce **verde** quando `ENABLED` e **vermelho**
  quando parados (`DISABLED`, `SLAVESIDE_DISABLED`…); o `STATUS` aparece no
  tooltip.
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
- **Workspace salvo** — fecha as conexões e abas atuais e descarta o workspace
  salvo (scripts não salvos são perdidos).

O limite de linhas da grade fica no rodapé do resultado, não nas configurações:
ele é salvo em `config.json` e vale para as próximas execuções.

As preferências ficam em `config.json`, junto do idioma e do tema, na pasta de
dados do usuário; o workspace em si fica em `workspace.json` no mesmo lugar.

## Sessões salvas e workspace

Ao fechar o app, o workspace é gravado em `workspace.json` na pasta de dados do
usuário (`~/.config/oh-my-SQL` no Linux): conexões abertas, banco selecionado,
abas de consulta, títulos e o SQL de cada uma. O controle é fino:

- **Salvar workspace ao fechar** e **Restaurar workspace ao abrir** são
  independentes;
- **Saved workspace → Discard** fecha todas as conexões e abas atuais, limpa o
  estado do app e descarta o `workspace.json` (scripts não salvos são perdidos);
- toda execução chama `protegerWorkspace`, que grava em segundo plano mesmo com
  as preferências desligadas;
- ao fechar, a conexão/aba ativa é gravada de forma síncrona (`beforeunload`),
  sem depender do debounce de 700 ms;
- o marcador `sessao-ativa` detecta queda abrupta e, com restauração desligada,
  reabre só a última aba;
- os resultados não são gravados, apenas os SQLs;
- conexões que não reconectam ficam marcadas como fechadas, com botão
  **Reconnect** e o script preservado.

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

A **tela de ajuda** (botão `?` na barra superior, link na tela inicial ou `F1`)
lista os atalhos agrupados em Geral, Editor SQL, Árvore de objetos e Grade de
resultados.

| Atalho | Ação |
|---|---|
| `F1` | Abre a tela de ajuda com os atalhos |
| `Ctrl+K` | Abre a lista de conexões |
| `Ctrl+T` | Nova consulta na conexão ativa |
| `Ctrl+W` | Fecha a sub-aba ativa |
| `Ctrl+Enter` / `F9` | Executa a seleção; sem seleção, a instrução onde está o cursor |
| `Ctrl+Shift+F9` / `Shift+F9` | Executa o script inteiro |
| `F8` | Executa como o `F9` e entra em modo de edição (primeira tabela da consulta) |
| `Shift+F8` | Executa o script inteiro e entra em modo de edição |
| `Ctrl+S` / `Cmd+S` no editor | Salva a aba ativa no arquivo ou no favorito de origem |
| `Enter` na árvore | Abre o objeto selecionado: dados da tabela/view ou definição da rotina/trigger/evento |
| `F6` na árvore | Edita a tabela (designer), o índice, a rotina ou o trigger selecionado |
| `Ctrl+clique` no editor | Abre a função/procedure clicada para edição, se houver permissão |
| `F12` | Formata a seleção ou a instrução do cursor |
| `Ctrl+F` na árvore | Foca o filtro do grupo do nó (Columns em tabela/view aberta ou coluna; filtro de bancos no nó do banco) |
| Digitar na árvore | Leva o texto ao filtro |
| `Ctrl+F` / `Ctrl+H` no editor | Busca / busca com substituição |
| `Ctrl+C` na grade | Copia o valor da célula ativa |
| `↑` `↓` `←` `→` na grade | Navega entre células |
| `Home` / `End` na grade | Primeira / última coluna da linha |
| `Ctrl+Home` / `Ctrl+End` na grade | Primeira / última célula do resultado |
| `PageUp` / `PageDown` na grade | Pula uma tela de linhas |
| `Tab` / `Shift+Tab` na grade | Próxima / célula anterior |
| `Enter` / `F2` na grade | Edita a célula (tabela editável) |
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

No editor, **Ctrl+clique** no nome de uma chamada `rotina(` abre a
função/procedure para edição, desde que ela exista no banco atual (ou no banco
qualificado, como `cortex.rotina(`) e o usuário tenha `ALTER ROUTINE` +
`CREATE ROUTINE` (ou `ALL PRIVILEGES`) no escopo da rotina. A checagem usa
`SHOW GRANTS`; privilégios herdados apenas por papéis podem não aparecer e
resultam em aviso de falta de permissão.

A instrução é delimitada pelo ponto e vírgula, mas o corte respeita strings,
identificadores entre crases, comentários e blocos `BEGIN ... END` (usados em
procedures, funções, triggers e eventos) — então uma rotina de várias linhas é
executada por inteiro quando o cursor está dentro dela.

## Editor em tela cheia

No **rodapé do editor**, o botão de expandir (ícone de cantos, alinhado à
direita) coloca o editor sobre toda a janela, escondendo temporariamente a barra
superior, a barra lateral e a grade de resultados. O editor continua o mesmo:
texto, cursor, seleção e histórico de undo são preservados. Use o botão de
restaurar (o mesmo ícone, agora de minimizar) para voltar à divisão
editor/grade.

## Busca e substituição no editor

- `Ctrl+F` abre a busca; `Ctrl+H` abre já no campo de substituição.
- `Enter`/`Shift+Enter` vão para a próxima/anterior; `Esc` fecha.
- As opções **match case**, **regexp** e **by word** ficam no painel.
- O painel segue o idioma da interface (Localizar/Substituir, próxima,
  anterior, todas, diferenciar maiúsculas, regex, palavra inteira).
- O visual é um cartão compacto no rodapé do editor, dimensionado pelo
  conteúdo, com campos e botões do mesmo tamanho.

## Formatação (F12)

O `F12` formata a seleção ou, sem seleção, a instrução onde está o cursor — o
mesmo alvo do `F9`. O layout segue o padrão Oracle: cláusulas recuadas à
esquerda, campos alinhados sob o primeiro e condições alinhadas sob o `WHERE`.

`INSERT INTO` e `INSERT IGNORE INTO` quebram a lista de colunas uma por linha;
as linhas de `VALUES` ficam alinhadas e os parâmetros de funções continuam
intactos. Rotinas (`PROCEDURE`, `FUNCTION`, `TRIGGER` e `EVENT`) usam 4 espaços
por nível de bloco, com `BEGIN`, `IF`/`ELSEIF`/`ELSE`, `LOOP`, `WHILE`,
`REPEAT` e `END IF`/`END LOOP` indentados. Vários scripts formatados juntos
ficam separados por uma linha em branco.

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

## Execução segura de scripts .sql

Scripts abertos ou **colados no editor** e que contêm DDL passam por um pré-voo
antes de rodar:

- o app identifica `DROP`/`CREATE` de **triggers, procedures, functions, events
  e views**;
- captura o `SHOW CREATE` dos objetos existentes;
- executa os comandos respeitando `DELIMITER` quando presente; sem a diretiva,
  o divisor reconhece blocos `BEGIN...END` e mantém os `;` internos da rotina
  dentro do comando;
- se algo falhar depois de um `DROP`, remove objetos novos e recria os originais
  a partir do snapshot;
- se a recuperação falhar, o erro mostra as definições originais para cópia.

Isso cobre a execução **manual dentro do oh-my-SQL**. Também não há restauração
de dados para `DROP TABLE`/`ALTER TABLE`; nesses casos continue usando backup.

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

## Comparação de linhas na grade

Marque duas ou mais linhas (checkbox, `Ctrl` ou `Shift` no clique) e use
**Compare** no rodapé da grade. O diálogo:

- compara **campo a campo** as linhas selecionadas;
- destaca apenas as colunas cujo valor difere entre elas;
- mostra o valor de cada linha, com o número/identificação da linha;
- usa os **valores atuais**, incluindo edições pendentes e linhas novas.

O botão **Copy** ao lado copia a seleção em **TSV com cabeçalho e CRLF** (o mesmo
formato do TXT), pronta para colar no Excel, LibreOffice ou Google Sheets.

## Limite de resultados

- Sem `LIMIT` na instrução, a grade exibe **500 linhas** por padrão e sinaliza o
  truncamento.
- O campo **Rows/Linhas** no rodapé permite outro valor; pressione `Enter` para
  recarregar o resultado com a nova quantidade. Quando a instrução já tem
  `LIMIT`, o campo aparece com o valor declarado e desabilitado (quem manda é a
  consulta).
- **0** desativa o truncamento e exibe todas as linhas devolvidas (a
  responsabilidade por valores altos é do usuário; a grade é virtualizada, mas
  volumes muito grandes podem deixar o app lento).
- Para `SELECT` simples sem `LIMIT`, o app envia `LIMIT 501` ao servidor para
  não transferir a tabela inteira. Se a instrução declarar `LIMIT`, o valor
  digitado é respeitado, inclusive 100 mil ou mais.
- Scripts com várias instruções e consultas com `INTO`, `FOR UPDATE`,
  `LOCK IN SHARE MODE` ou `PROCEDURE` não são reescritos; nesses casos o corte
  continua só na exibição.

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

A abertura usa `SHOW FULL FIELDS`, `SHOW KEYS` e `SHOW TABLE STATUS` em
paralelo, e as FKs vêm de `KEY_COLUMN_USAGE` + `REFERENTIAL_CONSTRAINTS`
separadas (sem o JOIN lento de `information_schema`). O esquema completo da base
só é carregado quando a aba de chaves estrangeiras é aberta — em bases grandes,
o designer abre em uma fração do tempo.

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

## Histórico de operações

O ícone de **relógio** na barra superior abre a aba **History/Histórico** da
conexão ativa. Ela registra:

- SQLs executados pelo editor (incluindo `SHOW CREATE` e comandos da árvore);
- o SQL real aplicado pela edição inline, já com os valores (por exemplo,
  `UPDATE produtos SET custo = 2.10 WHERE id = 10`);
- sucesso ou erro, banco, horário, duração, linhas retornadas/afetadas e avisos
  do servidor.

A exibição é propositalmente compacta: cada operação ocupa poucas linhas, com o
comando em fonte monoespaçada e sem cartões grandes.

A aba pode ser fechada normalmente e reaberta pelo mesmo botão; o histórico
continua na memória da conexão durante a sessão. **Clear history** limpa os
registros imediatamente. O histórico é de sessão: não é gravado no workspace
nem restaurado ao reabrir o app.

## SQL que gerou o resultado

A barra da grade mostra **`L<n>`** — a linha do editor onde o SQL começa — e
uma prévia da instrução que originou aquele resultado, com quebras de linha
trocadas por espaço. O texto é cortado quando não cabe, mas o tooltip traz o
SQL completo e a linha. **Duplo clique** na prévia seleciona a instrução
correspondente no editor (quando ela ainda está no mesmo lugar; o intervalo é
guardado no momento da execução). Mover o cursor depois de executar não muda a
indicação. Ao lado de **`L<n>`**, o botão de **reload** reexecuta a instrução que
gerou a grade, mantendo a linha/origem e o modo de edição.

## Árvore de objetos

O objeto clicado fica destacado e define o **escopo do filtro**:

- grupo **Tables** clicado → o campo já filtra as tabelas daquele banco, sem
  precisar selecionar uma tabela antes;
- dentro de **Views**, **Procedures**, **Functions**, **Triggers** e **Events**
  há um campo de busca próprio para filtrar os objetos do grupo, com contador
  `visíveis/total` e limpeza pelo X ou `Esc`;
- o grupo **Events** mostra no cabeçalho o estado global do **`event_scheduler`**
  do servidor (`ON`, `OFF` ou `DISABLED`) e, ao expandir, a linha
  `event_scheduler: <estado>`. O **STATUS** de cada evento (ENABLED/DISABLED)
  continua sendo exibido separadamente; um evento ENABLED não roda se o
  scheduler global estiver OFF/DISABLED. Executar
  `SET GLOBAL event_scheduler = ON|OFF` no editor atualiza o badge assim que a
  instrução termina. Mudanças feitas por outro cliente aparecem ao voltar o foco
  da janela (no máximo uma leitura a cada 5 s), ao abrir **Events** ou ao
  recarregar metadados. O estado `Waiting for next activation`/`Waiting on empty
  queue` do `SHOW PROCESSLIST` é da thread do scheduler (aguardando o próximo
  evento), não do valor global exibido na árvore.
- tabela selecionada → o filtro continua nas tabelas do banco dela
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

A lista de tabelas usa `SHOW FULL TABLES` e aparece primeiro; rotinas, eventos
e triggers são carregados em segundo plano e preenchem os grupos sem bloquear a
árvore. Os **contadores de linhas** usam `information_schema.TABLES`
(`TABLE_ROWS`, aproximado) e só são consultados quando **Tables** é aberto —
antes disso não há consulta e nenhum trabalho extra. Enquanto cada parte
carrega, o cabeçalho do grupo mostra um pequeno **spinner** ao lado do contador.

O cabeçalho **Objects** tem o botão de **recarregar bancos**; a barra de filtro
logo abaixo tem o de **recarregar metadados**, alinhados à direita.

O botão de **recarregar metadados** (ícone de setas circulares ao lado do
recarregar bancos) descarta o cache de objetos da conexão e recarrega as bases
abertas — útil quando permissões mudam no servidor. Ao **reconectar** uma
conexão (por exemplo, após editar o usuário no formulário), a árvore também é
recarregada automaticamente, mostrando rotinas/triggers que o usuário novo
passou a enxergar.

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
`mysql_old_password` (hash de 16 bytes), incluindo o switch legado do MySQL
5.0/5.1 (resposta de 8 bytes com terminador nulo). O servidor precisa aceitar
esse método (`secure_auth=0` no MariaDB/MySQL antigo). É um protocolo inseguro e
deve ser usado apenas para compatibilidade temporária.

Hosts e nomes colados de túneis/terminais são normalizados: bytes nulos e
espaços nas pontas são removidos. Túneis SSH são feitos pelos próprios perfis
com **Use SSH tunnel** — veja [Conexões SSH](#conexões-ssh).

Perfis antigos (sem a opção) continuam com a senha salva normalmente.

## Conexões SSH

No formulário de conexão, marque **Use SSH tunnel** para conectar ao MySQL por
SSH. Os campos são:

- **SSH server (target)** — o servidor SSH que fará o encaminhamento até o banco.
- **Jump host (ProxyJump)** — opcional; é o primeiro salto, equivalente ao `-J`
  do OpenSSH. O app conecta no jump, dele abre o SSH server e deste encaminha
  para o banco.
- **SSH host/port/user** — dados do salto correspondente.
- **SSH authentication** — escolha por salto:
  - **Private key** — a chave é escolhida por um seletor de arquivo; o conteúdo
    é lido no processo principal e guardado cifrado pelo cofre do sistema. A
    passphrase também fica no cofre. A interface nunca recebe a chave de volta,
    só o nome e os indicadores **Key stored in vault**.
  - **Password** — para bastions com senha; também cobre servidores que só
    oferecem `keyboard-interactive` (o app responde o prompt com a senha).
  - **SSH agent** — usa as chaves já carregadas no `ssh-agent`
    (`SSH_AUTH_SOCK`; no Windows, o agente do OpenSSH). Bom para chaves com
    passphrase ou chaves de hardware que ficam no agente.
- **Database host/port** (campos principais) — o destino **visto a partir do
  último servidor SSH**. Ex.: `127.0.0.1:3306` se o banco estiver na própria
  máquina do SSH server, ou o IP interno do servidor do cliente.

Mapeando o fluxo `VM → host → jump host → servidor do cliente`:

- Se o app roda na VM e alcança o **host** por SSH: use **Jump host = host**,
  **SSH server = jump host** e **Database = servidor do cliente**.
- Se a VM alcança o jump host diretamente (Tailscale), deixe o jump vazio e use
  **SSH server = jump host**.
- Se o host só possui um encaminhamento de porta local (sem SSH server), o app
  não consegue atravessá-lo; mantenha o túnel externo ou habilite SSH nele.

Exemplo equivalente a:

```bash
ssh -J usuariojump@ip_jump_host usuariotarget@hostname-no-tailscale \
  -L13306:localhost:3306
```

Preencha:

| Campo no app | Valor |
|---|---|
| Jump host | `ip_jump_host` / `usuariojump` / **Password** (senha do bastion) |
| SSH server (target) | `hostname-no-tailscale` / `usuariotarget` / **SSH agent** ou **Private key** |
| Database host/port | `127.0.0.1` / `3306` (o `localhost:3306` visto pelo target) |
| Cabo → Port | `13306` |

O `-L` da linha de comando corresponde ao botão de **cabo** da aba de conexão.
Se o bastion só oferecer `keyboard-interactive`, a opção **Password** já responde
o prompt com a senha configurada; se o target usa uma chave que está no
`ssh-agent`, escolha **SSH agent** e não é preciso selecionar o arquivo da chave.

### “Connection lost” em conexão SSH

Esse erro geralmente não é falha de autenticação SSH: o túnel abriu, mas a
conexão MySQL foi encerrada no handshake. Confira, nesta ordem:

- **Host/porta do banco** — devem ser o endpoint MySQL **visto do último SSH
  server** (normalmente `127.0.0.1:3306`). Não use a porta 22 do SSH nem o IP
  público do target; `localhost` no cliente MySQL pode usar socket, então prefira
  `127.0.0.1` para forçar TCP.
- **Porta do cabo não é porta do banco** — `3311`/`13306` são portas **locais
  expostas** para o ERP/outros programas; o campo Database host/port deve apontar
  para o MySQL (ex.: `127.0.0.1:3306`). Se colocar a porta do cabo ali, o app
  tenta falar MySQL com a porta de encaminhamento e a conexão cai.
- **Forwarding no target** — `AllowTcpForwarding` e `PermitOpen` precisam
  permitir o destino. No jump, `AllowTcpForwarding` também precisa estar ligado
  para o `-J`.
- **MySQL no target** — `bind-address`/`skip-networking`, firewall e grants do
  usuário (`usuario@localhost` × `usuario@%`). Teste no próprio target:
  `mysql -h 127.0.0.1 -P 3306 -u usuario -p`.
- **Equivalente OpenSSH** — se o comando abaixo funcionar, os campos do app
  devem ser os mesmos:
  ```bash
  ssh -J usuariojump@ip_jump usuarioTarget@hostname \
    -L 13306:127.0.0.1:3306 -N -v
  mysql -h 127.0.0.1 -P 13306 -u usuario -p
  ```

O app agora anexa ao erro o motivo real do encaminhamento (`forwardOut`) e uma
dica com o host/porta do banco e do SSH; o log do processo principal mostra a
linha `[ssh] falha ao encaminhar...`.

### Porta local para o ERP

Na barra das abas de conexão, o botão de **cabo** (à direita das abas) abre o
túnel local da conexão ativa.
Ative e configure:

- **Bind address** — `127.0.0.1` para o mesmo computador; o IP da Tailscale/VPN
  (ou `0.0.0.0`, com aviso) para outras máquinas.
- **Port** — porta local, por exemplo `13306`.

O endpoint (`host:porta`) aparece no diálogo e no botão. O ERP conecta nele com
as mesmas credenciais MySQL; o tráfego segue pelo túnel SSH já aberto. A porta é
por conexão e fecha quando a sessão é encerrada. **Essa porta é uma saída para o
ERP, não a porta do MySQL do perfil** — o perfil continua usando o Database
host/port visto do último SSH server.

## Proteção contra fechamento abrupto

Cada vez que uma instrução é executada, o conteúdo da aba ativa é gravado em
`workspace.json` **na hora e em segundo plano**, mesmo com "Salvar workspace"
ou "Restaurar workspace" desligados. A gravação é assíncrona e não bloqueia a
interface.

O app mantém um marcador de sessão aberta. Se ele encontrar esse marcador na
abertura, sabe que a execução anterior caiu (energia, travamento, kill) e, com
a restauração desligada, reabre automaticamente a conexão e a aba que estava em
uso, com o script como estava. Aviso no rodapé confirma a recuperação.

## Queda de conexão

Se a conexão com o banco cair durante o uso — túnel externo fechado, VPN,
firewall ou servidor reiniciado — o app percebe na hora:

- a aba da conexão fica **vermelha** com o ícone de conexão quebrada;
- a barra lateral troca a árvore pelo estado **Connection closed** com o erro;
- o painel da consulta mostra o aviso e os botões de gerenciamento (backup,
  copiar banco, importar…) ficam desabilitados;
- o botão **Reconnect** recria a sessão; o duplo clique na tela de conexões
  abre uma nova aba conectada (e fecha a tela).

A detecção cobre o evento de erro do socket e falhas de rede em consultas
(`ECONNRESET`, `PROTOCOL_CONNECTION_LOST`, `ETIMEDOUT`, `EPIPE`…). Não é
preciso fechar e abrir o app.

## Favoritos

O botão de **estrela** no rodapé do editor salva o script da aba ativa, com
um título e observações opcionais. A estrela da barra superior abre a lista de
favoritos, com filtro por título, observações ou SQL.

Na lista, é possível carregar o script na **aba atual** (duplo clique ou
**Load**) ou abrir em uma **nova aba**, além de excluir. Os favoritos ficam em
`favoritos.json` na pasta de dados do usuário.

A **estrela no rodapé do editor** mostra o estado da aba ativa: acesa quando o
script veio de um favorito, apagada nas demais e **âmbar com um ponto** quando o
texto foi alterado em relação ao favorito salvo. Nesse caso, `Ctrl+S` ou o botão
**Salvar** gravam a alteração no próprio favorito e a estrela volta à cor
normal. Carregar um favorito na aba atual também atualiza o conteúdo do editor
na hora.

Quando a aba já está vinculada a um favorito, clicar na estrela abre o diálogo
em **modo de edição**, com título, observações e pasta preenchidos; salvar
atualiza o mesmo registro. O botão **Excluir favorito**, alinhado à esquerda no
diálogo, aparece só nesse modo, pede confirmação e desvincula a aba. No próprio
diálogo, o botão **+** ao lado da pasta cria uma pasta nova na hora e já a
seleciona para o favorito.

Os favoritos podem ser organizados em **pastas**: a lista lateral mostra
**Todas**, **Sem pasta** e as pastas com contagem; **Nova pasta**, renomear e
excluir ficam ali. Cada favorito tem um seletor de pasta na própria linha, e o
diálogo de salvar também permite escolher a pasta. Excluir uma pasta move os
favoritos dela para **Sem pasta**. `Ctrl+S` no editor atualiza o favorito de
origem sem mudar a pasta.

Abas também podem ser renomeadas com **duplo clique no título**.

## Backup e restauração

Em **Configurações → Backup** há **Export backup** e **Import backup**:

- o backup é um único arquivo `.ohmysql`;
- inclui conexões (hosts, usuários, senhas e chaves SSH), favoritos e pastas,
  workspace, configurações e temas importados;
- o conteúdo é comprimido e cifrado com **AES-256-GCM**, usando uma chave
  derivada da sua **passphrase** (`scrypt`); sem a passphrase o arquivo não pode
  ser aberto;
- na importação, os dados substituem os atuais e cada segredo é re-cifrado com o
  `safeStorage` da máquina de destino; o app pede reinício para aplicar.

Um backup feito no **Linux pode ser importado no Windows** (e vice-versa), pois
a cifra do arquivo não depende do sistema. Cuidados:

- escolha uma passphrase forte; ela não pode ser recuperada;
- conexões com **Salvar a senha** desmarcado continuam sem persistir a senha
  depois do reinício (o backup a leva, mas o app respeita a preferência);
- VPN/Tailscale não vai no backup; o host do banco sim, a rede não;
- caminhos de arquivos `.sql` no workspace são mantidos só se existirem na
  máquina de destino; o conteúdo dos scripts continua nas abas;
- o tema selecionado e a largura da barra lateral ficam no `localStorage` e
  podem precisar ser reajustados; os temas importados vão no backup.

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

A edição de objetos é protegida: o app guarda a definição original antes de
executar. Como DDL não participa de transação, se o novo `CREATE` falhar depois
do `DROP`, a definição original é restaurada automaticamente. Se a restauração
também falhar, o erro mostra o SQL original completo para recuperação manual.

## Temas

Nativos:

| Tema | Origem |
|---|---|
| **oh-my-SQL** (padrão) | Paleta oh-my-SQL |
| **oh-my-SQL (Dark)** | Paleta oh-my-SQL |
| One Monokai | One Dark + cores do Monokai |
| Dracula | Zeno Rocha |
| Monokai | Wimer Hazenberg |
| Darcula | JetBrains |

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

### Editor de tema

Em **Configurações → Aparência → Criar tema** é possível duplicar o tema atual
e ajustar as cores com **prévia ao vivo**. O editor abre como um **painel na
lateral direita**, sem escurecer o app, para as cores poderem ser observadas
enquanto muda:

- escolha o tema **base** (nativo, importado ou personalizado);
- edite os 13 tokens da **interface** (fundo, painéis, borda, textos, marca,
  estados, seleção) e os 13 da **sintaxe** (fundo do editor, texto, comentário,
  palavra-chave, string, número, função, tipo, gutter…);
- use o seletor de cor ou digite o hex (`#rgb`, `#rrggbb` ou `#rrggbbaa`);
- **Restaurar a base** volta todas as cores; **Cancelar** desfaz a prévia;
- **Salvar tema** cria um tema `personalizado` em `temas.json`, seleciona-o e o
  coloca em **Custom** no seletor de temas.

Para editar um tema já salvo, clique no **lápis** ao lado dele no seletor de
temas (ou selecione-o e use **Criar tema**): o botão vira **Salvar alterações**
e grava no mesmo tema, sem criar versões. **Salvar como novo** cria uma cópia.
Temas personalizados podem ser removidos pela lixeira e vão junto no backup.

O `tipo` (claro/escuro) é deduzido da cor de fundo, então temas claros também
funcionam com botões e textos corretos.

## Requisitos

**Para usar o app**

- **Windows 10 ou 11** (x64) — instalador NSIS ou executável **portable** (sem
  instalação).
- **Linux x64** — AppImage, `.rpm` (Fedora/openSUSE) ou `.deb` (Debian/Ubuntu).
  O `.deb` no Fedora exige `libxcrypt-compat`; `.rpm` e AppImage não. O pacote
  nativo integra entrada no menu e se atualiza pelo próprio app (com a senha do
  sistema via `pkexec`).
- **Servidor MySQL 5.1 ou superior** (ou MariaDB 5.5+). O app negocia `utf8` em
  servidores antigos e `utf8mb4` quando disponível; o debugger evita sintaxe
  posterior ao 5.1.
- **Windows 7, 8 e 8.1 não são suportados**: o Electron 45 exige Windows 10 ou
  superior. Também não há build para macOS.

**Para desenvolver**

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
npm run dist:rpm     # .rpm (Fedora/openSUSE) → dist/
npm run dist:win     # instalador NSIS + portable → dist/
```

O Windows gera dois artefatos:

- `oh-my-SQL-<versão>-setup-x64.exe` — instalador one-click;
- `oh-my-SQL-<versão>-portable-x64.exe` — executável único, sem instalação,
  útil para testes ou máquinas sem permissão de instalar.

Em distribuições com glibc recente (Fedora 41+), a geração do `.deb` pelo
electron-builder precisa de `libxcrypt-compat`, porque o `fpm` embutido depende
de `libcrypt.so.1`. O AppImage não tem essa dependência. Para gerar `.rpm` no
Fedora são necessários `rpmbuild` e a mesma `libxcrypt-compat`
(`sudo dnf install rpm-build libxcrypt-compat`); no Ubuntu, `sudo apt install
rpm`. No CI o workflow instala `rpm` e `libcrypt1` antes de empacotar.
O `.rpm` sai como `oh-my-SQL-<versão>-x86_64.rpm` e é instalado com
`sudo dnf install ./dist/oh-my-SQL-*.rpm`.

O instalador do Windows é gerado em máquina Windows ou via CI. O workflow em
`.github/workflows/release.yml` compila os alvos em runners nativos e publica os
artefatos.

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

- Sem paginação de resultados (o limite configurável e o `0` = tudo cobrem o
  caso; páginas com `LIMIT/OFFSET` estão no backlog).
- Sem importação de CSV (a importação de SQL já existe).
- A árvore carrega os detalhes da tabela ao expandir; Columns tem busca, mas
  tabelas com milhares de colunas ainda podem pedir virtualização interna.
- Sem assinatura de código no Windows; o instalador e as atualizações podem
  mostrar avisos do SmartScreen até o certificado ser configurado.
- O túnel SSH aceita **um jump host** (`-J`) e ainda não valida a impressão
  digital (fingerprint) da chave do servidor; use redes/hosts confiáveis.
- A porta local exposta é uma facilidade para o ERP: escutar em `0.0.0.0` ou em
  um IP de rede expõe o banco a quem alcançar essa porta. Prefira
  `127.0.0.1`/Tailscale e desative quando não estiver usando.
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
- O túnel SSH cobre um jump host e não verifica fingerprint/`known_hosts`; TLS é
  apenas um interruptor liga/desliga.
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

## Publicando uma versão

1. Atualize `package.json` (`version`) e `src/renderer/src/marca.ts`
   (`versao`).
2. Registre a mudança no `CHANGELOG.md`.
3. Commit, crie a tag e envie:
   ```bash
   git tag v0.68.1
   git push origin v0.68.1
   ```
4. O workflow `.github/workflows/release.yml` roda em `windows-latest` e
   `ubuntu-latest`, executa `typecheck`/build e publica uma release no GitHub
   com NSIS, AppImage, `.deb`, `.rpm`, `latest.yml` e `latest-linux.yml`.
5. Confira a release publicada (não rascunho) e os assets antes de anunciar.

O workflow usa `GITHUB_TOKEN` com `contents: write`; não é preciso configurar
nenhum segredo extra.

## Atualizações

<p align="center">
  <a href="docs/prints/tela-atualizacao.png"><img src="docs/prints/tela-atualizacao.png" width="70%" alt="Diálogo de atualização com notas e opção de baixar"></a>
</p>
<p align="center"><sub>Diálogo de atualização da beta: versão, notas, baixar/instalar, adiar ou pular.</sub></p>

No app empacotado, **Settings → Updates → Check for updates** (engrenagem da
barra superior) ou **Help → Check for updates…** consulta a última release do
GitHub (`elethryck/oh-my-SQL`) pelo `electron-updater` e também faz uma verificação
silenciosa no arranque e a cada 24 h. No Windows/Linux a barra de menus fica
oculta por padrão: pressione `Alt` para acessar **Help**. Builds **beta** (versão
com `-`, como `0.70.0-beta.1`) consideram releases prerelease; builds estáveis
continuam apenas no canal stable.

- Se houver versão nova, aparece um diálogo com a versão e as notas da release.
- **Download and install** baixa em segundo plano e, ao concluir, instala e
  reinicia automaticamente — não há um segundo pedido de confirmação. No
  Windows, o instalador oneClick mostra a janela de progresso da instalação.
- **Skip this version** grava a versão em `config.json` e não avisa novamente
  sobre ela (uma verificação manual ainda mostra).
- Ao instalar, o comportamento depende do pacote:
  - **Windows (NSIS)**: o instalador oneClick mostra o progresso, sem páginas
    de Next/Next, e reabre o app na versão nova;
  - **AppImage**: o arquivo é substituído no mesmo caminho e o app reabre;
  - **`.rpm` / `.deb`**: o `electron-updater` instala com `dnf`/`apt` via
    `pkexec`/`sudo` (pede a senha do sistema) e reabre o app.
- Instalações fora desses formatos (por exemplo, cópia manual da pasta) abrem a
  página da release para download manual.
- Em desenvolvimento (`npm run dev`) as atualizações ficam desligadas.

### Como testar

1. Instale o AppImage/NSIS da versão **anterior** (por exemplo 0.68.0) e guarde
   uma cópia do instalador.
2. Publique a versão seguinte (0.68.1) com a tag `v0.68.1`; aguarde o workflow
   terminar e confirme a release publicada.
3. Abra a versão antiga empacotada (não `npm run dev`) e aguarde a checagem
   automática; para forçar, use **Settings → Updates → Check for updates** ou
   `Alt → Help → Check for updates…`.
4. Confira versão, notas e os botões; clique em **Download and install**,
   aguarde o progresso e reinicie. O título deve mostrar a nova versão.
5. Teste **Skip this version**: instale de novo a versão antiga, pule a nova,
   reinicie o app — a checagem automática não deve avisar; a manual ainda mostra.
6. Teste `.rpm`: em Fedora, instale o pacote e use **Download and install**; o
   `pkexec` deve pedir a senha e o app deve reabrir na versão nova. O `.deb` em
   Debian/Ubuntu segue o mesmo caminho com `apt`.
7. Teste a falha de rede: sem internet, a checagem automática é silenciosa e a
   manual mostra o erro.

Para testar o workflow sem publicar para usuários, use um fork/privado ou
altere temporariamente `draft: true` no `softprops/action-gh-release`; releases
em rascunho não são vistas pelo `electron-updater`.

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
