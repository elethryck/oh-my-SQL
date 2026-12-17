# Gerenciador de usuários do banco

A tela **Gerenciador de usuários** (`Users` na barra superior, disponível com
uma conexão aberta) cria, edita, exclui e concede/revoga privilégios de contas
MySQL/MariaDB sem digitar `GRANT`/`REVOKE` à mão.

## Organização da tela

- **Usuário**: seletor pesquisável com `usuario@host`, além de **Novo usuário**,
  **Excluir usuário** (com confirmação) e recarregar.
- **Árvore à esquerda**: a conta selecionada → **Privilégios globais** →
  **Privilégios por objeto** → bancos → Tabelas / Views / Procedimentos /
  Funções → tabelas/views → Colunas. Um ✓ marca os nós com privilégios
  concedidos. O filtro **Mostrar apenas objetos com privilégios** esconde
  bancos, objetos e colunas sem concessões.
- **Painel direito**:
  - **Conta** — nome, host (padrão `%`, aceita IP/padrão), senha (em branco
    mantém a atual; em conta nova é opcional), plugin de autenticação quando o
    servidor suporta, e os quatro limites de recursos (`0` = sem limite):
    `MAX_QUERIES_PER_HOUR`, `MAX_UPDATES_PER_HOUR`,
    `MAX_CONNECTIONS_PER_HOUR` e `MAX_USER_CONNECTIONS`.
  - **Privilégios globais** (`*.*`) e **privilégios do escopo selecionado**
    (banco `db.*`, tabela/view `db.tabela`, coluna `db.tabela.coluna`,
    procedure/função `db.rotina`), com **Marcar/desmarcar tudo** e caixas
    individuais. O botão **Salvar alterações** gera apenas os `GRANT`/`REVOKE`
    necessários; **Cancelar alterações** volta ao estado salvo.
- O botão `?` do cabeçalho abre um resumo de como os níveis funcionam.

## De onde vem a lista de privilégios

Nada é fixo no código: o processo principal executa `SHOW PRIVILEGES` no
servidor conectado e usa o **Context** devolvido para montar cada nível. Assim,
privilégios dinâmicos do MySQL 8, os novos privilégios do MariaDB 11 e versões
futuras aparecem automaticamente. `SHOW GRANTS FOR 'usuario'@'host'` é lido e
comparado com o estado desejado para emitir só as diferenças.

### Estáticos (MySQL 5.5/5.7/8 e MariaDB)

MySQL 8.4 (Tabela 8.2 do manual) lista: `ALL [PRIVILEGES]`, `ALTER`,
`ALTER ROUTINE`, `CREATE`, `CREATE ROLE`, `CREATE ROUTINE`,
`CREATE TABLESPACE`, `CREATE TEMPORARY TABLES`, `CREATE USER`,
`CREATE VIEW`, `DELETE`, `DROP`, `DROP ROLE`, `EVENT`, `EXECUTE`, `FILE`,
`GRANT OPTION`, `INDEX`, `INSERT`, `LOCK TABLES`, `PROCESS`, `PROXY`,
`REFERENCES`, `RELOAD`, `REPLICATION CLIENT`, `REPLICATION SLAVE`, `SELECT`,
`SHOW DATABASES`, `SHOW VIEW`, `SHUTDOWN`, `SUPER`, `TRIGGER`, `UPDATE`,
`USAGE`.

O MariaDB acrescenta/perpetua conforme a versão: `DELETE HISTORY`,
`SHOW CREATE ROUTINE` (11.3+), `BINLOG ADMIN`, `BINLOG MONITOR` (alias de
`REPLICATION CLIENT`), `BINLOG REPLAY`, `CONNECTION ADMIN`, `FEDERATED ADMIN`,
`READ ONLY ADMIN`, `REPLICATION MASTER ADMIN`, `REPLICATION SLAVE ADMIN`,
`SLAVE MONITOR` (e aliases `REPLICATION REPLICA`/`REPLICA MONITOR`),
`SET USER`, entre outros. `SHOW GRANTS` pode devolver aliases; o parser
canoniza pelo catálogo do servidor (ex.: `REPLICATION CLIENT` ↔
`BINLOG MONITOR`).

### Dinâmicos (MySQL 8.x)

São globais (`*.*`) e independentes de `ALL PRIVILEGES`. Exemplos do MySQL
8.0/8.4: `ALLOW_NONEXISTENT_DEFINER`, `APPLICATION_PASSWORD_ADMIN`,
`AUDIT_ABORT_EXEMPT`, `AUDIT_ADMIN`, `AUTHENTICATION_POLICY_ADMIN`,
`BACKUP_ADMIN`, `BINLOG_ADMIN`, `BINLOG_ENCRYPTION_ADMIN`, `CLONE_ADMIN`,
`CONNECTION_ADMIN`, `ENCRYPTION_KEY_ADMIN`, `FIREWALL_ADMIN`,
`FIREWALL_EXEMPT`, `FIREWALL_USER`, `FLUSH_OPTIMIZER_COSTS`, `FLUSH_PRIVILEGES`,
`FLUSH_STATUS`, `FLUSH_TABLES`, `FLUSH_USER_RESOURCES`, `GROUP_REPLICATION_ADMIN`,
`GROUP_REPLICATION_STREAM`, `INNODB_REDO_LOG_ARCHIVE`, `INNODB_REDO_LOG_ENABLE`,
`MASKING_DICTIONARIES_ADMIN`, `NDB_STORED_USER`, `OPTIMIZE_LOCAL_TABLE`,
`PASSWORDLESS_USER_ADMIN`, `PERSIST_RO_VARIABLES_ADMIN`, `REPLICATION_APPLIER`,
`REPLICATION_SLAVE_ADMIN`, `RESOURCE_GROUP_ADMIN`, `RESOURCE_GROUP_USER`,
`ROLE_ADMIN`, `SENSITIVE_VARIABLES_OBSERVER`, `SESSION_VARIABLES_ADMIN`,
`SET_ANY_DEFINER`, `SET_USER_ID`, `SHOW_ROUTINE`, `SKIP_QUERY_REWRITE`,
`SYSTEM_USER`, `SYSTEM_VARIABLES_ADMIN`, `TABLE_ENCRYPTION_ADMIN`,
`TELEMETRY_LOG_ADMIN`, `TP_CONNECTION_ADMIN`, `TRANSACTION_GTID_TAG`,
`VERSION_TOKEN_ADMIN`, `XA_RECOVER_ADMIN`. O nome exato/lista disponível vem
do `SHOW PRIVILEGES` do servidor.

### Privilégios por nível (o que a tela oferece)

| Nível | Escopo SQL | Privilégios oferecidos |
| --- | --- | --- |
| Global | `*.*` | Todos os retornados por `SHOW PRIVILEGES`, menos `USAGE` e `PROXY` (inclui dinâmicos e `GRANT OPTION`) |
| Banco | `db.*` | Os de contexto Databases/Tables/Indexes/Functions/Procedures: `ALTER`, `ALTER ROUTINE`, `CREATE`, `CREATE ROUTINE`, `CREATE TEMPORARY TABLES`, `CREATE VIEW`, `DELETE`, `DROP`, `EVENT`, `EXECUTE`, `GRANT OPTION`, `INDEX`, `INSERT`, `LOCK TABLES`, `REFERENCES`, `SELECT`, `SHOW VIEW`, `TRIGGER`, `UPDATE` (+ `DELETE HISTORY`/`SHOW CREATE ROUTINE` no MariaDB quando suportados) |
| Tabela / view | `db.tabela` | `ALTER`, `CREATE`, `CREATE VIEW`, `DELETE`, `DROP`, `GRANT OPTION`, `INDEX`, `INSERT`, `REFERENCES`, `SELECT`, `SHOW VIEW`, `TRIGGER`, `UPDATE` (+ `DELETE HISTORY` no MariaDB) |
| Coluna | `db.tabela.coluna` | `SELECT`, `INSERT`, `UPDATE`, `REFERENCES` |
| Procedure / função | `PROCEDURE/FUNCTION db.rotina` | `EXECUTE`, `ALTER ROUTINE`, `GRANT OPTION` (+ `SHOW CREATE ROUTINE` no MariaDB 11.3+) |

**Sem privilégio por objeto**: triggers e eventos não têm `GRANT ON` próprio —
use `TRIGGER`/`EVENT` no banco ou global. `PROXY` tem sintaxe própria
(`GRANT PROXY ON conta`) e `USAGE` não concede nada; por isso não aparecem nas
listas. `ALL PRIVILEGES` não é uma caixa: marcar tudo equivale a marcar cada
privilégio aplicável e gera os `GRANT` individuais. `GRANT OPTION` em coluna não
existe: no MySQL/MariaDB ele vale para a tabela inteira. Associação de roles e
`REVOKE` parciais (MySQL 8 partial revokes) não são editadas nesta tela.

## SQL gerado e compatibilidade

- Contas novas: `CREATE USER`; edição: `RENAME USER` (quando usuário/host
  mudam), `ALTER USER ... IDENTIFIED ...` (senha/plugin) e
  `ALTER USER ... WITH MAX_*` (limites).
- Servidores antigos sem `ALTER USER ... WITH MAX_*` (MySQL 5.5/anteriores):
  fallback `GRANT USAGE ON *.* TO ... WITH MAX_*`; sem
  `ALTER USER ... IDENTIFIED BY`: fallback `SET PASSWORD FOR ... = PASSWORD(...)`,
  e `IDENTIFIED WITH/VIA ...` cai para `IDENTIFIED BY` quando a versão não
  suporta troca de plugin em texto (o seletor fica desabilitado).
- Senhas usam `mysql_native_password`/`caching_sha2_password` conforme o
  servidor; no MariaDB, plugin escolhido usa
  `IDENTIFIED VIA \`plugin\` USING PASSWORD('senha')`. Nenhuma senha volta para
  a interface.
- Privilégios: cada diferença vira `GRANT ... ON ... TO` ou `REVOKE ... ON ...
  FROM`, incluindo `GRANT OPTION` (`WITH GRANT OPTION`/`REVOKE GRANT OPTION`),
  listas de colunas (`SELECT (\`col\`)`) e `PROCEDURE`/`FUNCTION`.
- Validado em servidores descartáveis reais: MariaDB 11.8.10, MySQL 8.0.46 e
  MySQL 5.5.62 (criar/editar/renomear/senha/limites, privilégios em todos os
  níveis acima, persistência após recarregar, cancelar, ajuda, validação e
  exclusão). Testes unitários de parser/gerador em `tests/usuarios.test.ts`.

## Limites conhecidos

- Bancos/objetos listados vêm da sessão atual; o usuário gerenciado pode ter
  privilégios em bases que a conexão não enxerga (linhas `SHOW GRANTS` fora da
  árvore são preservadas ao salvar, mas não aparecem para edição).
- `REVOKE` parciais do MySQL 8 não são interpretados; podem ser preservados
  enquanto o privilégio global correspondente não for alterado.
- Roles (criação, `GRANT role TO user`, `SET DEFAULT ROLE`) e `PROXY` não fazem
  parte desta tela.
- Packages do MariaDB não aparecem na árvore (a árvore do app não lista
  packages).
