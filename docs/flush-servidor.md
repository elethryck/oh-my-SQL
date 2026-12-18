# FLUSH do servidor

A ferramenta **FLUSH do servidor** (ícone de borracha na barra superior,
disponível com uma conexão aberta, ou **FLUSH do servidor…** no menu de contexto
do banco) monta e executa comandos `FLUSH` sem precisar escrever SQL.
Ela lê a versão do servidor ao abrir, mostra o SQL gerado e os privilégios
exigidos, desabilita o que aquele servidor não suporta e pede confirmação antes
de executar (com aviso reforçado em conexões marcadas como **produção**).

A execução roda numa **conexão dedicada** (`flush-*`), com cancelamento via
`KILL QUERY`, e exibe as mensagens de `SHOW WARNINGS` depois do comando. Só uma
execução fica ativa por vez.

## Aba Opções

As opções podem ser combinadas no mesmo `FLUSH` (separadas por vírgula) e seguem
a ordem canônica. A caixa **Não gravar no binlog (LOCAL)** acrescenta `LOCAL`
antes do comando (`NO_WRITE_TO_BINLOG` é o mesmo modificador); alguns comandos
nunca vão para o binlog de qualquer forma.

| Grupo | Opções | Observações |
| --- | --- | --- |
| Logs | `BINARY LOGS`, `ENGINE LOGS`, `ERROR LOGS`, `GENERAL LOGS`, `SLOW LOGS`, `LOGS` | `LOGS` equivale a dar flush em binário, engine, erro, geral, relay e slow. `BINARY LOGS` rotaciona o binlog. |
| Privilégios, caches e contadores | `PRIVILEGES`, `HOSTS`, `STATUS`, `USER_RESOURCES`, `OPTIMIZER_COSTS`, `QUERY CACHE`, `DES_KEY_FILE`, `SSL` | `PRIVILEGES` relê as tabelas do `mysql` e limpa o cache de autenticação. `HOSTS` aparece até MySQL 8.3 (removido no 8.4). `OPTIMIZER_COSTS` é MySQL 5.7+. `QUERY CACHE`/`DES_KEY_FILE` são de servidores legados. `SSL` recarrega certificados TLS no MariaDB. |
| Replicação | `RELAY LOGS`, `BINARY LOGS DELETE_DOMAIN_ID` | `RELAY LOGS` aceita um canal opcional: MySQL (e MariaDB 10.7+) usa `FOR CHANNEL 'canal'`; MariaDB antigo usa `RELAY LOGS 'canal'`. `DELETE_DOMAIN_ID` aceita uma lista de inteiros (`0, 1, 2`) e é exclusivo do MariaDB. |
| Estatísticas (MariaDB) | `CLIENT_STATISTICS`, `INDEX_STATISTICS`, `TABLE_STATISTICS`, `USER_STATISTICS`, `USER_VARIABLES`, `QUERY_RESPONSE_TIME` e as variantes `READ`/`WRITE`/`READ_WRITE` | `QUERY_RESPONSE_TIME` vale para qualquer MariaDB com o plugin ativo; as variantes `READ`/`WRITE`/`READ_WRITE` exigem MariaDB 11.5+. Os comandos `QUERY_RESPONSE_TIME*` só existem depois de `INSTALL SONAME 'query_response_time'`; sem o plugin a ferramenta desabilita a opção e mostra a dica de instalação. |

No MariaDB 11.5+, `STATUS` permite escolher o escopo **Global** (`FLUSH GLOBAL
STATUS`) ou **Sessão** (`FLUSH SESSION STATUS`). O código não inclui os
sinônimos obsoletos `FLUSH MASTER`/`FLUSH SLAVE` (orientados a `RESET`).

## Aba Tabelas

Os modos de tabela são alternativos às opções acima (a sintaxe do servidor não
permite misturar `TABLES` com outras opções no mesmo comando). Escolha o banco
no seletor para listar as tabelas base; o nome é qualificado com crases e
duplicatas são removidas.

- **Flush de todas as tabelas** — `FLUSH TABLES`.
- **Flush das tabelas selecionadas** — `FLUSH TABLES t1, t2`.
- **Flush com trava de leitura** — `FLUSH TABLES WITH READ LOCK` (todas) ou
  `FLUSH TABLES t1, t2 WITH READ LOCK` (selecionadas).
- **Preparar para exportação** — `FLUSH TABLES t1, t2 FOR EXPORT` (InnoDB;
  MySQL 5.6+).
- **Trava de leitura e desativar checkpoints** — `FLUSH TABLES WITH READ LOCK
  AND DISABLE CHECKPOINT` (MariaDB).

As variantes com trava mantêm a conexão dedicada aberta: enquanto a trava
estiver ativa, a janela mostra um aviso e o botão **UNLOCK TABLES**. Fechar a
janela, clicar em **UNLOCK TABLES** ou perder a conexão libera a trava. O
servidor pode aguardar transações que estejam usando as tabelas listadas.

## Confirmação e produção

O botão **Executar FLUSH** abre uma confirmação com o SQL final e os efeitos
esperados (fechamento de tabelas, rotação de logs, recarga de privilégios,
zeragem de contadores e, quando houver, a trava que permanecerá ativa). Em
conexões de produção é obrigatório marcar a confirmação antes de executar.

## Ajuda interna

A tela **FLUSH do servidor** também aparece na ajuda (`F1`) com o resumo de como
funciona e um caso de uso.
