---
name: in-app-help
description: Cria, expande e revisa a ajuda dentro do aplicativo oh-my-SQL (dialogo de Ajuda, F1): telas guiadas "Como funciona" / "Caso de uso" e grupos de atalhos, sempre em inglês e português. Usar quando o usuário pedir para melhorar explicações de ajuda in-app, documentar uma tela/função dentro do app, explicar como usar algo (debug, black box, avaliar expressão, parâmetros de trigger, etc.) ou criar uma tela nova de ajuda.
---

# Ajuda in-app (oh-my-SQL)

## Propósito

A ajuda exibida dentro do aplicativo (tecla `F1`, botões `?`) é parte do produto:
ela ensina o usuário a *usar* a função no momento em que ele precisa, sem sair
para docs externos. Textos genéricos de uma frase não cumprem esse papel — cada
tela precisa explicar **como funciona** (conceitos, mecânica, limitações) e dar
um **caso de uso** concreto, passo a passo.

## Arquitetura (onde mexer)

| Arquivo | O que é |
|---|---|
| `src/renderer/src/componentes/DialogoAjuda.tsx` | O diálogo: sidebar (busca + grupos de atalhos + seção Telas), renderização das seções e a busca. |
| `src/renderer/src/ajuda-telas.tsx` | Registro das telas: `TelaAjudaId`, `TelaAjuda { id, titulo, descricao, casoUso, icone }` e `TELAS_AJUDA`. |
| `src/shared/i18n.ts` | Todos os textos: chaves `help.*` (grupos/atalhos) e `help.screen.<id>.*` (telas), **sempre em inglês (padrão) E pt-BR** — o tipo `ChaveI18n` obriga os dois lados. |
| `src/renderer/src/componentes/DialogoDebug.tsx` | Superfície do debugger (`Painel*`, barra de controles, black box, Immediate Window, replay) — fonte da verdade do comportamento descrito. |

Renderização atual de uma tela: seção **Como funciona** = `descricao`;
seção **Caso de uso** (card destacado) = `casoUso`. Ambos são **um parágrafo
por bloco separado por `\n\n`** no texto i18n — o renderer quebra nesses
marcadores; não use quebras simples como formatação (o HTML colapsa espaços).

## Como criar a tela de ajuda de uma função/tela nova

1. **Verifique o comportamento no código** antes de escrever qualquer frase
   (componentes citados, handlers IPC, instrumentador). Nunca invente recurso,
   atalho, limite ou fluxo. Se algo não existe, não documente como se existisse.
2. **Registre a tela** em `ajuda-telas.tsx`:
   - adicione o id à união `TelaAjudaId` (minúsculo, sem acento);
   - adicione a entrada em `TELAS_AJUDA` com `titulo`, `descricao`, `casoUso`
     (chaves i18n) e um ícone lucide `size={14}` coerente com a tela.
3. **Escreva os textos** em `src/shared/i18n.ts`, no bloco en e no bloco pt-BR,
   com as chaves `help.screen.<id>.title`, `.desc` e `.use`.
4. **Ligue os pontos de entrada** (se fizer sentido):
   - `F1` global e o botão `?` da barra superior abrem a ajuda na tela atual
     (`telaInicial`);
   - botões `?` contextuais (Conexões, Favoritos, Configurações, janela de
     debug) já passam a tela correspondente — ao criar uma tela nova com
     botão contextual próprio, passe o id certo em `DialogoAjuda`;
   - a busca do diálogo indexa título+descrição+caso de uso da tela e
     ação+teclas do atalho: use os termos que o usuário realmente procuraria
     ("black box", "caixa-preta", "replay", "trigger") nos dois idiomas.
5. **Valide**: `npm run typecheck` (o tipo pega chave faltando num idioma),
   abra a ajuda (`F1`) nas duas línguas e confira a tela pela sidebar e pela
   busca. Rode `npm test` se tocou em código além dos textos.

## Como escrever cada seção

### Título

- Substantivo curto da tela/função ("Debugger", "Grade de resultados").
  Não é frase nem slogan.

### Como funciona (`descricao`)

Ordem que funciona (adapte ao assunto, sem virar manual técnico):

1. **O que é e como entra** — onde a função mora (janela separada, aba,
   painel), como o usuário chega nela e o que acontece ao abrir.
2. **Mecânica principal** — os controles centrais e o que cada um faz
   (botões, gestos, campos), na ordem em que o usuário os encontra.
3. **Conceitos que confundem** — explique o jargão na primeira menção e o
   comportamento não óbvio: ex.: o que a lista **Black box** faz no F7
   (pular a rotina como passo único), como a **Immediate Window** avalia
   expressões no frame pausado, como **parâmetros de trigger** são
   preenchidos (convertida em procedure: `NEW.*`/`OLD.*` viram parâmetros
   `IN` tipados; DML de teste pré-preenche a partir de INSERT/UPDATE/DELETE
   reais), o que o **replay** restaura (snapshot do evento) e seus limites
   (efeitos não determinísticos podem divergir).
4. **Limites e segurança honestos** — o que não faz (ex.: edição de código
   com restart não continua no ponto), rollback padrão, guardas de
   produção, travamentos enquanto ativo. Não suavize limitação conhecida.

Use parágrafos separados por `\n\n`, um por ideia. Frases curtas, voz ativa,
segunda pessoa quando natural ("Clique…", "Preencha…"). Sem marketing
("poderosa", "simplesmente"), sem repetir o README/CHANGELOG — aqui o texto
ensina a *operar*, lá ele apenas anuncia.

### Caso de uso (`casoUso`)

- Um cenário concreto e verossímil da área (com nomes reais do domínio do
  usuário quando fizer sentido), em 1–2 parágrafos curtos.
- Percorra o caminho feliz de ponta a ponta usando só recursos que o texto
  de "Como funciona" apresentou: onde entrou, o que preencheu, o que
  clicou, o que viu como resultado.
- Termine no benefício observável (o que a pessoa concluiu ou corrigiu),
  não em elogio à ferramenta.

## Atalhos (grupos da sidebar)

- Grupos vivem em `GRUPOS` no `DialogoAjuda.tsx`: `id`, `titulo`, `descricao`,
  `icone` e `itens: [{ acao (chave i18n), teclas }]`.
- Ao adicionar/mudar um atalho no app, atualize o grupo na mesma mudança —
  atalho documentado errado é pior que ausente. Confira a fonte real do
  keymap (`EditorSQL`, `atalhos-debug.ts`, handlers de janela) antes de
  escrever a tecla.
- Uma ação = uma linha por conjunto de teclas equivalentes; variantes
  (`F9`/`Ctrl+Enter`) vão no mesmo item, separadas por `/` na renderização.

## Regras que não se negociam

- **Nunca** string solta em componente: todo texto visível passa por
  `t('chave')`, com as duas línguas preenchidas.
- **Nunca** documentar comportamento não verificado no código/testes.
- Não prometa roadmap como se existisse; limitação conhecida vai declarada.
- Busca precisa encontrar a tela pelos termos naturais nos dois idiomas.
- Não duplicar o texto inteiro de um doc de `docs/` — a ajuda resume o
  suficiente para operar; o detalhe técnico continua no doc específico.

## Checklist antes de entregar

- [ ] Tela registrada em `ajuda-telas.tsx` com ícone coerente.
- [ ] Chaves `help.screen.<id>.*` completas em en e pt-BR, equivalentes em sentido.
- [ ] Descrição cobre entrada, mecânica, conceitos confusos e limites.
- [ ] Caso de uso concreto fecha o ciclo ponta a ponta.
- [ ] Busca encontra a tela pelos termos naturais (testar os dois idiomas).
- [ ] `typecheck` limpo; ajuda aberta via `F1` e pelo atalho contextual, se houver.
- [ ] Atalhos citados conferidos no keymap real.
