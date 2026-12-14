# Assinatura no Windows — opções e decisão

**Status:** o instalador do Windows **não é assinado**. O projeto não paga por
certificado; a estratégia é reduzir risco e construir confiança por outros meios
(até onde é gratuito) e tentar o programa open source do SignPath Foundation.

## O que a assinatura resolve (e o que não resolve)

- **Assinatura de código** prova quem publicou o arquivo e que ele não foi
  alterado desde a assinatura. No Windows, o publisher deixa de ser
  “desconhecido”.
- **SmartScreen** é outro mecanismo: a reputação é construída por volume e
  consistência de downloads, independentemente de o certificado ser OV ou EV
  (desde 2024 o EV não dá mais o bypass instantâneo que era anunciado). Um
  certificado novo **também** pode mostrar o aviso no início.
- **CA não exige “muitos usuários”**. Exige identidade (pessoa física ou
  empresa), documentos e, desde 2023, chave em HSM/token. O que aparece como
  “provar que tem gente usando” costuma ser o **SignPath Foundation** (reputação
  verificável para apps executáveis) ou o próprio SmartScreen.

## Opções em 2026

| Caminho | Custo | Quem pode | Publisher exibido | CI |
|---|---|---|---|---|
| **SignPath Foundation** | grátis | projeto OSS ativo, licença OSI, releases, MFA, aprovação manual; apps executáveis precisam de reputação verificável | SignPath Foundation | sim (ação oficial) |
| **Certum Open Source** | €49/ano (nuvem) | pessoa física, projeto público comprovável, uso não comercial (revoga se comercial) | “Open Source Developer” + seu nome | não oficial |
| **Azure Artifact Signing** | US$ 9,99/mês | organizações em EUA/Canadá/UE/UK/…; **indivíduos só EUA/Canadá** | sua identidade validada | sim |
| **Microsoft Store (MSIX)** | grátis | qualquer um que empacote MSIX e passe pela Store | a Store assina | — |
| **OV/EV de CA** | US$ 100–500/ano | pessoa física/empresa, com HSM/token | você/empresa | depende |

Referências oficiais: [Code signing options (Microsoft Learn)](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options)
e [SignPath Foundation](https://signpath.org/terms).

## Decisão

1. **Não pagar** para distribuir um projeto open source.
2. Tentar o **SignPath Foundation** quando o projeto tiver o que eles pedem.
3. Enquanto isso, publicar releases verificáveis e endurecer o app.

## O que já está pronto (grátis)

- **SHA-256** dos binários e `latest*.yml` (`SHA256SUMS.txt`) em cada
  release (`.blockmap`s são atestados, mas não hasheados).
- **Atestação de proveniência** (build provenance) dos binários e do arquivo de
  hashes, verificável com `gh attestation verify`.
- Releases geradas **só pelo GitHub Actions**, com tag conferida contra a versão
  do `package.json` e testes/engine bloqueando a publicação.
- **CSP** no build de produção e **sandbox** nas janelas.
- **CodeQL** (análise estática) e **Dependabot** (dependências).
- **SECURITY.md** com canal privado de relato.
- **Política de assinatura publicada** (`CODE_SIGNING_POLICY.md`), com papéis,
  aprovação manual e revogação; **privacidade** (`PRIVACY.md`) e **código de
  conduta** (`CODE_OF_CONDUCT.md`).
- Instruções de verificação em [verificacao.md](verificacao.md).

## Candidatura ao SignPath

O passo a passo, o modelo de workflow e a checklist estão em
[assinatura-signpath.md](assinatura-signpath.md).

## O que falta para a candidatura ao SignPath

- Publicar uma **política de assinatura** (o que é assinado, quem aprova,
  como o build é verificado) e linká-la no README e na página de download.
- Definir **papéis** (autor/revisor/aprovador) e exigir **MFA** em GitHub e
  SignPath.
- Integrar a assinatura no workflow de release via
  `signpath/github-action-submit-signing-request` (aprovação manual por
  release).
- Demonstrar **reputação**: releases regulares, README/guide, issues e uso
  público do app. É o critério mais subjetivo e o que pode levar a recusa.

Se o SignPath recusar por reputação, a alternativa gratuita é a **Microsoft
Store (MSIX)**; a paga mais barata para indivíduo é a **Certum Open Source**
(€49/ano), com a restrição de uso não comercial.
