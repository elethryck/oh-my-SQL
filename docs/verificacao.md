# Verificar o download

O instalador do Windows **ainda não tem assinatura de código** (é um projeto
open source sem certificado). Como isso não pode ser escondido, o projeto publica
duas provas independentes em cada release:

- **SHA-256** dos binários, dos `latest*.yml` e do `SHA256SUMS.txt` em si
  (os `.blockmap` são atestados, mas não entram no arquivo de hashes), em
  `SHA256SUMS.txt`;
- **atestação de proveniência** (build provenance) gerada pelo GitHub Actions,
  que liga o binário a este repositório e ao commit/tag da release.

Verificar leva menos de um minuto e é a forma mais confiável de saber que o
arquivo baixado é o que foi construído aqui.

## 1. SHA-256

Baixe o `SHA256SUMS.txt` da mesma release e confira:

**Linux**

```bash
sha256sum -c SHA256SUMS.txt
# exemplo: oh-my-SQL-0.79.0-x64.AppImage: OK
```

**Windows (PowerShell)**

```powershell
Get-FileHash .\oh-my-SQL-0.79.0-setup-x64.exe -Algorithm SHA256
# compare a linha correspondente do SHA256SUMS.txt
```

O hash precisa bater exatamente. Se não bater, **não execute** o arquivo.

## 2. Atestação de proveniência

Com o [GitHub CLI](https://cli.github.com/) instalado:

```bash
gh attestation verify oh-my-SQL-0.79.0-setup-x64.exe --repo elethryck/oh-my-SQL
```

A saída mostra o workflow, o commit e o repositório que produziram o arquivo.
Também funciona para o `SHA256SUMS.txt` (o próprio arquivo de hashes é
atestado).

## 3. SmartScreen no Windows

Sem certificado, o Windows mostra **“O Windows protegeu o computador”** e o
publisher como desconhecido. Depois de conferir o SHA-256/proveniência:

1. clique em **Mais informações**;
2. confira o nome do arquivo;
3. clique em **Executar assim mesmo**.

O aviso tende a diminuir conforme o SmartScreen acumula reputação de downloads
da mesma identidade — mas isso depende do volume de instalações e do tempo, não
só do código.

## Por que não há assinatura ainda

Assinar exige um certificado de code signing, e os caminhos existentes hoje
(2026) são:

- **SignPath Foundation** — grátis para projetos open source, mas discricionário
  e, para aplicativos executáveis, exige reputação verificável do projeto;
- **Certum Open Source** — a partir de €49/ano, só para pessoa física e software
  não comercial;
- **Azure Artifact Signing** — US$ 9,99/mês, mas indivíduos só nos EUA/Canadá;
- **Microsoft Store (MSIX)** — grátis, mas é outro canal de distribuição;
- **OV/EV de CA tradicional** — US$ 100–500/ano, e o SmartScreen continua
  acumulando reputação (EV não dá mais confiança instantânea).

A decisão e o plano estão em
[Assinatura no Windows](assinatura-windows.md). Enquanto isso, checksums,
proveniência, releases só por CI, CSP/sandbox e o modelo de segurança
documentado são o que o projeto oferece para reduzir risco.

## Relatar um problema

Falhas de segurança devem ser relatadas em particular, conforme o
[`SECURITY.md`](../SECURITY.md).
