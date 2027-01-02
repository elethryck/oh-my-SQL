# Guia de uso

Manual das telas, conexões, editor, grade, árvore e ferramentas.

## Navegação

- Todos os diálogos usam o tema do app: mensagens/confirmações (sair pelo X,
  chave SSH, dump parcial, fechar o debugger) e o seletor de arquivos
  abrir/salvar, com pastas rápidas, caminho editável (aceita arquivo ou pasta,
  inclusive `~`), campo de nome/caminho completo no abrir, busca, filtro por
  extensão, ordenação clicável por nome/data/tamanho, colunas Modificado e
  Tamanho redimensionáveis, botão de maximizar/restaurar, criação de pasta
  nova no salvar e confirmação de sobrescrita no mesmo tema. `OHMY_DIALOGO_NATIVO=1`
  volta ao seletor do sistema operacional.
- Todos os seletores do app (listas suspensas) abrem com um campo de busca
  focado: digite para filtrar sem diferenciar maiúsculas/acentos, use `↑`/`↓`
  e `Enter`, e `Esc` fecha só o menu. Placeholders aparecem em itálico e com
  contraste reduzido para não parecerem valores preenchidos.
- A tela inicial traz o botão **Nova conexão**, que abre a lista de conexões
  salvas. Em qualquer momento, `Ctrl+K` abre a mesma lista.
- Na lista, a sidebar organiza as conexões em **pastas** (Todas, Sem pasta e as
  pastas criadas), com contador, renomeação, exclusão e uma **cor** por pasta.
  O seletor de pasta em cada conexão move o perfil; excluir uma pasta mantém as
  conexões salvas sem pasta. O filtro busca por nome, servidor, usuário ou
  banco; as setas navegam, `Enter` ou duplo clique abrem a conexão. O selo
  **OPEN** é verde com a sessão conectada, âmbar enquanto conecta e **vermelho**
  quando a aba está aberta mas a conexão caiu.
- Cada conexão aberta vira uma **aba no topo**. Dentro dela, cada consulta roda
  em uma **sub-aba** — `Ctrl+T` cria, `Ctrl+W` fecha. Arraste uma aba de conexão
  ou de consulta sobre outra para **reordenar**; a ordem fica no workspace.
- Abrir uma conexão salva sempre cria uma **nova aba**, mesmo que o mesmo perfil
  já esteja aberto; as abas recebem sufixos `(1)`, `(2)` para diferenciar.
- No formulário de conexão, o botão principal é **Connect/Conectar**. Se a
  conexão ainda não foi salva ou tem alterações, o app pergunta se deseja
  salvar antes; é possível **salvar e conectar**, **conectar sem salvar** ou
  cancelar. Sem alterações, conecta direto. Na confirmação, os três botões
  ficam em uma única linha, com a mesma largura e altura.
- O formulário tem a sidebar **Conexão/SSH/SSL-TLS**: os campos de túnel, jump
  host e porta local ficam em **SSH**, e cifra/certificados em **SSL/TLS** (a
  seção Conexão mostra o modo atual e um atalho). Em **Conexão**, o seletor de pasta define onde a
  conexão aparece; o **+** cria uma pasta na hora, com nome e cor. Se a conexão
  for aberta a partir de uma pasta selecionada na lista, ela já vem marcada.
- Nos seletores de cor, a bolinha multicolor abre um popover com abas **Hex** e
  **Mixer**, **Aplicar** e **Conta-gotas**. No **Mixer**, arraste no quadrado
  para saturação/valor e na faixa para a matiz (as setas também funcionam com a
  faixa focada). A cor aplicada entra na linha como uma bolinha com um ponto e
  fica salva em **Cores salvas** (até 8), disponível aos demais seletores. No
  popover, a seção **Cores salvas** permite aplicar, substituir pela cor atual ou
  excluir. O seletor atende também os campos de cor do editor de temas, e as
  cores salvas vão no backup.
- Ao executar uma consulta, o grid anterior é limpo e o painel de resultados
  mostra **Running…** com o botão **Cancel** centralizados (também há um botão
  de parar na barra superior). Cada aba usa sua própria conexão; o cancelamento
  atinge só aquela consulta e as outras abas seguem carregando normalmente.
- Em uma conexão com SSH, o ícone de **cabo** na barra de sub-abas abre o
  diálogo do túnel local. Escolha o endereço/porta, ative e use o endpoint
  exibido no ERP (mesmas credenciais MySQL). Use `127.0.0.1` para o mesmo
  computador ou o IP da Tailscale/VPN quando o cliente estiver em outra máquina.
- Na grade de resultados, as setas navegam pelas células; `Home`/`End` vão ao
  início/fim da linha, `Ctrl+Home`/`Ctrl+End` ao início/fim do resultado,
  `PageUp`/`PageDown` rolam uma tela, `Tab`/`Shift+Tab` percorrem as células e
  `Ctrl+C` copia a célula ativa. `Enter`/`F2` (ou digitar) inicia a edição. Em
  tabela editável, `↓` na última linha (em qualquer coluna) ou `Tab` depois da
  última célula cria e foca uma nova linha no fim.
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
- banco/backup/importar/copiar/usuários — atuam na conexão e no banco ativos
  (o botão de usuários abre o **Gerenciador de usuários**);
- FLUSH do servidor e lista de processos — disponíveis com uma conexão aberta
  (abrem a ferramenta de `FLUSH` e o `SHOW FULL PROCESSLIST` com `KILL`);
- à direita, seletor de temas (o lápis no topo do dropdown abre o editor do
  tema atual na hora), ajuda (`?`/`F1`) e configurações.

A janela abre sempre maximizada. O caption mostra o nome e a versão
(`oh-my-SQL v<versão>`). Abaixo
da barra ficam a barra lateral (só objetos) e, à direita, as abas de conexão com
as sub-abas de consulta. Em **Configurações → Geral → Abas de conexão na
lateral**, as conexões passam para uma sidebar vertical com filtro ao lado da
árvore de objetos; as sub-abas da conexão ativa continuam no topo. Arraste a
borda direita da barra lateral para redimensioná-la (200–560 px); a largura
fica salva entre sessões.

## Configurações

O botão de engrenagem abre a tela de configurações em uma **sidebar** com
**Geral**, **Aparência**, **Workspace**, **Backup**, **Debugger** e
**Atualizações**, e a configuração escolhida aparece à direita. A **busca** no
topo da sidebar procura por título/descrição do ajuste e leva à categoria
correspondente.

- **Geral** — idioma, inglês (padrão) ou português, e **Confirmar saída**:
  marcado, fechar a janela pelo X pede confirmação (o menu Sair não);
- **Aparência** — fonte e tamanho da interface (escala real do app, 13 = 100%)
  e do editor SQL, com prévia, além do editor de tema;
- **Workspace** — salvar ao fechar, restaurar ao abrir e descartar o workspace
  salvo (scripts não salvos são perdidos);
- **Backup** — exportar/importar o `.ohmysql` e o backup automático ao fechar
  (pasta e senha definidos ali);
- **Debugger** — preset de atalhos **Clássico** (F7/F8/F9/F10, com Shift+F8 e
  Shift+F5) ou **estilo VS** (F11/F10/F5/Ctrl+F10, com Shift+F11 e Shift+F5);
- **Atualizações** — versão instalada, verificação manual e **O que há de novo?**
  (notas da versão em execução, sem precisar de rede).

O limite de linhas da grade fica no rodapé do resultado, não nas configurações:
ele é salvo em `config.json` e vale para as próximas execuções.

Para tabelas grandes, marque **Páginas** no rodapé: a consulta passa a usar
`LIMIT/OFFSET` e o rodapé mostra **‹ Página N ›**, com o campo **Linhas/página**.
A próxima página é detectada buscando uma linha a mais (sem `COUNT(*)`), então o
botão desabilita na última. A paginação só aparece para **SELECT único sem
LIMIT próprio** — scripts, `SHOW`, `CALL` e consultas com `LIMIT` continuam como
antes. **Sem `ORDER BY` a ordem entre páginas não é garantida**; para paginar de
forma estável, ordene por uma coluna (normalmente a chave primária).

Em uma grade **somente leitura** (consultas comuns), o **duplo clique** em uma
célula insere o conteúdo dela na posição do cursor do editor SQL — como o duplo
clique na árvore de objetos. Em uma grade editável, o duplo clique continua
abrindo a edição da célula.

No início do rodapé do resultado, o alternador **Grade/Texto** mostra o mesmo
conjunto de duas formas: a grade (edição, ordenação, cópia) ou texto (TSV com
cabeçalho), com **Copiar texto** na ponta direita. O botão de expandir coloca o
resultado em **tela cheia**; **duplo clique no espaço vazio do rodapé** faz o
mesmo para expandir/recolher, como no editor. O botão e o duplo clique funcionam
tanto na grade quanto no modo texto. O **botão direito** sobre a grade ou o
texto abre um menu de contexto: na grade, copiar a célula (a clicada vira a
ativa), copiar as linhas selecionadas e selecionar todas; no texto, copiar a
seleção ou tudo e selecionar tudo — e o `Ctrl+A` com foco no resultado
seleciona só o resultado, não a interface inteira.
Definições abertas por **Ver definição** (`SHOW CREATE`) já caem em **Texto**,
com o corpo da rotina/view legível e o botão **Copiar texto** — a grade de uma
linha só não ajuda a ler. Com edições pendentes, o modo texto fica desabilitado
até salvar ou cancelar.

As preferências ficam em `config.json`, junto do idioma e das cores
personalizadas, na pasta de dados do usuário; o workspace em si fica em
`workspace.json` no mesmo lugar. O tema selecionado e a largura da barra lateral
ficam no `localStorage`.

## Ajuda

O `?` da barra superior (ou `F1`) abre a ajuda já na tela atual. A sidebar tem
duas seções:

- **Atalhos** — grupos e ações em ordem alfabética;
- **Telas** — guia de cada tela, com **Como funciona** e **Caso de uso**, também
  em ordem alfabética.

A busca lista os resultados em ordem alfabética pelo título.

As telas de **Conexões**, **Favoritos** e **Configurações** têm um `?` próprio, e
o debugger também. A busca procura por ação, tecla, nome da tela, descrição e
caso de uso. Exemplos de casos de uso:

- na tela de conexões, criar uma pasta por cliente e abrir a conexão do dia;
- no editor, rodar um `SELECT`, ajustar o `WHERE` e salvar como favorito;
- na grade, revisar edições pendentes e exportar só as linhas marcadas;
- no debugger, depurar uma procedure e comparar os result sets antes/depois.

`Esc` ou o fundo fecham a ajuda.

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
abre em **sidebar**, com Geral, Editor SQL, Árvore de objetos, Debug e Grade de
resultados. A busca filtra por ação ou tecla e mostra o grupo de cada resultado;
o conteúdo do grupo aparece à direita.

| Atalho | Ação |
|---|---|
| `F1` | Abre a tela de ajuda com os atalhos |
| `Ctrl+K` | Abre a lista de conexões |
| `Ctrl+T` | Nova consulta na conexão ativa |
| `Ctrl+W` | Fecha a sub-aba ativa |
| `Ctrl+Enter` / `F9` | Executa a seleção; sem seleção, a instrução onde está o cursor |
| `Shift+F9` | Executa o script inteiro |
| `F8` | Executa como o `F9` e entra em modo de edição (primeira tabela da consulta) |
| `Shift+F8` | Executa o script inteiro e entra em modo de edição |
| `Ctrl+S` / `Cmd+S` no editor | Salva a aba ativa no arquivo ou no favorito de origem |
| `Enter` na árvore | Abre o objeto selecionado: dados da tabela/view ou definição da rotina/trigger/evento |
| `F6` na árvore | Edita a tabela (designer), o índice, a rotina, o trigger ou o evento selecionado |
| `Ctrl+C` na árvore | Copia o nome do nó focado (banco, tabela, coluna, índice, trigger ou objeto) |
| `Delete` / `Backspace` na árvore | Exclui o nó focado (tabela, view, rotina, trigger, evento, índice ou banco fora dos schemas de sistema); abre o diálogo destrutivo com confirmação pelo nome |
| `Ctrl+clique` no editor | Abre a função/procedure clicada para edição, se houver permissão |
| `F12` | Formata a seleção ou a instrução do cursor |
| Botão direito no editor | Menu de contexto: recortar/copiar/colar/selecionar tudo, desfazer/refazer, executar (F9), executar script (Shift+F9), formatar seleção/instrução/script e localizar |
| Botão direito na grade/texto | Menu de contexto do resultado (copiar célula/seleção/linhas, selecionar tudo, expandir) |
| `Ctrl+F` na árvore | Foca o filtro do grupo do nó (Columns em tabela/view aberta ou coluna; filtro de bancos no nó do banco) |
| Digitar na árvore | Não filtra nada; use o campo de filtro de bancos ou `Ctrl+F` no nó focado |
| `Ctrl+F` / `Ctrl+H` no editor | Busca / busca com substituição |
| `Ctrl+C` na grade | Copia o valor da célula ativa |
| `↑` `↓` `←` `→` na grade | Navega entre células |
| `Home` / `End` na grade | Primeira / última coluna da linha |
| `Ctrl+Home` / `Ctrl+End` na grade | Primeira / última célula do resultado |
| `PageUp` / `PageDown` na grade | Pula uma tela de linhas |
| `Tab` / `Shift+Tab` na grade | Próxima / célula anterior; após a última célula cria uma nova linha no modo edição |
| `↓` na última linha | Cria uma nova linha no fim e foca a mesma coluna (tabela editável) |
| `Enter` / `F2` na grade | Edita a célula (tabela editável) |
| `Tab` no editor | Aceita a sugestão do autocomplete (se aberto); senão indenta no início da linha ou com seleção ativa |
| `Shift+Tab` no editor | Remove recuo no início da linha ou com seleção ativa |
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

## Autocomplete do editor

O editor completa campos e tabelas enquanto digita:

- **campos sem qualificador** em `SELECT`, `WHERE`, `ORDER BY`, `SET` etc.
  usando as tabelas do `FROM`/`JOIN` da instrução atual — inclusive quando o
  cursor está depois de `SELECT ` antes de o `FROM` ser digitado (aí sugere
  campos de todo o schema);
- `alias.`, `tabela.` e `banco.tabela.` resolvem colunas sem diferenciar
  maiúsculas/minúsculas, inclusive aliases de `db.tabela` e tabelas de
  subconsultas;
- **tabelas** aparecem depois de `FROM`, `JOIN`, `UPDATE`, `INSERT INTO` e
  depois de `banco.`;
- procedures/functions (`CALL`, chamadas) e palavras-chave continuam vindo das
  fontes próprias; strings e comentários não disparam sugestões.
- com o popup aberto, **Enter** ou **Tab** aceitam a sugestão destacada; o
  `Tab` no editor só indenta quando há seleção ou o cursor está no início da
  linha.

## Editor em tela cheia

No **rodapé do editor**, o botão de expandir (ícone de cantos, alinhado à
direita) coloca o editor sobre toda a janela, escondendo temporariamente a barra
superior, a barra lateral e a grade de resultados. O editor continua o mesmo:
texto, cursor, seleção e histórico de undo são preservados. Use o botão de
restaurar (o mesmo ícone, agora de minimizar) para voltar à divisão
editor/grade. **Duplo clique no espaço vazio do rodapé** (fora dos botões) faz
o mesmo, sem precisar acertar o ícone.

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
ficam separados por uma linha em branco. Ao formatar uma instrução que já tem
linhas em branco antes dela, essas quebras são preservadas; se duas instruções
terminadas em `;` estiverem na mesma linha, o `F12` quebra a linha entre elas.

No editor, `Tab` aceita a sugestão do autocomplete quando o popup está aberto
(como `Enter`) e indenta a linha/bloco em 4 espaços somente quando há seleção
ativa ou o cursor está no início da linha (inclusive dentro dos espaços ou
tabulações iniciais). No meio da linha sem seleção, `Tab` não altera o texto.
`Shift+Tab` remove recuo sob a mesma regra.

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
- **nada de quebra dentro de parênteses** (parâmetros de função e listas
  `IN (...)` ficam intactos) — exceção do `CREATE TABLE`, cuja lista de
  colunas/chaves quebra uma por linha, com parâmetros de tipo colados
  (`INT(8)`, `DOUBLE(10,2)`);
- palavras-chave e funções conhecidas em maiúsculas; strings, crases e
  comentários preservados.

## Progresso da execução em lote

Enquanto um lote com várias instruções está rodando (Shift+F9/script, F8 com
várias instruções ou script seguro com DDL), aparece na área de resultados um
painel de progresso ao vivo:

- instrução atual (`Executando 2 de 5`), quantas já foram executadas, quantas
  tiveram sucesso e quantas falharam;
- **Total** decorrido da execução, atualizado continuamente;
- prévia em uma linha do script atual e o tempo dele (contando enquanto roda);
- histórico rotativo com as **2 últimas instruções concluídas**, cada uma com
  tempo individual e marca de sucesso/falha.

Ao terminar, o painel sai e o relatório final mostra o **tempo total** junto ao
resumo de falhas (quando houver) e ao estado sem retorno da grade e do modo
texto. O progresso usa o token da execução da aba, então resultados e
eventos atrasados de uma execução cancelada/substituída são descartados.

## Execução segura de scripts .sql

Abrir um `.sql` (rodapé do editor) segue a regra do favorito: reutiliza a aba
de consulta vazia ou abre nova aba, sem perguntar. Arrastar arquivos `.sql`
para dentro da janela também abre aba(s), com overlay durante o arraste. Os
diálogos nativos de abrir/salvar/importar são **modais à janela ativa** e
serializados: cliques repetidos enquanto um deles está aberto não abrem outra
janela do sistema.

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

## Gerenciador de usuários

O botão de **usuários** da barra superior (com uma conexão aberta) abre o
**Gerenciador de usuários**: escolha a conta em `usuario@host` ou crie uma nova,
edite nome/host/senha/plugin e os limites de recursos (`0` = sem limite), e
conceda ou revogue privilégios na árvore à esquerda + painel à direita:

- **Privilégios globais** (`*.*`): catálogo lido do servidor (`SHOW PRIVILEGES`),
  incluindo dinâmicos do MySQL 8 e novos do MariaDB 11 — `GRANT OPTION` incluso,
  sem `USAGE`/`PROXY`;
- **Privilégios por objeto**: banco (`db.*`), tabela/view (`db.tabela`),
  **coluna** (`SELECT`, `INSERT`, `UPDATE`, `REFERENCES`), procedimento e função
  (`EXECUTE`, `ALTER ROUTINE`, `GRANT OPTION`, …), cada qual com suas permissões
  específicas;
- **Mostrar apenas objetos com privilégios** filtra a árvore; **Salvar
  alterações** envia só os `GRANT`/`REVOKE` necessários e **Cancelar alterações**
  descarta o que não foi salvo. Triggers/eventos usam `TRIGGER`/`EVENT` no banco
  ou global (não há privilégio por objeto). Mais detalhes e a lista completa de
  privilégios por nível em [Gerenciador de usuários](gerenciador-usuarios.md).

## Diagnóstico e manutenção do banco

Pelo menu de contexto do **banco** → **Diagnosticar banco…** ou da **tabela**
→ **Diagnosticar tabela…** (já filtrado e com `CHECK` automático nela), abre o
modal de diagnóstico:

- **Ao abrir** são lidos `SHOW TABLE STATUS` e `information_schema`: engine,
  linhas (aproximadas em engines transacionais), tamanho, chave primária,
  comentário de crash e fragmentação. A tabela já aparece com o estado
  **Erro** (marcada como crashed/corrompida), **Aviso** (engine não
  transacional, sem PK, fragmentação ou resultado de `CHECK`) ou **Não
  verificada**.
- **Verificar todas** ou **Verificar** as selecionadas executa `CHECK TABLE`
  na profundidade escolhida: **Rápido** (`QUICK`), **Padrão** (`MEDIUM`) ou
  **Completo** (`EXTENDED`). O resultado do servidor é interpretado em achados
  (corrupção/erro/aviso) e a linha mostra a profundidade verificada.
- **Analisar**, **Otimizar** e **Reparar** abrem uma confirmação com o SQL que
  será executado e os riscos de cada ação. Em **Reparar** há o modo
  **Rápido** (`QUICK`), **Completo** (`EXTENDED`, padrão) ou `USE_FRM` (só
  MyISAM, último recurso). Em conexão marcada como **produção** é preciso
  confirmar o aviso; em schemas do sistema apenas a verificação é permitida.
- **Reparar** só é habilitado para MyISAM, Aria, CSV e ARCHIVE (ou quando o
  engine está desconhecido por causa da corrupção). InnoDB e outros engines
  transacionais não têm reparo SQL: o diálogo explica e orienta restaurar um
  backup ou usar `innodb_force_recovery`; a frase de orientação aparece na
  própria linha problemática.
- As ações rodam numa conexão dedicada, tabela por tabela, mostrando o
  progresso (`Verificando tabela X (1/4)…`) com **Cancelar** (via `KILL QUERY`
  na conexão auxiliar). Depois de `REPAIR`, a tabela é conferida novamente. A
  saída bruta do servidor aparece abaixo da lista e o **Copiar relatório** leva
  o resumo, os problemas e as mensagens para a área de transferência.
- Os filtros permitem buscar por nome e por estado (Todas, Erros, Avisos, OK,
  Não verificadas); o cabeçalho seleciona todas as visíveis.
- Clique nos títulos **Tabela**, **Engine**, **Linhas**, **Tamanho**, **Estado**
  ou **Problemas** para ordenar: o primeiro clique ordena em ascendente, o
  segundo inverte para descendente e o terceiro remove a ordenação. Uma seta ao
  lado do título indica a coluna/direção ativa. Valores vazios (engine/linhas
  nulos) ficam no fim nos dois sentidos; em Estado e Problemas o ascendente
  coloca primeiro os erros, depois avisos e por último o que está OK/pendente.

## FLUSH do servidor

O botão de borracha na barra superior (com uma conexão aberta) ou o item
**FLUSH do servidor…** no menu de contexto do banco abrem a ferramenta
**FLUSH do servidor**:

- **Opções** — marque uma ou mais das opções de logs, privilégios, caches,
  contadores, replicação e estatísticas do MariaDB; `LOCAL` evita gravar no
  binlog quando o comando permite. O que não existe no servidor conectado
  aparece desabilitado com a indicação de compatibilidade (ex.: `HOSTS` some no
  MySQL 8.4; `SSL` e estatísticas são do MariaDB). As opções
  `QUERY_RESPONSE_TIME*` ficam desabilitadas quando o plugin
  `query_response_time` não está instalado, com a dica
  `INSTALL SONAME 'query_response_time'`. Campos aparecem para o canal de
  `RELAY LOGS`, os IDs de domínio GTID e o escopo de `STATUS` (MariaDB 11.5+).
- **Tabelas** — escolha o banco e o modo: `FLUSH TABLES` de todas ou das
  selecionadas, `WITH READ LOCK` (todas ou selecionadas), `FOR EXPORT` ou
  `WITH READ LOCK AND DISABLE CHECKPOINT` (MariaDB). A lista tem busca,
  seleção das visíveis e contador.
- **Prévia e execução** — o painel direito mostra o SQL final, os efeitos
  esperados e um botão para copiar; **Executar FLUSH** pede confirmação com o
  SQL (e exige marcar a confirmação em conexão de produção). O comando roda
  numa conexão dedicada, pode ser cancelado e mostra as mensagens do servidor.
- **Trava ativa** — quando o modo escolhido adquire trava, ela fica numa
  conexão dedicada até você clicar em **UNLOCK TABLES**, fechar a janela ou
  perder a conexão. Enquanto durar, a janela exibe um aviso com o comando ativo.

Mais detalhes e a lista de opções por servidor em
[FLUSH do servidor](flush-servidor.md).

## Lista de processos

O botão de **atividade** na barra superior (com uma conexão aberta) abre a
**Lista de processos**, carregada com `SHOW FULL PROCESSLIST`:

- A tabela mostra Id, Usuário, Host, Banco, Comando, Tempo, Estado,
  Progresso (se o servidor devolver, como no MariaDB) e Info (SQL completo no
  detalhe). O processo da sessão principal desta conexão ganha um ponto da marca.
- **Filtro** busca por id, usuário, host, banco, comando, estado ou SQL;
  **Ocultar Sleep** remove conexões ociosas; **Atualizar a cada 2 s** mantém a
  lista viva; o botão de recarregar força uma leitura agora.
- Clique num processo para selecioná-lo. O rodapé exibe o SQL completo e os
  botões **KILL QUERY** (`KILL QUERY <id>`, interrompe a instrução atual e a
  conexão continua) e **KILL** (`KILL <id>`, encerra a conexão e o cliente
  precisa reconectar).
- Cada ação pede confirmação com o processo e o SQL que será executado; em
  conexão de produção é preciso marcar a ciência. O `KILL` roda numa conexão
  dedicada, mostra as mensagens do servidor e recarrega a lista em seguida.
- Sem privilégio `PROCESS`, o servidor devolve apenas os processos do próprio
  usuário; o erro de permissão do `KILL` aparece na barra de erro da janela.

## Edição inline de ENUM/SET

Na edição inline da grade (chave primária presente, coluna da tabela no
resultado), células de colunas **ENUM** e **SET** não abrem o input de texto:
elas abrem um **dropdown com as opções declaradas** na coluna (lidas de
`COLUMN_TYPE`), com busca que ignora acento e caixa, setas ↑/↓, Enter/Esc e
posicionamento em portal (sem `<select>` nativo).

- **ENUM**: a opção atual aparece marcada; Enter/clique escolhe e já confirma a
  célula; **NULL** aparece como opção quando a coluna permite NULL; Esc ou
  clique fora cancelam sem alterar. Digitar uma letra direto na célula abre o
  menu já filtrando por ela (F2/Enter/duplo clique abre com tudo e destaca o
  valor atual).
- **SET**: os membros são checkboxes; Enter alterna o item destacado, **Aplicar**
  (ou Ctrl+Enter, Tab ou clique fora) confirma, e Esc descarta. Os membros são
  gravados na ordem de declaração da coluna; `NULL` fica disponível quando a
  coluna aceita NULL e o conjunto vazio aparece como `(vazio)`.
- **Tab/Shift+Tab** confirmam o valor e levam o foco à célula vizinha; o valor
  continua pendente até **Salvar alterações** (com a prévia de lotes de mais de
  uma linha, como nas demais edições).
- O dropdown lê os valores do `COLUMN_TYPE` (`shared/opcoes-enum.ts`), tratando
  vírgula, parênteses, aspas e barras dentro dos nomes.

## Backup e exportação

**Banco de dados** → menu de contexto → **Backup/Export → Backup Database As SQL
Dump…**. O diálogo permite:

- modo **somente estrutura**, **somente dados** ou **estrutura + dados**;
- seleção **por objeto** (tabelas, views, procedures, funções, triggers e
  eventos), com **filtro**, marcar/desmarcar todos os visíveis e checkbox por
  grupo;
- **usar banco de dados** (`USE` e nomes qualificados `banco.tabela`; desmarcada,
  o arquivo não inclui `USE` nem o nome do banco nos objetos e pode ser
  restaurado em qualquer banco), `DROP ... IF EXISTS`, `FOREIGN_KEY_CHECKS=0`,
  ignorar `DEFINER`, BLOB em HEX e versão do servidor no cabeçalho; `CREATE
  DATABASE` não é incluído;
- INSERT **linha a linha** ou **em lote** (500 linhas / ~1 MB);
- `SET GLOBAL max_allowed_packet` no início do dump (valor em MB, com restauração
  do valor antigo no fim) para reduzir falhas na reimportação;
- progresso por objeto/linhas e **cancelamento**.

O dump usa streaming das tabelas, grava em arquivo temporário e renomeia só no
fim. Rotinas, triggers e eventos usam `DELIMITER`; tabelas, procedures, funções
e eventos entram primeiro, depois as views, e os triggers por último (depois
dos dados, para não dispararem no restore). O banco de destino é escolhido no
diálogo nativo.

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
  uma coluna nova começa em branco e trocar o tipo limpa o parâmetro (o campo
  default mostra `NULL` como dica). O seletor de tipo é pesquisável (digite
  para filtrar a lista), e o
  parâmetro do tipo usa um editor próprio: `ENUM`/`SET` têm uma janela de
  valores (adicionar, substituir, remover, subir/descer e OK/Cancelar),
  `DECIMAL` separa precisão e escala, `CHAR`/`VARCHAR`/`BINARY`/`VARBINARY`
  pedem o tamanho, `BIT` os bits (1–64), `TIME`/`DATETIME`/`TIMESTAMP` os
  segundos fracionários (0–6) e `FLOAT`/`DOUBLE` precisão e escala;
- **Índices** — nome, UNIQUE e partes do índice: coluna (com **prefixo**
  opcional em caracteres, ex.: `texto(100)`) ou **expressão** (ex.:
  `lower(email)`);
- **Chaves estrangeiras** — colunas, tabela/colunas referenciadas e ações;
- **Opções** — engine, charset, collation e comentário;
- **SQL** — o DDL gerado, com cópia.

Prefixo serve para indexar colunas `TEXT`/`BLOB` (que exigem tamanho) e para
economizar espaço em `VARCHAR` longos; só vale em colunas de texto/binário.
Índice por expressão usa a sintaxe `((expr))` do **MySQL 8.0.13+**; no MariaDB
o designer bloqueia e orienta a criar uma coluna gerada (`AS (expressão)`) e
indexar a coluna.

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
diálogo para escolher um arquivo `.sql` e a conexão de destino. Dumps grandes
devem ser importados por aqui (streaming); abrir no editor arquivos acima de
5 MB mostra um aviso com **Cancelar** e **Abrir mesmo assim**. O banco inicial é
opcional — use quando o script não tiver `USE`/`CREATE DATABASE`; se o script
tiver `USE` de um banco inexistente, ele é criado automaticamente.

- Leitura em streaming, comando por comando, com **progresso** e **cancelar**.
- Suporta `DELIMITER` (procedures, funções, triggers, eventos), strings,
  comentários e `/*! ... */`.
- Opção **parar no primeiro erro**; desmarcada, continua e lista os erros em
  uma área com rolagem própria, mantendo visíveis os dados do arquivo, os
  botões **Cancelar** e **Importar**.
- Ao concluir, a árvore da base de destino é atualizada.

A barra superior ganhou também **criar banco**, **backup** e **copiar banco**
para a conexão/banco ativo.

Executar `USE nome_do_banco` no editor troca o banco da conexão: a árvore passa
a destacar a base, o rodapé mostra o novo banco e as próximas consultas da aba
já rodam nele (não é preciso mudar o seletor na mão). A troca só acontece se o
banco estiver na lista exibida do perfil e a conexão não estiver travada pelo
debug.

## Importar CSV/TSV

**Importar → CSV/TSV file…** insere as linhas de um arquivo de texto numa
tabela nova ou existente.

- O **separador** é detectado na primeira linha (`,` `;` tab `|`) e pode ser
  trocado; **UTF-8** ou **Latin-1/Windows-1252**.
- **Primeira linha é cabeçalho** define os nomes das colunas (com heurística
  inicial); **Vazio = NULL** converte campos vazios em `NULL`.
- Tabela nova: **Inferir tipos** escolhe `BIGINT`, `DOUBLE`, `DATE`,
  `DATETIME`, `VARCHAR(n)` ou `TEXT` pela amostra (datas `dd/mm/aaaa` também
  são reconhecidas); desmarcado, tudo vira `TEXT`.
- Tabela existente: as colunas são casadas **pelo nome do cabeçalho** (sem
  diferenciar maiúsculas); a tabela precisa ter a **mesma quantidade de colunas**
  do arquivo e todo cabeçalho precisa existir nela — caso contrário a importação
  falha. **Limpar tabela antes (TRUNCATE)** esvazia o destino.
- Para criar a tabela, use **Criar tabela** (marcado por padrão quando o destino
  ainda não existe).
- A prévia mostra as primeiras linhas, o separador detectado e a quantidade de
  colunas. A importação roda em lote, com progresso por linhas/bytes, ETA e
  **cancelar**; **Parar no primeiro erro** interrompe na primeira linha
  recusada — desmarcado, as linhas boas entram e as ruins vão para a lista de
  erros.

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

Com a aba de histórico ativa, `Ctrl+F` abre o painel flutuante de localização
(estilo find do editor, sem substituição): campo com contador `atual/total`,
anterior/próxima por botões ou `Enter`/`Shift+Enter`, trechos destacados em
SQL/comandos, erro e avisos, e rolagem até a ocorrência — a lista não é filtrada.

## Múltiplos resultados

Quando a seleção (ou o script) tem mais de uma instrução que devolve linhas, a
área de resultados abre uma **aba por conjunto** — `Result 1`, `Result 2`, … —
com a contagem de linhas e o tempo total da execução. Cada aba tem sua própria
grade, ordenação, seleção e exportação. O padrão é abrir o primeiro resultado.

Grades de múltiplos resultados ficam **somente leitura** (a edição inline
depende de uma única tabela/chave primária). O campo **Rows** e o reload
reexecutam o script inteiro e mantêm a aba ativa quando a quantidade de
resultados continua a mesma. Um `CALL` que devolve vários result sets também
ganha uma aba por conjunto.

## SQL que gerou o resultado

A barra da grade mostra **`L<n>`** — a linha do editor onde o SQL começa — e
uma prévia da instrução que originou aquele resultado, com quebras de linha
trocadas por espaço. Com vários resultados, cada aba usa a **sua própria
instrução** como origem, não o começo da seleção. O texto é cortado quando não
cabe, mas o tooltip traz o SQL completo e a linha. **Duplo clique** na prévia
seleciona a instrução correspondente no editor (quando ela ainda está no mesmo
lugar; o intervalo é guardado no momento da execução). Mover o cursor depois de
executar não muda a indicação. Ao lado de **`L<n>`**, o botão de **reload**
reexecuta o SQL executado, mantendo a linha/origem e o modo de edição.

## Árvore de objetos

O objeto clicado fica destacado e define o **escopo do filtro**:

- banco aberto → o campo **Filtrar objetos…** entre o nome do banco e os grupos
  filtra de uma vez **Tables**, **Views**, **Procedures**, **Functions**,
  **Triggers** e **Events** pelo nome, com contador `visíveis/total`; os grupos
  que têm correspondências são expandidos automaticamente;
- grupo **Tables** clicado → o campo já filtra as tabelas daquele banco, sem
  precisar selecionar uma tabela antes;
- dentro de **Views**, **Procedures**, **Functions**, **Triggers** e **Events**
  há um campo de busca próprio para filtrar os objetos do grupo, com contador
  `visíveis/total` e limpeza pelo X ou `Esc`; ele combina com o filtro do banco;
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
(`TABLE_ROWS`) e só são consultados quando **Tables** é aberto —
antes disso não há consulta e nenhum trabalho extra. Em InnoDB o número é
estimativa e aparece com o prefixo `≈` (com tooltip explicativo); clicar nele
roda o `COUNT(*)` exato da tabela. MyISAM/MEMORY são exatos e ficam sem o `≈`. Enquanto cada parte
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

## Conexão de produção (proteção)

O formulário tem a marca **Conexão de produção** (`perfil.producao`), além da
cor livre da aba. Nela, as abas de script mostram uma faixa de alerta no topo
com o nome da conexão e a lista de conexões ganha o selo `PROD`. Instruções
destrutivas (TRUNCATE/DROP/DELETE/UPDATE sem WHERE/ALTER com DROP, ignorando
strings e comentários) só executam após confirmação: por execução — linha a
linha pergunta a cada destrutiva; seleção/script pergunta uma vez, listando
as destrutivas do lote. A detecção entende scripts com `DELIMITER`, comentários
executáveis (`/*!...*/`/`/*M!...*/`) e transações iniciadas por `BEGIN;`/`BEGIN
WORK;`. A recarga automática após edição inline não passa pela confirmação. O
aviso pré-debug também dispara em conexão de produção, mesmo em loopback.

## TLS/SSL do MySQL

A seção **SSL/TLS** do formulário de conexão decide como o tráfego com o
servidor é criptografado e **verificado**. Os modos:

| Modo | O que faz |
|---|---|
| **Desligado** | Conexão sem TLS. |
| **Preferir TLS** | Tenta TLS e cai para conexão sem TLS se o servidor não oferecer. **Não verifica** o certificado (como `sslmode=prefer`). |
| **Exigir TLS** | Criptografa, mas **aceita qualquer certificado** — é o comportamento do antigo checkbox. Use só quando não houver CA disponível. |
| **Exigir e verificar CA** | Valida a cadeia do certificado. Sem arquivo de CA, usa os certificados do sistema. Protege contra servidor impostor, mas não confere o nome. |
| **Exigir e verificar identidade** | Valida a cadeia **e** o nome do servidor. É o modo recomendado. |

Campos:

- **Certificado da CA (PEM)** — a CA que assinou o certificado do servidor. É
  o `global-bundle.pem` da AWS, o bundle do Azure/Google, ou a CA interna da
  empresa. Fica guardado no perfil (e no backup `.ohmysql`).
- **Nome do servidor (SNI)** — o nome que está no certificado. Necessário
  quando o host da conexão é um **IP** ou passa por **túnel SSH**: o app fala
  com `127.0.0.1`, mas o certificado é de `db.cliente.com`.
- **Certificado do cliente** e **Chave do cliente** (opcional) — habilitam
  **mTLS** para servidores com `CREATE USER ... REQUIRE X509`. A chave e a
  senha dela ficam **cifradas no cofre do sistema**, como a chave SSH.
- **Testar TLS** — abre uma conexão de teste com o perfil atual e mostra o que
  foi negociado: versão (`TLSv1.3`), cifra, sujeito/emissor do certificado e
  validade. Se o modo for `Desligado`, avisa que a conexão não usou TLS.

### Receitas

- **Amazon RDS/Aurora**: baixe o `global-bundle.pem`, modo **Exigir e verificar
  identidade**, CA = o bundle baixado. O host da conexão é o endpoint do RDS,
  então não precisa de nome do servidor.
- **Banco atrás de túnel SSH**: modo **Exigir e verificar identidade**, CA do
  provedor/empresa e **Nome do servidor** = o nome do certificado
  (`db.cliente.com`).
- **CA interna + mTLS**: CA interna + certificado/chave do cliente; a
  passphrase da chave é pedida no próprio formulário.
- **Servidor de teste com certificado self-signed**: **Exigir TLS** (sem
  verificação) ou **Exigir e verificar CA** usando o próprio certificado do
  servidor como CA.

### Do lado do servidor

Para conferir que a sessão está criptografada: `SHOW STATUS LIKE 'Ssl_%'`
(`Ssl_version`/`Ssl_cipher` preenchidos). Para exigir TLS de todos os clientes,
`require_secure_transport=ON`; para exigir certificado de cliente,
`CREATE USER ... REQUIRE X509`.

### Erros comuns

- Contas novas do MySQL 8 com `caching_sha2_password` conectam mesmo sem TLS
  porque o app pede a chave RSA pública do servidor (`allowPublicKeyRetrieval`)
  quando necessário; em servidores que exigem TLS por política, configure o
  modo TLS normalmente.
- `self signed certificate in certificate chain` — falta a CA no perfil.
- `Hostname/IP does not match certificate's altnames` — o nome do certificado
  não bate com o host; preencha **Nome do servidor**.
- `Access denied ... using password: YES` com `REQUIRE X509` — falta o
  certificado/chave do cliente.
- `A conexão não usou TLS` no **Testar TLS** — o modo está desligado ou o
  servidor não oferece TLS.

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

### Chave do host (known_hosts)

Na primeira conexão com um servidor SSH desconhecido, o app mostra o **tipo da
chave** e o **fingerprint SHA-256** e pergunta:

- **Confiar e salvar** — grava a chave em `~/.ssh/known_hosts` (o mesmo arquivo
  do `ssh` e do `git`) e conecta;
- **Confiar só nesta sessão** — conecta sem gravar; a pergunta volta na próxima
  abertura do app;
- **Cancelar** — não conecta.

Se a chave apresentada for **diferente** da salva, a conexão é **recusada** com
o fingerprint atual e o salvo (possível reinstalação ou ataque
man-in-the-middle). Se a mudança for legítima, remova a entrada antiga do
`known_hosts` e conecte de novo. Entradas `@revoked` também são recusadas;
`@cert-authority` é ignorado (o app não valida certificado de host).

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

O app envia um **keepalive** periódico às conexões MySQL (ajustado pelo
`wait_timeout` do servidor) para conexões ociosas não serem encerradas pelo
banco enquanto você continua usando outras abas, inclusive por túnel SSH.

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

O menu de contexto da **aba da conexão** também abre o **terminal do sistema**
já logado por SSH (**Abrir SSH no terminal**) ou copia o comando equivalente
(**Copiar comando SSH**), sem precisar de um túnel ativo — a ação usa o perfil
salvo e funciona inclusive com a sessão fechada.

O dock de **túneis ativos** à direita tem um campo **Filtrar túneis…** que busca
por nome da conexão, host, porta, tipo (`-L`/`-R`) e destino; o contador mostra
visíveis/total durante o filtro.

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
favoritos, com filtro por título, observações ou SQL. O botão de **lista** no
cabeçalho alterna o **modo compacto** (uma linha por favorito: chip da pasta
com a cor, título, prévia do SQL e **Load**, sem observações nem seletor de
pasta); a escolha fica salva. O mesmo alternador existe na lista de
**Conexões** (chip da pasta com a cor, nome, selos, usuário@host:banco e
descrição com largura limitada em uma linha).

As pastas de favoritos também têm **cor**: o `+` da sidebar abre o nome e o
seletor de cor (paleta, cores personalizadas, Hex/Mixer), e o lápis no hover
edita nome e cor. A cor acompanha o ícone na sidebar, no chip do modo compacto
e no seletor de pasta do modo confortável.

Na lista, o botão **Load** (ou duplo clique na linha) carrega o script sem
perguntar o destino: reutiliza a aba de consulta ativa **somente se estiver
vazia**; ocupada ou de histórico, abre uma **nova aba** — o script em andamento
nunca é sobrescrito. Além de carregar, é possível excluir. Os favoritos ficam em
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

Em **Configurações → Backup** há **Export backup** e **Import backup**, mais o
**backup automático**: ligado, o app salva um backup na pasta escolhida
**toda vez que fecha** (mantém a quantidade de cópias definida na tela,
padrão 30), com a
senha guardada neste computador — ou **sem senha** quando nenhuma é definida,
sempre com o aviso de que qualquer pessoa com acesso à pasta consegue ler as
senhas do backup. A tela mostra a última execução (ou o erro) e o botão
**Fazer backup agora** gera uma cópia na hora; a exportação manual também
aceita ficar sem senha, com a mesma confirmação:

- o backup é um único arquivo `.ohmysql`;
- inclui conexões (hosts, usuários, senhas, chaves SSH e pastas com cores),
  favoritos e pastas, workspace, configurações (incluindo as cores
  personalizadas) e temas importados;
- o conteúdo é comprimido e cifrado com **AES-256-GCM**, usando uma chave
  derivada da sua **passphrase** (`scrypt`); sem a passphrase o arquivo não pode
  ser aberto — exceto o backup **sem senha** (`kdf: none`, só gzip), que
  qualquer pessoa com o arquivo consegue abrir e por isso pede confirmação;
- na importação, os dados substituem os atuais e cada segredo é re-cifrado com o
  `safeStorage` da máquina de destino; a confirmação avisa e o app **reinicia
  automaticamente** ao concluir (não dá para seguir editando na sessão antiga).
  Antes de substituir, o app salva automaticamente o estado atual (em
  `pre-restauracao` dentro dos dados do app, mantendo só o mais recente):
  se você restaurar o arquivo errado, **Voltar ao estado anterior** — na tela
  de conclusão ou em **Configurações → Backup** — restaura esse estado na
  hora; feita a volta, esse aviso sai da tela (o snapshot é consumido).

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
| Base de dados | Selecionar banco, nova consulta, atualizar, **Diagnosticar banco…**, **criar** tabela, view, procedimento, função, trigger ou evento e **Nova tabela (designer)** |
| Grupo (Tabelas, Views, Procedimentos…) | **Criar** o objeto daquele grupo e atualizar |
| Tabela | Ver dados, **designer da tabela**, **Diagnosticar tabela…**, ver definição, copiar nome, **excluir objeto** |
| Índice | Criar, editar, gerenciar índices, copiar nome, **excluir índice** |
| View | Ver dados, ver definição, **editar**, copiar nome, **excluir objeto** |
| Procedimento, função, trigger, evento | Ver definição, **editar**, **Trace routine**, copiar nome, **excluir objeto** |

O menu alinha os atalhos à direita (`Enter` para dados/definição, `F6` para
editar, `Ctrl+C` para copiar o nome e `Del` para excluir). A exclusão abre o
diálogo **Excluir permanentemente**, que mostra o comando SQL, avisa que a ação
não pode ser desfeita e exige digitar o nome do objeto antes de habilitar o
botão. Tabelas perdem estrutura, linhas, índices e triggers; views e rotinas
deixam de existir para quem as referencia. Objetos em schemas do sistema
(`mysql`, `sys`, `information_schema`, `performance_schema`) não podem ser
excluídos pela árvore.

Os itens de criação abrem uma aba com o DDL de partida já preenchido para a base
selecionada (`CREATE TABLE`, `CREATE VIEW`, `CREATE PROCEDURE`, `CREATE FUNCTION`,
`CREATE TRIGGER`, `CREATE EVENT`), pronto para ajustar e executar.

**Editar** abre uma aba com o código atual do objeto e o caminho de volta:
`DROP ... IF EXISTS` seguido do `CREATE` armazenado pelo servidor (para views,
`CREATE OR REPLACE` sem o `DROP`). Basta ajustar o corpo e executar.

**Trace routine** abre o debugger da rotina. Procedures e events pausam.
Logpoints gravam a mensagem na timeline sem pausar e aceitam `{variavel}`.
O debug suprime o binlog **só na sessão** das conexões do debug/engine: o
metadata (`ohmy_dbg`), a cópia temporária e o restore não são replicados; as
conexões normais do cliente continuam logando. O badge **Session binlog off**
confirma; sem `SUPER`/`SYSTEM_VARIABLES_ADMIN`, a janela avisa que o metadata
pode replicar. No modo **Não fazer ROLLBACK**, as alterações mantidas também
ficam fora do binlog (a janela avisa).
A pilha copia o stack trace ou exporta JSON. Em **Breakpoints → Black box**, uma
rotina por linha (`banco.rotina`, `banco.*` ou `rotina`) faz o F7 executar a
chamada inteira, sem abrir o frame do callee. Na timeline, clicar em um evento
abre o snapshot daquele instante no **Locals** (selo **Historical**), com setas
para navegar e **Back to current** para voltar; é inspeção, não rewind — mas há
**replay** por reexecução (restaura parâmetros/locais do snapshot e pausa na
N-ésima ocorrência; efeitos não determinísticos podem divergir). Pausado, o
botão **Edit code** no cabeçalho do código edita o fonte num modal dentro da
janela e reinicia do início com os parâmetros atuais; a definição original do
servidor é a restaurada ao encerrar.
Enquanto a sessão está pausada, a linha atual fica destacada no editor principal
se a aba da rotina estiver ativa. Functions e triggers podem ser depurados passo
a passo marcando **Debug as
procedure (step by step)** no painel de parâmetros: o corpo é convertido em uma
procedure temporária, sem alterar o original. Em um trigger, cada `NEW.col`/
`OLD.col` usado no corpo vira um parâmetro de entrada com o tipo da coluna;
preencha os valores em **Parâmetros** antes de iniciar. Sem a conversão,
functions/triggers rodam em modo trace (sem pausa). A aba **Cobertura** mostra o que já foi executado, os hits e o tempo aproximado
por instrução, além das linhas que ainda não passaram. A linha pausada mostra
valores inline (`variável = valor`) das variáveis usadas nela; o botão
**Inline** alterna. O ícone de lupa em uma variável, expressão ou célula abre o
inspetor com texto completo, JSON formatado e dump hex/cópia. A **janela
imediata** registra cada expressão com o resultado ou erro e permite reutilizar,
inspecionar e limpar o console; várias expressões podem ser enviadas de uma vez
(uma por linha ou separadas por `;`), parando no primeiro erro. Na aba **Saída**,
cada result set pode ser copiado/exportado e dois resultados podem ser
comparados com diferenças destacadas. A janela, os atalhos
F7–F10 e o step into sob demanda estão em [debugger-ui.md](debugger-ui.md).

### Debug de triggers: trace e mock

Um trigger pode ser depurado de duas formas, escolhidas na janela de debug:

**Trace (disparo real)** — é o modo padrão, com a opção **Depurar como
procedure (passo a passo)** desmarcada:

1. Abra o trigger na árvore e use **Depurar rotina** (Trace routine) ou F6 →
   botão de bug.
2. No painel **Parâmetros**, preencha o **SQL de teste** que dispara o trigger
   (por exemplo, `INSERT INTO tabela (coluna) VALUES ('valor');`).
3. Inicie. O trigger executa de verdade, mas **não pausa**: a aba **Trace**
   mostra os eventos, hits de breakpoint, logpoints, erros e linhas afetadas.
   Condições de breakpoint e Evaluate não são avaliados nesse modo.
4. A transação é revertida por padrão (a menos que **Não fazer ROLLBACK no
   final** esteja marcado). Use um banco de teste: DDL, `TRUNCATE` e `COMMIT`
   não são desfeitos pelo rollback.

**Mock (Debug as procedure)** — marque **Depurar como procedure (passo a
passo)**:

1. O corpo do trigger vira uma procedure temporária; cada `NEW.col`/`OLD.col`
   usado no corpo aparece em **Parâmetros** com o tipo da coluna.
2. No campo **Preencher a partir do DML**, cole o comando que dispara o
   trigger:
   - **INSERT**: `INSERT INTO produto (preco) VALUES (150);` — preenche
     `NEW.*` com literais e defaults das colunas ausentes.
   - **UPDATE**: `UPDATE produto SET preco = 150 WHERE id = 1;` — o WHERE
     escolhe a linha; `OLD.*` vem da linha atual e `NEW.*` do SET (as
     expressões são avaliadas pelo MySQL).
   - **DELETE**: `DELETE FROM produto WHERE id = 1;` — `OLD.*` vem da linha
     atual.
   O SQL **não é executado**. Em UPDATE/DELETE o WHERE é obrigatório; no
   INSERT use `(colunas) VALUES (...)` ou `SET` com uma única linha.
3. Ajuste o que faltar (por exemplo, `OLD.*` em triggers de UPDATE) e inicie: a
   sessão pausa e permite F7/F8/F9/F10, breakpoints (inclusive condicionais/hit
   count/logpoint), Locals, watches, Evaluate e edição de variável.
4. O trigger original **não é disparado nem alterado**. As atribuições a
   `NEW.col` mudam a variável local do mock; o valor resultante aparece em
   **Locals**. O corpo precisa usar `BEGIN...END`; SQL dinâmico dentro do
   trigger continua caixa-preta.

Use o **mock** para validar a lógica (condições, cálculos, laços) e o **trace**
para validar o disparo real, locks e efeitos na tabela. O mock roda com os
privilégios do usuário da conexão de debug, não necessariamente com o `DEFINER`
original do trigger.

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
- **Importa arquivos** `.json` (color theme), `.vsix` (extensão completa) e
  `.tmTheme` (TextMate/Sublime), com suporte a JSONC, `include` (herança entre
  temas) e cores com transparência (`#rrggbbaa`), que são achatadas sobre o
  fundo.
- Traduz o tema do VS Code/TextMate para a paleta da aplicação **e** para a
  sintaxe do editor: `colors`/`settings` globais (barra lateral, bordas,
  botões, seleção, fundo, texto) e `tokenColors`/`scope` (palavras-chave,
  strings, números, comentários, funções). No `.tmTheme`, escopos genéricos
  (`string`) cobrem os específicos (`string.quoted.double`).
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
- use o seletor de cor (o mesmo popover Hex/Mixer/conta-gotas das conexões) ou
  digite o hex (`#rgb`, `#rrggbb` ou `#rrggbbaa`); a cor aplicada pelo seletor
  entra na lista de cores personalizadas, que fica no `config.json` e vai no
  backup;
- **Restaurar a base** volta todas as cores; **Cancelar** desfaz a prévia;
- **Salvar tema** cria um tema `personalizado` em `temas.json`, seleciona-o e o
  coloca em **Custom** no seletor de temas.

Para editar um tema já salvo, clique no **lápis** ao lado dele no seletor de
temas (ou selecione-o e use **Criar tema**): o botão vira **Salvar alterações**
e grava no mesmo tema, sem criar versões. **Salvar como novo** cria uma cópia.
Temas personalizados podem ser removidos pela lixeira e vão junto no backup.

O `tipo` (claro/escuro) é deduzido da cor de fundo, então temas claros também
funcionam com botões e textos corretos.
