# Primeiros passos e telas

> Este guia é um resumo para o site. O manual completo e atualizado está em [Guia de uso](../guia-uso.md).


## Conexões

`Ctrl+K` abre a lista de conexões. Cada conexão salva guarda host, porta,
usuário, bases e — se você marcar — a senha no cofre do sistema
(`safeStorage`), nunca em texto puro.

- **Várias bases numa conexão**: no campo *Database* você pode listar
  `cortex;cortex_teste`. O app mostra só essas na árvore e escolhe a primeira
  como banco inicial. Em branco, aparecem todas as que o usuário acessa.
- **Pastas e cores**: organize as conexões em pastas (com cor própria) e dê
  uma cor a cada conexão; o seletor de cor tem paleta, Hex, mixer e
  conta-gotas.
- **Produção**: marque a conexão como produção para que as abas mostrem uma
  faixa de alerta e o app peça confirmação antes de `TRUNCATE`, `DROP`,
  `DELETE`/`UPDATE` sem `WHERE` e `ALTER ... DROP`.
- **Salvar sem conectar**: o diálogo tem *Salvar* (só grava) e *Connect*
  (grava e conecta). Se nada mudou, *Connect* conecta direto.

![Conexão com túnel SSH](../prints/tela-ssh-perfil.png)

### Túnel SSH

Na aba **SSH** do formulário: host/porta/usuário do bastion, autenticação por
senha, chave (com passphrase) ou agente, e um jump host opcional. Dá para
expor a porta localmente ao conectar (`0.0.0.0:13306` por padrão) para o ERP
ou outra ferramenta usar o mesmo túnel.

![Túnel exposto](../prints/tela-ssh-tunel.png)

## Árvore de objetos

A lateral esquerda é só de objetos — as conexões ficam em abas no topo.

- Cada grupo (**Tables**, **Views**, **Procedures**, **Functions**, **Triggers**,
  **Events**) tem filtro próprio e contador `visíveis/total`.
- `Enter` abre tabela/rotina; `F6` edita (designer para tabela/índice, aba de
  DDL para rotina/trigger/evento); `Del` exclui com confirmação digitada.
- Nas tabelas, a linha mostra a contagem de linhas: `≈` no InnoDB (estimativa
  do `TABLE_ROWS`) e exata ao clicar no número.
- Eventos aparecem verdes quando habilitados e vermelhos quando desabilitados;
  o cabeçalho do grupo mostra o estado global do `event_scheduler`.
- `Ctrl+F` filtra o que está focado; `Ctrl+C` copia o nome do nó.

### Designer de tabelas (`F6`)

Na aba **Colunas**, o tipo tem um seletor pesquisável com os tipos do
MySQL/MariaDB conectado (digite para filtrar; `json` só aparece em
5.7+/MariaDB 10.2+) e um editor próprio para o parâmetro: `ENUM`/`SET` abrem a janela de valores (adicionar, substituir,
remover, reordenar e OK/Cancelar; `Esc` fecha só a janela), `DECIMAL` separa
**precisão** e **escala**, `CHAR`/`VARCHAR`/`BINARY`/`VARBINARY` pedem o
**tamanho**, `BIT` os bits (1–64), `TIME`/`DATETIME`/`TIMESTAMP` os **segundos
fracionários** (0–6) e `FLOAT`/`DOUBLE` a precisão. Tipos sem parâmetro não
mostram campo extra. Os tipos são **validados antes de aplicar** (tamanho
obrigatório, escala ≤ precisão, literais de `enum` etc.), e o erro aparece no
rodapé apontando a coluna.

## Editor

- `F9` executa a seleção, senão a instrução sob o cursor, senão o documento.
  `Ctrl+Shift+F9` (ou `Shift+F9`) executa o script inteiro.
- Scripts com várias instruções que retornam linhas abrem uma aba por
  resultado (*Result 1*, *Result 2*, …), cada uma com a origem `L<n>`.
- `F12` formata (layout Oracle-like, `INSERT`/`CREATE TABLE` com colunas uma
  por linha).
- `F2` **renomeia variável/parâmetro** declarado na rotina aberta: troca só os
  identificadores de código (strings e comentários ficam intactos), valida
  nome e colisão e desfaz tudo com um `Ctrl+Z`. Não renomeia tabela/coluna.
- `Ctrl+S` salva a aba em arquivo `.sql` ou no favorito vinculado; a estrela
  no rodapé mostra se a aba veio de um favorito e se está alterada.
- Ctrl/Cmd + clique numa chamada `rotina(` abre a rotina para edição.
- Abas têm `*` quando há alterações e pedem confirmação ao fechar.
- Arraste um `.sql` para a janela para abri-lo (reaproveita aba vazia).

## Grade de resultados

- Setas navegam; `Home`/`End` vão às pontas da linha; `Ctrl+Home`/`Ctrl+End`
  ao primeiro/último registro; `PageUp`/`PageDown` pulam uma tela.
- `Enter`/`F2`/digitar inicia a edição; `Ctrl+C` copia a célula; `Ctrl+V` cola
  célula ou bloco TSV a partir da célula ativa.
- A edição só é liberada quando a tabela tem chave primária e todas as colunas
  dela estão no resultado. Mudanças ficam pendentes até **Salvar**.
- Lotes com mais de uma linha mostram SQL e `EXPLAIN` antes de gravar;
  `SHOW WARNINGS` vira aviso clicável.
- Título da coluna ordena (asc → desc → sem ordenação); `NULL` fica no fim.
- Rodapé: limite de linhas (padrão 500, `0` desativa), *Copy* em TSV e
  *Compare* entre linhas marcadas.
- Exporta CSV, XLSX, XML, TXT e `INSERTs` (com estrutura opcional).

![Comparação de linhas](../prints/comparacao-linhas.png)
