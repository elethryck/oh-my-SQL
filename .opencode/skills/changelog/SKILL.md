---
name: changelog
description: Mantém o CHANGELOG.md do oh-my-SQL com notas de release curtas e voltadas ao usuário (Novidades, Modificações, Correções, Segurança), sem caminhos de arquivo ou detalhes internos. Usar ao registrar qualquer mudança relevante, preparar notas de release ou revisar o histórico de versões.
---

# Changelog (oh-my-SQL)

## Quando usar

- Toda mudança relevante — recurso novo, correção, mudança de comportamento,
  dependência, infraestrutura de release — entra em `CHANGELOG.md` **antes** de
  ser considerada concluída (regra do `AGENTS.md`).
- Antes de uma release: revisar a seção da versão, conferir os blocos e
  sincronizar `package.json`, `README.md` e `docs/recursos.md`.
- Ao revisar o histórico: manter o estilo das entradas antigas; não reescrever
  versões já publicadas sem motivo.

## Estrutura da versão

```markdown
## 0.79.0 — 2026-12-13

### Novidades

- **Título curto**: o que o usuário ganha, em 1–2 linhas.

### Modificações

- **Título curto**: o que mudou na prática, com antes/depois quando útil.

### Correções

- **Título curto**: o sintoma que o usuário via e como ficou.

### Segurança

- **Título curto**: o risco e a mitigação, sem detalhes de implementação.
```

**Ordem dos blocos:** Novidades → Modificações → Correções → Segurança (a mais
comum em notas de release; omita blocos vazios). Durante o desenvolvimento a
seção pode se chamar `## Não lançado`; ao publicar, renomeie para
`## <versão> — <data>` — o workflow de release extrai exatamente essa seção
como corpo da release e ela aparece no diálogo de atualização do app.

## Regras dos bullets

- **Um bullet por mudança.** Não junte assuntos diferentes na mesma linha.
- Comece com o **título em negrito** e dois-pontos: `- **Título curto**: ...`.
- Fale do **usuário e do resultado**: o que ele passa a fazer, o que mudou no
  comportamento ou o que deixou de falhar, em frases curtas e escaneáveis.
- **Não cite arquivos, caminhos, testes, contagens de teste, funções internas
  ou nomes de componentes.** Esses detalhes técnicos ficam no commit, no PR e
  na documentação de `docs/`, não nas notas que o usuário lê no app.
- Pode citar comandos, SQL, atalhos e nomes de telas/botões quando ajudam o
  usuário a entender o recurso (`SHIFT+F9`, `KILL QUERY`, `UNLOCK TABLES`).
- Explique **por que/para que** quando não for óbvio, sem linguagem promocional
  nem prometer o que não foi entregue.
- Escreva em **português do Brasil**, mantendo comandos e identificadores como
  estão no produto.
- Sub-bullets só para detalhes da mesma mudança — nunca para uma mudança nova.
- As notas são a fonte do diálogo **Update**: prefira uma ou duas linhas por
  bullet, sem parágrafos corridos.
- Detalhes técnicos extensos ficam em `docs/`; o changelog pode apontar para o
  documento quando o usuário precisar saber mais.

## Exemplos

Bom:

```markdown
- **Grade em tela cheia**: o rodapé da grade e do texto ganhou o botão de
  expandir; o duplo clique no espaço vazio do rodapé faz o mesmo e ligar um
  modo recolhe o outro.
- **Login no MySQL 8 sem TLS**: contas novas com `caching_sha2_password`
  conectam normalmente.
```

Ruim (detalhes internos, arquivos e testes que o usuário não precisa ver):

```markdown
- **Grade em tela cheia** (2026-12-13): `PainelConexao.tsx` e
  `GradeResultado.tsx` passaram a usar `resultadoExpandido`; testes em
  `tests/grade.test.ts` (3).
```

## Checklist antes de publicar

1. `## <versão> — <data>` confere com `package.json`.
2. Blocos na ordem Novidades → Modificações → Correções → Segurança.
3. Bullets curtos, voltados ao usuário, sem arquivos/testes/detalhes internos.
4. Nada de “Não lançado” sobrando e nenhuma entrada duplicada.
5. `README.md` e `docs/recursos.md` citam a mesma versão.
6. A extração de notas do workflow (`^## <versão>`) encontra a seção e o corpo
   não começa vazio.
