# Debugger — janela separada e layouts

**Status:** o debugger abre em uma **janela própria**, maximizada. A janela
principal continua livre para editar SQL, trocar de banco, usar dump/backup e
demais recursos; a única integração é o gutter de breakpoints. Em janelas
largas há um layout em **colunas**; em janelas menores, o layout em **abas**.
A escolha alterna por um botão no cabeçalho e persiste em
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
- Rodapé: dock retrátil com a **linha do tempo completa**; o cabeçalho
  recolhe/expande a dock.

O botão de layout fica no cabeçalho, ao lado de fechar. A escolha é salva no
`localStorage` compartilhado e vale para as próximas aberturas.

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

- Copiar/exportar a linha do tempo.
- Duração dos eventos e busca avançada.
- Persistir tema/idioma ao vivo na janela já aberta (hoje a janela carrega o
  tema e o idioma no arranque).
- Testes E2E automatizados da janela e dos dois layouts.
