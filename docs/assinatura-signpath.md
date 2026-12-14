# SignPath Foundation — candidatura e ativação

Plano para assinar os instaladores do Windows **sem custo**, pelo
[SignPath Foundation](https://signpath.org/). Enquanto a candidatura não é
aprovada, as releases seguem sem assinatura, com SHA-256 e proveniência
([`verificacao.md`](verificacao.md)).

## Pré-requisitos (o que já existe no repositório)

- Licença **OSI** sem licenciamento duplo: Apache-2.0 ([`LICENSE`](../LICENSE),
  [`NOTICE`](../NOTICE)).
- Código e releases públicos, gerados só pelo GitHub Actions.
- **Política de assinatura publicada** com papéis, aprovação e revogação:
  [`CODE_SIGNING_POLICY.md`](../CODE_SIGNING_POLICY.md).
- **Privacidade** publicada: [`PRIVACY.md`](../PRIVACY.md).
- **Código de conduta**: [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md).
- Sem código proprietário, sem malware, sem ferramentas de exploração.
- SHA-256 e atestação de proveniência em cada release.

## Como se candidatar

1. Leia os [termos](https://signpath.org/terms) e confirme que o projeto se
   enquadra (licença, propriedade do código, sem fins comerciais).
2. Preencha o formulário em https://signpath.org/apply com:
   - **Projeto**: `oh-my-SQL` — cliente SQL desktop para MySQL/MariaDB
     (Electron), Windows e Linux;
   - **Repositório**: https://github.com/elethryck/oh-my-SQL;
   - **Licença**: Apache-2.0;
   - **Downloads**: https://github.com/elethryck/oh-my-SQL/releases;
   - **Artefatos**: instalador NSIS `.exe` e portable `.exe`;
   - **Política de assinatura**: link do `CODE_SIGNING_POLICY.md`;
   - **Privacidade**: link do `PRIVACY.md`.
3. Aguarde a análise. Para aplicativos executáveis eles avaliam **reputação**
   (releases, atividade, uso) — é o critério mais subjetivo e pode haver recusa.

> Todos os membros do projeto precisam de **MFA** no GitHub e no SignPath, e
> cada release assinada exige **aprovação manual**.

## Ativação (depois de aprovado)

1. Criar a organização/projeto no SignPath.io (`project-slug: oh-my-sql`).
2. Criar o **certificate profile** com o certificado da Fundação.
3. Criar a **artifact configuration** para os instaladores do Windows
   (`windows-installers`), com nome/versão do produto conferidos pelo
   `electron-builder`.
4. Criar a **signing policy** `release-signing`:
   - certificado da Fundação;
   - **aprovação manual** (1 aprovador, sem autoaprovação);
   - **trusted build system**: GitHub Actions;
   - **origin verification** ligada;
   - submitters: apenas o CI.
5. Guardar no GitHub:
   - secret `SIGNPATH_API_TOKEN` (token da organização);
   - variable `SIGNPATH_ORGANIZATION_ID`.
6. Ajustar o workflow (modelo abaixo).

### Modelo para o `.github/workflows/release.yml`

O fluxo muda de “empacotar → publicar” para
“empacotar → guardar sem assinatura → pedir assinatura → substituir → publicar”.
No job `build`, para `matrix.artifact == 'windows'`:

```yaml
      # 1) sobe o artefato não assinado para o SignPath buscar
      - name: Guardar artefatos sem assinatura
        if: matrix.artifact == 'windows'
        id: upload-sem-assinatura
        uses: actions/upload-artifact@v7
        with:
          name: windows-unsigned
          path: |
            dist/*.exe
            dist/*.blockmap

      # 2) pede a assinatura (aprovação manual no painel do SignPath)
      - name: Assinar com SignPath
        if: matrix.artifact == 'windows'
        uses: signpath/github-action-submit-signing-request@v2
        with:
          api-token: ${{ secrets.SIGNPATH_API_TOKEN }}
          organization-id: ${{ vars.SIGNPATH_ORGANIZATION_ID }}
          project-slug: oh-my-sql
          signing-policy-slug: release-signing
          artifact-configuration-slug: windows-installers
          github-artifact-id: ${{ steps.upload-sem-assinatura.outputs.artifact-id }}
          wait-for-completion-timeout-in-seconds: 900
          output-artifact-directory: signed

      # 3) substitui os arquivos e guarda o artefato final do release
      - name: Publicar artefato assinado
        if: matrix.artifact == 'windows'
        shell: bash
        run: |
          cp -f signed/*.exe dist/
          cp -f signed/*.blockmap dist/ 2>/dev/null || true

      - name: Guardar artefatos assinados
        if: matrix.artifact == 'windows'
        uses: actions/upload-artifact@v7
        with:
          name: windows
          path: |
            dist/*.exe
            dist/*.blockmap
            dist/latest.yml
```

O job `release` continua igual: baixa `windows` (agora assinado) e `linux` e
publica. O `SHA256SUMS.txt` é gerado depois da assinatura, então os hashes
passam a cobrir os arquivos assinados.

> **Limite inicial:** o instalador e o portable são assinados; o `.exe` do app
> dentro do pacote NSIS pode continuar sem assinatura até uma integração de
> *signing gateway* no `electron-builder`. Para o usuário final, o arquivo
> baixado (instalador) é o que importa no SmartScreen.

## O que muda depois de assinado

- O publisher exibido passa a ser **SignPath Foundation**.
- O instalador continua coberto por SHA-256 e proveniência.
- A política ([`CODE_SIGNING_POLICY.md`](../CODE_SIGNING_POLICY.md)) passa a
  valer integralmente; o README e as notas de release deixam de dizer que o
  app é “sem assinatura”.
- Atualizações de versão seguem o mesmo fluxo (aprovação manual por release).

## Se a candidatura for recusada

- Alternativa gratuita: **Microsoft Store (MSIX)** — a Store assina, mas é
  outro canal.
- Alternativa paga mais barata para pessoa física: **Certum Open Source**
  (€49/ano, uso não comercial).
- Detalhes das opções em [`assinatura-windows.md`](assinatura-windows.md).
