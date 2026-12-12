# Limitações e roadmap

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

## Debugger

- Functions e triggers **não pausam no disparo real** (modo trace): registram
  eventos, hits e logpoints, mas condição de breakpoint e Evaluate não são
  avaliados. Para depurar a lógica, use **Debug as procedure (step by step)**,
  que executa uma procedure temporária sem alterar o original; no trigger, cada
  `NEW.col`/`OLD.col` vira parâmetro `IN` com o tipo da coluna.
- Events exigem corpo `BEGIN...END`; no disparo real de triggers, informe o DML
  de teste no painel. No mock, **Preencher a partir do DML** aceita
  INSERT/UPDATE/DELETE: INSERT usa literais/defaults; UPDATE lê a linha atual
  pelo WHERE (`OLD.*`) e avalia o SET (`NEW.*`); DELETE preenche `OLD.*`. O SQL
  não é executado.
- O passo a passo é entre instruções: não há pausa no meio de um `UPDATE`/
  `SELECT` longo. Result sets são publicados na aba **Saída** assim que chegam,
  inclusive durante a pausa.
- SQL dinâmico (`PREPARE`/`EXECUTE`/`DEALLOCATE`) e comandos DDL/
  administrativos (`CREATE`/`DROP`/`ALTER`/`TRUNCATE`/`KILL`) rodam como
  caixa-preta: não recebem breakpoints internos. DDL/`TRUNCATE`/`COMMIT` não são
  desfeitos pelo rollback, inclusive quando executados diretamente pela rotina.
- Rotinas muito grandes: a instrumentação repete o snapshot das variáveis em
  cada checkpoint; em rotinas com muitos pontos/variáveis o `CREATE` temporário
  pode ultrapassar o `max_allowed_packet`. O app eleva o limite global para
  64 MB antes de abrir a conexão de debug e restaura o valor depois de aplicar
  os planos; isso exige `SUPER`. Sem a permissão, o debug mostra o erro real
  orientando a aumentar o limite.
- A edição de variáveis, o Immediate Window e o breakpoint de dados funcionam no
  frame atual pausado de procedures/events e de functions/triggers convertidos em
  procedure; no disparo real em trace não há frame pausado para editar. Watches
  de expressão são reavaliados a cada pausa, não ao vivo durante a execução.
- O debug usa `GET_LOCK` por `banco.rotina` para impedir duas instâncias do app
  ao mesmo tempo; a conexão de debug aplica o `sql_mode`/charset da rotina.
- Use somente em servidor de testes: a rotina fica temporariamente instrumentada
  e é restaurada ao final. O step into sob demanda instrumenta o callee no F7.

Detalhes e roadmap em [debugger-limites-e-melhorias.md](debugger-limites-e-melhorias.md)
e [debugger-pendencias.md](debugger-pendencias.md).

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
