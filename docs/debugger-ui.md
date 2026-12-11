# Debugger — janela separada e layouts

**Status:** o debugger abre em uma **janela própria**, maximizada. A janela
principal continua livre para editar SQL, consultar dados em outras conexões,
usar dump/backup e demais recursos; a única integração é o gutter de
breakpoints. A conexão/banco de origem do debug fica travado durante a sessão.
Em janelas largas há um layout em **colunas**; em janelas menores, o layout em
**abas**. A escolha alterna por um botão no cabeçalho e persiste em
`oh-my-sql:debug-layout`.

## Por que uma janela separada

- Ganha espaço e foco: o código e os painéis ocupam a janela inteira.
- Não é preciso bloquear edição, execução, abertura de bancos nem dump/cópia na
  janela principal.
- O editor principal não precisa ser coberto nem virar superfície de debug.
- O debugger pode ficar aberto em outro monitor enquanto o app segue em uso.

## Layouts

### Abas (padrão em janelas estreitas)

- Código no centro/esquerda.
- Abas à direita: **Locais / Breaks / Watch / Pilha / Trace**.
- **Saída** troca o código por result sets/warnings.
- Linha do tempo com filtro, contador e limpeza.

### Colunas (padrão em janelas >= 1400 px)

- Esquerda: **Parâmetros** e **Breakpoints**.
- Centro: **Código** (com Código/Saída).
- Direita: **Locals/Watcher**, **Watches**, **Evaluate** e **Pilha**.
- Direita (depois de Locals/Watches/Pilha): **timeline em coluna fixa**,
  redimensionável. O cabeçalho recolhe a coluna; ela some e deixa um botão
  flutuante no canto inferior direito para reabrir. A largura é arrastável e
  persistida em `oh-my-sql:debug-timeline-width`.

O botão de layout fica no cabeçalho, ao lado de fechar. A escolha é salva no
`localStorage` compartilhado e vale para as próximas aberturas.

## Alternância e análise de dados

- A `StatusBar` da janela principal mostra um chip clicável com a rotina e o
  estado (`Aguardando`, `Pausada`, `Executando`, `Concluída`, `Erro`).
  - Clicar no chip foca a janela de debug.
- No cabeçalho da janela de debug, o botão **Monitor** alterna para o editor e
  reativa a conexão/aba da rotina original.
- Com a sessão pausada, o editor principal continua disponível para consultas
  (`SELECT`), inspeção de dados, triggers, tabelas etc. em outra conexão/aba.
- Com status `running`/`paused`, o botão de depurar da janela principal fica
  desabilitado; só uma janela/sessão fica ativa por vez.
- O engine verifica o hash da DDL instrumentada antes de restaurar; se a rotina
  tiver sido alterada na janela principal, a restauração não sobrescreve
  silenciosamente e reporta o conflito.

## Contexto travado (sessão única)

- Enquanto a janela de debug está preparada ou a sessão está `running`/`paused`,
  a conexão e o banco de origem ficam travados.
- Na conexão travada, trocar o banco, fechar ou reconectar mostra
  `debug.lockDatabase`/`debug.lockConnection` e não altera o alvo.
- A árvore mostra **Banco travado durante o debug** e os outros bancos ficam
  desabilitados; a `BarraConexoes` marca a conexão com o ícone de bug.
- Outras conexões continuam livres para consulta; ao terminar, cancelar ou
  falhar a sessão, o travamento é liberado automaticamente.

## Breakpoints e o editor principal

- O gutter de breakpoints continua no editor principal.
- Ao abrir o debugger, os pontos da rotina vão no payload da janela.
- Breakpoints criados/alterados na janela de debug são enviados por IPC para a
  janela principal e gravados na mesma chave `oh-my-sql:debug-breakpoints` do
  `localStorage`; a janela principal atualiza o gutter.
- Não há bloqueio de edição, salvamento, formatação, execução nem gerenciamento
  de banco na janela principal.

## Ciclo de vida

- Abrir pela árvore ou pelo botão de bug cria/reaproveita a janela de debug.
- Uma sessão ativa por vez: tentar abrir outro debug mostra um aviso; feche a
  janela atual antes.
- Fechar a janela com sessão pausada pede confirmação no main e restaura a
  rotina antes de destruir a janela.
- Fechar a janela principal não encerra o debug; a janela de debug continua
  independente (o app só encerra quando todas fecham).
- No quit do app, `encerrarTodasSessoesDebug` restaura as rotinas.

## Pendências

A lista completa, priorizada, está em `docs/debugger-pendencias.md`. Resumo:
copiar/exportar a linha do tempo, duração dos eventos, tema/idioma ao vivo,
posição/tamanho da janela, testes E2E automatizados, guard de produção e opção
de análise de dados não confirmados (rollback/READ UNCOMMITTED).
