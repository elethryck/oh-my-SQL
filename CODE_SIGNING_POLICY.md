# Política de assinatura de código

**Projeto:** oh-my-SQL — cliente SQL desktop para MySQL/MariaDB
**Repositório:** https://github.com/elethryck/oh-my-SQL
**Licença:** Apache-2.0 (sem licenciamento duplo ou componente proprietário)
**Mantenedor:** Eduardo P. Figueiredo ([@elethryck](https://github.com/elethryck))

Esta política descreve **como e por quem** os artefatos do projeto são assinados.
Ela vale a partir do momento em que a assinatura é habilitada; enquanto isso, as
releases são publicadas sem assinatura e verificáveis por SHA-256 e atestação de
proveniência (ver [`docs/verificacao.md`](docs/verificacao.md)).

## O que é assinado

- **Windows:** instalador NSIS (`oh-my-SQL-<versão>-setup.exe`) e a versão
  portable (`.exe`) publicados na release.
- Os artefatos Linux (AppImage, `.deb`, `.rpm`) ficam fora da assinatura de
  código do Windows; eles continuam cobertos por SHA-256 e proveniência.

Nada é assinado fora de uma release oficial: builds locais ou de pull request
não recebem assinatura.

## Como o build é verificado

1. A release é criada a partir de uma **tag `v*`** no repositório oficial.
2. O GitHub Actions confere se a versão do `package.json` é igual à da tag.
3. Typecheck, testes unitários e a suíte de integração do engine (MariaDB,
   MySQL 8, 5.7 e 5.5) precisam passar antes de empacotar.
4. O empacotamento (`electron-builder`) roda no próprio runner do GitHub
   Actions, a partir do commit tagueado; nenhum binário é enviado de fora.
5. Os binários e o `SHA256SUMS.txt` recebem **atestação de proveniência**
   (build provenance) do GitHub.
6. A assinatura é submetida ao provedor com **verificação de origem** e
   **build system confiável** (GitHub Actions), a partir do artefato gerado no
   passo 4.

## Quem aprova

- Cada release assinada exige **aprovação manual** do mantenedor no provedor de
  assinatura (SignPath), depois da conferência dos artefatos e das notas.
- A conta do mantenedor no GitHub e no provedor de assinatura usa **MFA**.
- A chave privada **nunca** é exportada: fica no HSM do provedor e a assinatura
  é feita por requisição.

### Papéis

| Papel | Pessoa | GitHub |
|---|---|---|
| Autor / revisor / aprovador | Eduardo P. Figueiredo | [@elethryck](https://github.com/elethryck) |

O projeto é mantido por uma pessoa. Se outros mantenedores forem adicionados,
esta tabela é atualizada **antes** de darem acesso à assinatura.

## Provedor

A assinatura é feita pelo **[SignPath Foundation](https://signpath.org/)**
(operado pela SignPath GmbH), que emite o certificado em nome da fundação e
verifica que o binário foi construído a partir deste repositório. O publisher
exibido pelo Windows é **SignPath Foundation** — a atribuição do provedor é
pública.

Alternativas pagas (Certum Open Source, Azure Artifact Signing, OV/EV) foram
avaliadas e descartadas por custo, conforme
[`docs/assinatura-windows.md`](docs/assinatura-windows.md).

## Revogação e incidentes

- Se a conta, o token de assinatura ou o processo de build forem comprometidos,
  as releases são **interrompidas** e a revogação do certificado é solicitada
  ao provedor.
- O incidente é divulgado nas releases e em um aviso de segurança
  ([`SECURITY.md`](SECURITY.md)).
- Releases anteriores não são reassinadas: uma versão nova é publicada.

## Privacidade

O app não coleta telemetria. O que é armazenado localmente, o que sai da
máquina e quando está em [`PRIVACY.md`](PRIVACY.md).

## Dúvidas

Abra uma issue no repositório ou use o canal privado de
[`SECURITY.md`](SECURITY.md) para assuntos sensíveis.
