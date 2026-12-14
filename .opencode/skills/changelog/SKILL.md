---
name: changelog
description: Mantém o CHANGELOG.md do oh-my-SQL no formato por blocos (Novidades, Modificações, Correções, Segurança), com um bullet por mudança, data e arquivos afetados. Usar ao registrar qualquer mudança relevante, preparar notas de release ou revisar o histórico de versões.
---

# Changelog (oh-my-SQL)

## Quando usar

- Toda mudança relevante — recurso novo, correção, mudança de comportamento,
  dependência, infraestrutura de release — entra em `CHANGELOG.md` **antes** de
  ser considerada concluída (regra do `AGENTS.md`).
- Antes de uma release: revisar a seção da versão, conferir os blocos e
  sincronizar `package.json`, `README.md` e `docs/recursos.md`.
- Ao revisar o histórico: manter o estilo, não reescrever entradas antigas sem
  motivo.

## Estrutura da versão

```markdown
## 0.79.0 — 2026-12-13

### Novidades

- **Título curto** (2026-12-13): o que mudou e por que importa, em 1–3 linhas.
  `arquivo.ts`, `outro.tsx`.

### Modificações

- **Título curto** (2026-12-13): comportamento que mudou, com o antes/depois
  quando não for óbvio. `arquivo.ts`.

### Correções

- **Título curto** (2026-12-13): o sintoma, a causa e o efeito da correção.
  `arquivo.ts`; teste em `tests/...`.

### Segurança

- **Título curto** (2026-12-13): o risco e a mitigação. `arquivo.ts`.
```

**Ordem dos blocos:** Novidades → Modificações → Correções → Segurança (a mais
comum em notas de release; omita blocos vazios). Durante o desenvolvimento a
seção pode se chamar `## Não lançado`; ao publicar, renomeie para
`## <versão> — <data>` — o workflow de release extrai exatamente essa seção
como corpo da release e ela aparece no diálogo de atualização do app.

## Regras dos bullets

- **Um bullet por mudança.** Não junte assuntos diferentes na mesma linha.
- Comece com o **título em negrito**, seguido da **data** entre parênteses e de
  dois-pontos: `- **Paginação opcional** (2026-12-13): ...`.
- Explique **o que** mudou, **por que** (o problema/benefício) e, quando houver,
  o **limite** (exigência de versão, permissão necessária, caso não coberto).
- Termine com os **arquivos afetados** entre crases; cite o teste quando existir.
- Nunca use linguagem promocional nem prometa o que não foi entregue.
- Escreva em **português do Brasil**, mantendo identificadores, comandos e
  nomes de arquivo como estão no código.
- Sub-bullets (indentados com dois espaços) só para detalhes **da mesma**
  mudança — nunca para uma mudança nova.
- Notas reais também são a fonte do diálogo **Update**: prefira frases curtas e
  escaneáveis; blocos e bullets são obrigatórios (um parágrafo corrido vira
  texto único na tela).
- Entradas grandes e técnicas devem manter o detalhe no próprio bullet ou em um
  documento em `docs/` — o changelog aponta, não replica.

## Exemplos

Bom:

```markdown
- **Grade em tela cheia** (2026-12-13): o rodapé da grade e do texto ganhou o
  botão de expandir; o duplo clique no espaço vazio do rodapé faz o mesmo e
  ligar um modo recolhe o outro. `PainelConexao.tsx`, `GradeResultado.tsx`.
```

Ruim (assuntos misturados, sem data, sem arquivos):

```markdown
- Várias melhorias na grade e no editor e correções gerais.
```

## Checklist antes de publicar

1. `## <versão> — <data>` confere com `package.json`.
2. Blocos na ordem Novidades → Modificações → Correções → Segurança.
3. Cada bullet tem título, data e arquivos afetados.
4. Nada de “Não lançado” sobrando e nenhuma entrada duplicada.
5. `README.md` e `docs/recursos.md` citam a mesma versão.
6. A extração de notas do workflow (`^## <versão>`) encontra a seção e o corpo
   não começa vazio.
