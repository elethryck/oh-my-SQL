# Recursos e diferenciais

## Comparação de linhas

Recurso pouco comum em clientes SQL: marque duas ou mais linhas na grade
(checkbox, `Ctrl` ou `Shift`) e clique em **Compare** no rodapé. O diálogo
compara **coluna a coluna** e destaca somente os campos com valores diferentes,
mostrando o valor de cada linha lado a lado. Funciona com **edições pendentes e
linhas novas** antes de salvar, e o **Copy** copia a seleção em TSV (com
cabeçalho e CRLF), pronta para Excel/Sheets. Bom para conferir o antes/depois de
um `UPDATE`, comparar registros parecidos ou descobrir exatamente qual campo
mudou.

## Debug de rotinas

> **Status:** o debugger faz parte do app desde a **0.76.0**. A **0.77.0**
> adicionou breakpoint de dados, watches de expressão e SQL dinâmico como
> caixa-preta; a **0.78.0** trouxe a depuração de functions como procedure
> temporária; a **0.79.0** consolida as cores personalizadas no `config.json`,
> o trigger como procedure, os result sets incrementais, o watch pelo painel
> Locals, os atalhos do debugger, o batching de eventos (engine v16), o
> **Edit code & restart**, o **replay** de evento da timeline (v17) e a
> tolerância a engine removido/perdido (v18).

O menu de contexto de procedures, functions, triggers e events na árvore tem
**Trace routine**; o botão de **bug** da barra superior depura o SQL da aba em
uma **cópia temporária**, sem alterar a rotina original. A janela de debug abre
separada e mantém o editor principal livre, com breakpoints, passo a passo,
pilha, watches, avaliação de expressões e timeline. Procedures e events pausam
normalmente. Functions e triggers podem ser depurados passo a passo com
**Debug as procedure (step by step)**: o corpo vira uma procedure temporária,
sem alterar o original. No trigger, cada `NEW.col`/`OLD.col` usado no corpo vira
um parâmetro de entrada com o tipo da coluna; o campo **Preencher a partir do
DML** aceita INSERT/UPDATE/DELETE. INSERT completa os `NEW.*` com literais e
defaults; UPDATE lê a linha atual pelo WHERE para `OLD.*` e avalia o SET para
`NEW.*`; DELETE preenche `OLD.*` com a linha atual. O SQL não é executado.
Sem a conversão, o disparo real de functions/triggers fica em **modo trace**
(registra eventos, hits e logpoints, sem pausar), por restrição do MySQL;
triggers pedem o DML que os dispara. No **F7 sobre um `CALL`**, o callee é
instrumentado na hora (step into sob demanda), com o frame dele na pilha; a
cadeia de chamadas não é preparada na abertura. Variáveis locais podem ser
**editadas** no frame pausado, o **Immediate window** mantém um console com a
expressão, o resultado e o erro de cada avaliação, além do histórico para
reutilizar; várias expressões podem ser enviadas por vez (linha/`;`), parando no
primeiro erro. Os erros mostram `errno`/`SQLSTATE` com a pilha. Logpoints aceitam
`{variavel}` e gravam o valor atual na timeline sem pausar. A pilha copia o
stack trace ou exporta JSON com frames, linha e erro. A lista **Black box**
(`banco.rotina`, `banco.*` ou `rotina`) faz o F7 pular chamadas como caixa-preta.
Com a sessão pausada, **Edit code** edita o fonte num modal na própria janela e
reinicia do início com os parâmetros atuais (locais voltam ao `DECLARE`;
triggers fora na v1; a definição original do servidor é a restaurada ao
encerrar). A timeline também tem **time travel de inspeção**: clicar num evento
mostra o snapshot daquele instante, com navegação e volta ao atual; e
**replay** por reexecução, que restaura parâmetros/locais do snapshot e pausa
na N-ésima ocorrência da instrução (efeitos não determinísticos podem divergir). O binlog é suprimido
por sessão nas conexões do debug/engine, sem tocar no binlog global do cliente.
A linha pausada
também fica destacada no editor principal quando a aba da rotina está ativa. O painel **Locals**
permite **breakpoint de dados** (pausa quando o valor da variável muda) e o
ícone de **olho** fixa/remove a variável dos watches; o painel **Watches**
continua aceitando variáveis ou expressões digitadas, reavaliadas a cada pausa.
Os result sets do `CALL` aparecem na aba **Saída** assim que chegam, inclusive
durante a pausa; cada um pode ser copiado como TSV ou exportado em CSV/JSON, e
dois resultados podem ser comparados com diferenças destacadas. A linha pausada
mostra os valores inline das variáveis usadas nela, e qualquer valor (variável,
watch, imediato ou célula da saída) abre um inspetor com texto completo, JSON
formatado e dump hex. A aba
**Cobertura** mostra linhas executadas/não executadas, hits e tempo aproximado
por instrução. `PREPARE`/`EXECUTE`/`DEALLOCATE` rodam como **caixa-preta**: os
checkpoints ficam ao redor, mas o SQL gerado em runtime não recebe breakpoints.

Detalhes da janela e do fluxo em [debugger-ui.md](debugger-ui.md); limitações e
roadmap em [debugger-limites-e-melhorias.md](debugger-limites-e-melhorias.md) e
[debugger-pendencias.md](debugger-pendencias.md). Use somente em um servidor de
testes: a rotina fica temporariamente instrumentada.

## Workspace com controle fino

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
- **Abas salvas na conexão**: snapshot por perfil (banco, aba ativa e
  abas, inclusive sujas) guardado fora do workspace pelo menu da aba de
  conexão ou ao fechar a conexão; restaurado ao abrir o perfil de novo se
  nenhuma outra instância dele estiver aberta; sobrevive ao Discard do
  workspace, entra no backup e pode ser esquecido pelo mesmo menu.

## Conexões em pastas

A lista de conexões (`Ctrl+K`) organiza os perfis salvos em **pastas** com
contador, igual à tela de favoritos. A sidebar tem **Todas**, **Sem pasta** e as
pastas criadas; cada pasta pode ter nome e **cor**, e cada conexão tem um
seletor para mudar de pasta sem abrir o formulário. O formulário de conexão
também tem o seletor de pasta e cria uma pasta na hora (nome + cor); ao abrir
uma conexão a partir de uma pasta selecionada, ela já vem marcada. Os seletores
de cor têm uma bolinha multicolor que abre um popover com abas Hex e Mixer,
campo hexadecimal e conta-gotas; a cor aplicada fica salva na linha (com um
ponto de identificação) e pode ser aplicada, substituída ou excluída no
popover. O mesmo seletor atende os campos de cor do editor de temas. As cores
personalizadas (até 8) ficam no `config.json` e vão no backup.
Renomear, recolorir ou excluir uma pasta não remove as conexões — ao excluir, os perfis
continuam salvos em **Sem pasta**. As pastas e os vínculos ficam em
`perfis.json` e vão no backup portátil.

## Múltiplas sessões no mesmo servidor

Cada conexão aberta é uma sessão própria (`ConexaoAberta.id`), mesmo quando usa
o mesmo perfil/servidor. Abrir o mesmo perfil cria outra aba, com sufixos
`(1)`, `(2)`; cada uma tem seu banco selecionado, suas abas de consulta e sua
thread independente. Salvar um perfil já aberto atualiza/reconecta todas as
instâncias.

## Cancelamento que não trava

Cada aba de script executa numa **conexão MySQL própria**, então consultas em
abas diferentes rodam em paralelo — uma consulta lenta não bloqueia a outra.
O botão **Cancel** aparece só na aba cuja consulta está rodando (na grade e na
barra superior) e usa `KILL QUERY` na thread daquela aba. As demais abas
continuam; se a rede caiu e o KILL não puder ser enviado, apenas a conexão da
aba é encerrada e recriada na próxima execução.

## Resultados sob controle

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
  baixar a tabela inteira. Com `LIMIT` na instrução, o campo fica desabilitado e
  o valor declarado na consulta prevalece.
- Navegação por teclado: setas, `Home`/`End`, `Ctrl+Home`/`Ctrl+End`,
  `PageUp`/`PageDown`, `Tab`/`Shift+Tab`; `Ctrl+C` copia a célula ativa. Em
  grade somente leitura, o duplo clique na célula insere o valor no cursor do
  editor SQL; em grade editável, abre a edição da célula.
- Alternador **Grade/Texto** no início do rodapé: o texto mostra o result set
  como TSV e `SHOW CREATE` em parágrafo rolável, com **Copiar texto**; a grade
  fica desmontada no modo texto. O rodapé (grade ou texto) também expande o
  resultado para tela cheia (botão ou duplo clique).
- `F9`/`Ctrl+Enter` executam a seleção ou a instrução do cursor; `F8` já entra
  em modo de edição; `Shift+F9` executa o script inteiro.
- No **rodapé do editor**, os botões de arquivo abrem um `.sql` do disco
  (reutiliza a aba de consulta vazia; ocupada ou de histórico, abre nova aba;
  título = nome do arquivo, truncado com `...`), e arrastar `.sql` para a
  janela também abre aba(s). Salvam a aba ativa no
  mesmo arquivo (ou pedem o caminho na primeira vez) e inserem o conteúdo de um
  arquivo na posição do cursor. `Ctrl+S`/`Cmd+S` no editor salvam a aba ativa;
  se ela veio de um favorito, a gravação vai para o favorito. A barra de
  sub-abas fica só com as abas e o botão **+**; com muitas abas o favorito e os
  botões de arquivo não somem com a rolagem.
- **Ctrl + roda do mouse** ajusta a fonte: sobre o editor, o tamanho do SQL;
  sobre a árvore de objetos, o tamanho da interface. O valor fica gravado nas
  configurações; sem o modificador, a roda rola o conteúdo normalmente.

## Busca e navegação em todo o app

- Digitar com o foco na árvore **não** filtra (bancos, pelo campo de filtro de
  bancos); `Ctrl+F` foca a busca do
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
## Configurações com busca

A engrenagem da barra superior abre as configurações em uma **sidebar**
(Geral, Aparência, Workspace, Backup, Debugger e Atualizações). A busca no topo
filtra os ajustes por título e descrição e mostra o caminho da seção; o conteúdo
aparece à direita. A tela reúne idioma, fontes e tamanhos da interface/editor,
editor de tema, preferências de workspace, backup `.ohmysql` (exportar,
importar e backup automático ao fechar), preset de atalhos
do debugger, a verificação de atualizações e as notas da versão em execução
(**O que há de novo?**, também no menu **Ajuda**).

## Árvore de objetos

O menu de contexto mostra os atalhos alinhados à direita: `Enter` abre dados ou
definição, `F6` edita, `Ctrl+C` copia o nome e `Del` exclui o nó selecionado.
A exclusão vale para tabelas, views, rotinas, triggers, eventos e índices, mas
passa por um diálogo **Excluir permanentemente** com o SQL, o aviso de
irreversibilidade e a confirmação pelo nome do objeto. Schemas do sistema
(`mysql`, `sys`, `information_schema`, `performance_schema`) ficam protegidos.

## Table Designer com busca

O designer cobre colunas, índices, chaves estrangeiras, engine/charset/collation
e comentário, com abas e prévia do SQL. A aba **Columns** tem filtro por nome,
tipo ou comentário, contador de resultados, `Ctrl+F` para focar e `Esc` para
limpar. A linha em edição continua visível mesmo que deixe de casar com o
filtro; o índice original é preservado para editar/remover a coluna certa.
As colunas podem ser reordenadas por **arraste** (alça à esquerda), pelos
botões **↑/↓** ou por **Ordenar A–Z**; o `ALTER` gerado usa
`FIRST`/`AFTER` só nas colunas que mudam de posição. A edição do tipo muda
conforme o tipo: `ENUM`/`SET` abrem o editor de valores, `DECIMAL`/`FLOAT`/
`DOUBLE` separam precisão e escala, tipos de texto pedem o tamanho, `BIT` os
bits e `TIME`/`DATETIME`/`TIMESTAMP` os segundos fracionários. O seletor de
tipo fica em coluna fixa ao lado do parâmetro (sem o efeito zig-zag) e é
pesquisável, assim como todos os demais seletores do app.

## Gerenciador de usuários

O botão de usuários na barra superior abre o gerenciador de contas do servidor:
cria/edita/exclui usuários (`usuario@host`), troca senha e plugin (quando o
servidor suporta), define os quatro limites de recursos e concede/revoga
privilégios numa árvore por escopo — global (`*.*`), banco (`db.*`),
tabela/view, **coluna** (`SELECT/INSERT/UPDATE/REFERENCES`), procedimento e
função — com **Salvar alterações** (diff de `GRANT`/`REVOKE`), **Cancelar
alterações**, filtro de objetos privilegiados e ajuda interna. O catálogo vem de
`SHOW PRIVILEGES` do próprio servidor (inclui dinâmicos do MySQL 8 e os novos do
MariaDB), e o estado é lido de `SHOW GRANTS`; servidores antigos (MySQL 5.5)
usam `SET PASSWORD`/`GRANT USAGE ... WITH MAX_*` como fallback. Detalhes em
[Gerenciador de usuários](gerenciador-usuarios.md).

## Diagnóstico e manutenção do banco

Pelo menu de contexto do **banco** (**Diagnosticar banco…**) ou de uma
**tabela** (**Diagnosticar tabela…**), o app abre o Diagnóstico: uma lista das
tabelas base com engine, linhas, tamanho, chave primária, profundidade do
último `CHECK TABLE` e achados — tabela marcada como crashed/corrompida,
engine não transacional, ausência de PK e fragmentação relevante. É possível
verificar todas ou as selecionadas em três profundidades (`QUICK`/`MEDIUM`/
`EXTENDED`), analisar (`ANALYZE`), otimizar (`OPTIMIZE`) e reparar (`REPAIR`
`QUICK`/`EXTENDED`/`USE_FRM`) em conexão dedicada, com prévia do SQL,
confirmação reforçada em produção, progresso, cancelamento e relatório
copiável. As colunas (Tabela, Engine, Linhas, Tamanho, Estado e Problemas)
ordenam pelo clique no título em ascendente → descendente → sem ordenação.
`REPAIR` fica desabilitado para engines que não o suportam (InnoDB mostra
orientação de backup/`innodb_force_recovery`); schemas do sistema só permitem
verificação.

## FLUSH do servidor

O botão de **FLUSH** na barra superior (ícone de borracha, com uma conexão
aberta) ou o item **FLUSH do servidor…** no menu de contexto do banco abrem uma
ferramenta visual para montar e executar comandos `FLUSH` sem escrever SQL. A
aba **Opções** cobre logs (`BINARY`/`ENGINE`/`ERROR`/`GENERAL`/`SLOW`/`LOGS`),
privilégios, cache de hosts, status, recursos de usuários, custos
do otimizador, query cache, chaves DES, SSL/TLS, relay logs (com canal) e as
estatísticas/plugins do MariaDB (as opções `QUERY_RESPONSE_TIME*` só habilitam
com o plugin instalado), com `LOCAL` opcional. A aba **Tabelas** traz os
modos de `FLUSH TABLES` (todas ou selecionadas, `WITH READ LOCK`, `FOR EXPORT` e
o modo MariaDB com checkpoints desativados). A ferramenta detecta a marca/versão
do servidor para desabilitar o que não é suportado, mostra os privilégios
exigidos, prévia o SQL, pede confirmação (reforçada em produção), executa em
conexão dedicada com `SHOW WARNINGS` e mantém travas de tabela ativas até
**UNLOCK TABLES** (ou fechar a janela). Detalhes e lista completa em
[FLUSH do servidor](flush-servidor.md).

## Lista de processos

O botão de **atividade** na barra superior (com uma conexão aberta) abre a
**Lista de processos**, que executa `SHOW FULL PROCESSLIST` e mostra Id,
Usuário, Host, Banco, Comando, Tempo, Estado, Progresso (quando o MariaDB
devolve a coluna) e o SQL completo. A lista tem busca por qualquer coluna,
opção **Ocultar Sleep**, atualização automática a cada 2 s e marca a conexão
atual do app. Ao selecionar um processo, o rodapé mostra o SQL completo e
oferece **KILL QUERY** (`KILL QUERY id`, interrompe a instrução mantendo a
conexão) e **KILL** (`KILL id`, encerra a conexão), com confirmação, prévia do
SQL e ciência obrigatória em conexão de produção. O `KILL` roda em conexão
dedicada e o resultado aparece na própria janela.

## Backup, cópia e importação

- Dump SQL por objeto, com estrutura/dados/ambos, DROP, INSERT em lote ou linha
  a linha, `DEFINER`, BLOB em HEX, `max_allowed_packet` e progresso/cancelamento.
  A opção de usar banco inclui `USE` e nomes qualificados; desmarcada, o arquivo
  fica independente do banco (sem `USE`/`banco.tabela`). Exporta rotinas antes
  das views e os triggers por último.
- Cópia entre conexões ou bancos, com criação do destino, seleção por objeto e
  triggers; streaming.
- Importação `.sql` em streaming, com `DELIMITER`, progresso e opção de parar no
  primeiro erro; abrir no editor arquivo acima de 5 MB mostra um aviso com
  cancelar ou abrir mesmo assim.
- Importação **CSV/TSV** em tabela nova ou existente: separador detectado,
  UTF-8/Latin-1, cabeçalho, inferência de tipos, `TRUNCATE` opcional e modo
  tolerante a erros, com progresso/ETA/cancelamento.
- **Backup automático ao fechar**: salva um `.ohmysql` numa pasta escolhida
  toda vez que o app fecha, com senha guardada cifrada ou sem senha (com
  aviso), mantendo a quantidade de cópias configurável; botão **Fazer backup
  agora**. A restauração escolhe o arquivo antes de pedir a senha, salva o
  estado atual antes de substituir (**Voltar ao estado anterior** na tela de
  backup) e reinicia o app automaticamente ao concluir.

## SSH com jump host e porta local

- Conexão MySQL por túnel SSH, com **jump host (ProxyJump / `ssh -J`)** opcional.
- Chave privada e passphrase ficam no **cofre do sistema** (`safeStorage`); a
  interface só recebe o nome da chave e os indicadores de segredo guardado.
- Na aba da conexão, o ícone de cabo abre o **túnel local**: escolha endereço e
  porta e exponha a mesma conexão SSH para o ERP, scripts ou outras ferramentas
  usarem as credenciais MySQL.
- O menu de contexto da aba da conexão abre o **terminal do sistema** via SSH
  (**Abrir SSH no terminal**) ou copia o comando, sem exigir túnel ativo.
- O dock de **túneis ativos** tem filtro por conexão, host, porta, tipo
  (`-L`/`-R`) e destino.
- Aviso ao escutar fora de `127.0.0.1`; use Tailscale/VPN em vez de expor à
  rede.
- A chave do host SSH é verificada contra `~/.ssh/known_hosts`: host novo pede
  confirmação do fingerprint SHA-256, chave trocada/revogada é recusada.

<p align="center">
  <a href="prints/tela-ssh-tunel.png"><img src="prints/tela-ssh-tunel.png" width="49%" alt="Conexão SSH com dock de túneis ativos"></a>
  <a href="prints/tela-ssh-perfil.png"><img src="prints/tela-ssh-perfil.png" width="49%" alt="Cadastro de conexão com SSH e jump host"></a>
</p>
<p align="center"><sub>À esquerda: conexão SSH com a dock de túneis ativos (13310) e a aba Local Demo selecionada. À direita: cadastro com servidor SSH, chave no cofre e jump host.</sub></p>

## Editor: maiúsculas e formatação

Ao digitar um delimitador (espaço, `(`, `,`, operador ou `Enter`) depois de uma
palavra-chave ou função MySQL, o editor converte a palavra para maiúsculas
(`select` → `SELECT`, `count(` → `COUNT(`). Strings, comentários e
identificadores entre crases não são alterados.

- `F12` formata a seleção/instrução no layout Oracle (`CREATE TABLE` quebra
  colunas/chaves uma por linha, com parâmetros de tipo colados), preservando as
  linhas em branco antes da instrução e separando instruções na mesma linha
  terminadas em `;`.

<p align="center">
  <a href="prints/tela-editor-maiusculas.png"><img src="prints/tela-editor-maiusculas.png" width="70%" alt="Editor com palavras-chave em maiúsculas"></a>
</p>
<p align="center"><sub>O SQL estava sendo digitado em minúsculas; as palavras-chave/funções foram convertidas automaticamente.</sub></p>

## Estado atual

**Versão 0.93.0** — atualizada em 30/12/2026 e validada contra
MariaDB 12.3.4 e 11.8 reais; o debugger também foi validado em MySQL 5.1.37, 5.5.62 e
8.0.46, com SQL compatível com MySQL 5.1. O código atual inclui também o que
está nesta versão:

- Cadastro de conexões com teste, senha no cofre do sistema (`safeStorage`),
  senha opcional, autenticação antiga (`mysql_old_password`), vários bancos por
  perfil, TLS configurável (modo, CA, mTLS e nome do servidor) e organização da lista em pastas com cor.
  Perfil pode ser marcado como **produção** (faixa de alerta nas abas, selo
  `PROD` na lista e confirmação antes de instruções destrutivas, por execução).
- Abas de conexão com múltiplas sessões no mesmo perfil/servidor; cada uma com
  sub-abas de consulta, banco e thread próprios. Salvar uma conexão nova ou
  alterada abre/reconecta a sessão automaticamente. Opcionalmente as conexões
  podem ficar numa **sidebar com filtro** ao lado da árvore de objetos
  (Configurações → Geral), mantendo as sub-abas da conexão ativa no topo.
- Árvore de objetos com categorias, contagem de linhas (InnoDB com `≈` de
  estimativa e `COUNT(*)` exato ao clicar), filtro por banco que busca em todos
  os grupos de uma vez e filtros por grupo,
  navegação por teclado, atalhos de contexto (`Enter`, `F6`,
  `Ctrl+C`, `Del`) e detalhes de tabela (Columns, Indexes, Triggers) com
  seleção, busca de colunas e navegação por setas. A exclusão de objetos pede
  confirmação pelo nome e protege os schemas do sistema.
- Designer de tabelas com abas (Colunas/Índices/FKs/Opções/SQL), busca e
  reordenação de colunas (arraste/↑↓/A–Z), validação e geração de `CREATE`/`ALTER`.
- Editor SQL CodeMirror 6 com dialeto MySQL, autocomplete por esquema
  (campos sem qualificador das tabelas do FROM/JOIN, `alias.`/`tabela.` sem
  diferenciar caixa, tabelas em FROM/JOIN/UPDATE/INSERT e rotinas/palavras-chave), execução
  por seleção/instrução/script, formatação Oracle, palavras-chave em maiúsculas
  ao digitar e busca/substituição localizada (`Ctrl+F`/`Ctrl+H`), inclusive em
  tela cheia (botão do rodapé ou duplo clique no espaço vazio dele).
- **Múltiplos result sets em abas**: cada instrução com linhas ganha sua própria
  grade, com a origem correta no `L<n>`/prévia; resultados múltiplos ficam
  somente leitura.
- Conexão por **SSH com jump host**, chave/passphrase no cofre e porta local
  opcional para o ERP usar o mesmo túnel.
- Grade virtualizada com cópia de célula, navegação por teclado, edição inline
  por chave primária (colunas **ENUM/SET** abrem um dropdown de opções com
  busca; SET com seleção múltipla e NULL quando permitido),
  inserção/duplicação/exclusão de linhas (descer da última linha com `↓` ou
  `Tab` após a última célula já cria uma nova linha), prévia com `EXPLAIN` para
  lotes e **comparação de linhas**. Avisos do servidor (como um texto truncado em
  coluna numérica) aparecem em um **toast âmbar clicável** com a mensagem
  completa.
- **Progresso de execução em lote**: durante scripts com várias instruções, um
  painel mostra a prévia e o tempo da instrução atual, os tempos individuais
  das já concluídas, o total decorrido e quantas foram executadas, com sucesso
  ou falha.
- **Gerenciador de usuários**, **Diagnóstico e manutenção do banco**, **FLUSH
  do servidor** e **Lista de processos** (`SHOW FULL PROCESSLIST` com
  `KILL QUERY`/`KILL`) acessíveis pela barra superior ou pelo menu do banco,
  com confirmação e tratamento de produção; detalhes nas seções acima e em
  [Gerenciador de usuários](gerenciador-usuarios.md) e
  [FLUSH do servidor](flush-servidor.md).
- **Histórico de operações** por conexão: o botão de relógio na barra superior
  abre uma aba em estilo **log de console** com SQLs executados e o SQL real das
  edições inline (`UPDATE`/`INSERT`/`DELETE`), horário, duração, linhas e erros.
  A aba pode ser fechada e reaberta; **Clear history** limpa o histórico e
  `Ctrl+F` localiza ocorrências (painel flutuante estilo find, sem filtrar a lista).
- Limite de resultados configurável (500 padrão, 0 = tudo), aplicado no servidor
  para `SELECT` simples sem `LIMIT`, respeitando `LIMIT` declarado.
- Cancelamento por aba com `KILL QUERY` na conexão daquela aba; abas diferentes
  executam em paralelo e o cancelamento de uma não afeta as outras.
- Backup/dump, cópia de banco e importação `.sql` e CSV/TSV com progresso e
  cancelamento.
- Workspace com salvar/restaurar independentes, descarte, proteção em toda
  execução, recuperação de queda abrupta e reconexão de abas.
- Metadados em segundo plano (pool separado, cache de 60 s, prefetch,
  `SHOW TRIGGERS`), árvore recarregada após DDL e cache de autocomplete
  invalidado.
- Configurações e ajuda em sidebar com busca; a ajuda reúne atalhos (Geral,
  Editor SQL, Árvore, Debug e Grade) e guias por tela com **Como funciona** e
  **Caso de uso**.
- Temas nativos/importados, idioma PT/EN, favoritos, exportação CSV/XLSX/XML/TXT/
  SQL e atualizações via GitHub Releases.
- **Temas próprios oh-my-SQL (Dark/Light)** e **editor de tema** com prévia ao
  vivo, 13 tokens de interface + 13 de sintaxe e temas personalizados.
- **Abas reordenáveis**: arraste abas de conexão ou de consulta para trocar a
  ordem; a ordem fica no workspace.
- **Backup portátil** `.ohmysql` com passphrase (conexões, senhas, chaves SSH,
  pastas de conexões com cor, favoritos/pastas, workspace, config (incluindo
  cores personalizadas) e temas),
  além de abrir/salvar/inserir arquivos `.sql` com `Ctrl+S`.
- **SSH agent** e bastions com `keyboard-interactive`, além de chave/senha por
  salto e jump host; chave do host verificada via `known_hosts`.
- **Alvos AppImage, `.deb` e `.rpm`**; atualização silenciosa no Windows e via
  `dnf`/`apt` no Linux.
- **Detecção de queda de conexão** (túnel/rede) com aba fechada, árvore limpa e
  reconexão pela barra lateral ou pela lista de conexões.
