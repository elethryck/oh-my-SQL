# Depurador

> Este guia é um resumo para o site. O manual completo e atualizado está em [Guia de uso](../guia-uso.md).


O debugger abre em **janela separada** e executa a rotina numa **cópia
temporária**: a definição original não é alterada e a cópia é descartada no
fim. Conexões remotas ou marcadas como produção pedem confirmação antes.

Abra por **Trace routine** no menu da árvore (ou pelo ícone de bug, que pega o
primeiro `CREATE PROCEDURE/FUNCTION/TRIGGER/EVENT` da aba ativa, inclusive
edições não salvas).

## Preparar e iniciar

- **Parâmetros**: preencha `IN`/`INOUT`; `OUT` e o retorno de função aparecem
  ao terminar.
- **Opções**: *Pause on exceptions* (pausa antes de `SIGNAL`/`RESIGNAL` e em
  erros de runtime), *Do not ROLLBACK at the end*, e *Read uncommitted data*.
- **Breakpoints**: clique no gutter para marcar/desmarcar. No painel
  **Breakpoints** cada ponto aceita condição (`condicao` SQL avaliada no
  frame), *hit count*, logpoint (não pausa, escreve no trace), temporário e
  ativar/desativar.
- Clique em **Start**. A sessão começa em `step_in`, então para no **primeiro
  checkpoint** da rotina mesmo sem breakpoint (entrada da rotina, como num
  debugger clássico). **Continue** (`F9`) segue até o próximo breakpoint ou até
  o fim.

![Linha pausada](../prints/tela-editor-maiusculas.png)

## Passos e inspeção

| Tecla | Ação |
|---|---|
| `F7` | step into (abre o callee sob demanda) |
| `F8` | step over |
| `Shift+F8` | step out |
| `F9` | continuar |
| `F10` | até o cursor |

Em *Configurações* você pode usar o esquema de atalhos do VS Code
(`F5`/`F10`/`F11`/`Shift+F11`).

Enquanto pausado:

- A **seta amarela** marca a linha atual; valores das variáveis aparecem
  embutidos na linha (botão **Inline**).
- **Locals**: clique no olho para fixar a variável em **Watch**; no lápis para
  **editar o valor agora**; no valor para abrir o inspetor (texto completo,
  JSON formatado e dump hex); no ponto ao lado para criar um **breakpoint de
  dados** (pausa sempre que o valor mudar).
- **Call stack**: escolha o frame; cada frame tem seus locais.
- **Coverage**: hits, tempo aproximado e linhas executadas/não executadas por
  instrução.
- **Output**: result sets e avisos do `CALL`, publicados durante a pausa.

## Immediate Window (avaliar expressões)

Na aba **Watch**, o painel *Immediate Window* avalia expressões **no frame
pausado**:

- Digite `mParcelas / 2` ou `DAYOFWEEK(mDataPrevista)` e `Enter`.
- Várias expressões por envio: separe por **linha** ou `;` — rodam em ordem e
  param no primeiro erro.
- `↑`/`↓` relembram as anteriores; clique num resultado para inspecionar.
- Os nomes são os da rotina; funciona com parâmetros e locais.
- O **Console** guarda expressão, resultado e erro; cada item pode ser reusado
  ou inspecionado. **Clear** limpa.

## Black box (caixa-preta)

A lista **Black box**, no painel de breakpoints, recebe um padrão por linha:

```
schema.rotina
schema.*
rotina
```

Quando o `F7` encontra um `CALL` que casa com um padrão, ele **executa a
rotina inteira como um passo único**, sem abrir o frame dela. Serve para
helpers confiáveis, bibliotecas e rotinas de framework que você não quer
depurar. Remova o padrão para poder entrar nela de novo.

## Functions, triggers e events

Functions e triggers disparados de verdade mantêm os locks do statement
externo e não aceitam SQL dinâmico, então rodam em **modo trace** (eventos,
hits e logpoints, sem pausar).

Para depurar passo a passo use **Debug as procedure**:

- **Function** vira procedure temporária; o `RETURN` aparece como parâmetro
  `OUT` (`PARAMETRO_RETORNO_FUNCAO`).
- **Trigger** vira procedure cujas colunas `NEW.`/`OLD.` se tornam parâmetros
  `IN` com o tipo real da tabela.
- Para preencher esses parâmetros sem digitar tudo, use **Preencher a partir
  do DML** no painel de parâmetros:
  - `INSERT` → `NEW.*` com os literais; colunas ausentes usam o default
    (`AUTO_INCREMENT` = 0, `CURRENT_TIMESTAMP`/`CURDATE`/`CURTIME`).
  - `UPDATE` → `OLD.*` lidos pela linha do `WHERE` e `NEW.*` avaliando o `SET`.
  - `DELETE` → `OLD.*` com a linha atual.
  - Expressões e colunas geradas ficam manuais.
- **Events** têm o corpo convertido em procedure temporária (linhas
  preservadas).

## Editar código e reiniciar

Com a sessão pausada, o botão **Edit code** (lápis no cabeçalho do código)
transforma o próprio painel de código em um editor — sem abrir outra janela.
**Reiniciar com edições** reinicia a rotina **do início** com os valores atuais
dos parâmetros (locais voltam ao `DECLARE`); **Cancelar** volta ao código. O MySQL não troca o código de uma rotina em
execução, então isso é restart, não continuação no ponto. A definição
original do servidor continua sendo a restaurada no fim.

## Monitor e cópia

Enquanto o depurador existe, a janela principal mostra uma faixa no topo com a
rotina, o estado e o botão **Voltar ao depurador** — não é preciso procurar o
chip do rodapé. O botão **Monitor**, no depurador, faz o caminho inverso: leva
ao editor principal já na rotina, ativa a conexão, abre a aba se preciso e rola
até a linha pausada (destacada). As cópias do
debugger (result set, pilha, trace) usam o clipboard do sistema mesmo com a
janela em segundo plano.

## Timeline e replay

A **Timeline** registra cada evento. Clicar num evento mostra o snapshot
daquele momento nos Locals (marcado *Historical*); as setas navegam e o `X`
volta ao estado atual.

O botão **Rewind** (com um evento selecionado e a sessão pausada) reexecuta a
rotina do início restaurando parâmetros e variáveis locais daquele snapshot e
**pausa na N-ésima ocorrência** da instrução — por exemplo, a 3ª volta do
corpo de um `WHILE`. Efeitos não determinísticos (`NOW()`, `RAND()`, escritas
de outra conexão) podem divergir do original.

## Segurança e travas

- A sessão faz **ROLLBACK** no fim, salvo se você marcar *Do not ROLLBACK*.
- A conexão e o banco depurados ficam travados enquanto houver sessão ativa
  (`running`/`paused`); outras conexões seguem livres para consulta.
- Só uma janela de debug por vez; `GET_LOCK` por `banco.rotina` impede outra
  instância do app de depurar a mesma rotina.
- Conexões `debug-*` tentam `SET SESSION sql_log_bin=0` e a janela mostra o
  estado do binlog.

## Limites conhecidos

- Funções e triggers no disparo real não pausam (modo trace).
- SQL dinâmico (`PREPARE`/`EXECUTE`) é caixa-preta: os checkpoints ficam ao
  redor.
- DDL, `TRUNCATE` e `COMMIT` dentro da rotina não são desfeitos pelo rollback.
- O replay depende de a rotina ser determinística para repetir o mesmo
  caminho.

Detalhes técnicos: [janela do depurador](../debugger-ui.md) ·
[limites](../debugger-limites-e-melhorias.md) · [pendências](../debugger-pendencias.md).
