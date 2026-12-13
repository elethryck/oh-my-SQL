# Segurança

## Versões suportadas

Só a **última versão publicada** (GitHub Releases) recebe correções de
segurança. Versões antigas podem ter dependências ou correções pendentes.

## Como relatar uma vulnerabilidade

Use o **relatório privado de vulnerabilidade** do GitHub:

1. abra https://github.com/elethryck/oh-my-SQL/security/advisories/new;
2. descreva o problema, a versão, o sistema e os passos para reproduzir;
3. se possível, inclua um PoC mínimo.

O relatório fica privado até a correção ser publicada. Este é um projeto
mantido por uma pessoa, sem programa de recompensas e sem SLA — a resposta é
feita na melhor medida possível, normalmente em alguns dias.

Não abra issue pública para falhas exploráveis.

## O que está no escopo

- O aplicativo desktop (Electron) e a ponte `preload`/IPC.
- Execução de SQL, editor, grade, árvore, dump/importação/cópia de banco.
- Túnel SSH (incluindo `known_hosts`/fingerprint) e TLS do MySQL.
- Atualizações (download/instalação) e integridade dos artefatos publicados.

## O que não está no escopo

- Vulnerabilidades do **servidor MySQL/MariaDB** ou de bibliotecas de
  terceiros: reporte ao projeto de origem (mas avise se o app precisar mudar).
- Servidores de teste deliberadamente inseguros (por exemplo `secure_auth=0`
  para `mysql_old_password`), que existem para compatibilidade com legado.
- Avisos do SmartScreen por ausência de assinatura de código — é uma limitação
  conhecida e documentada em [`docs/verificacao.md`](docs/verificacao.md).

## Práticas de segurança do projeto

- Senhas, chaves SSH e chaves de cliente TLS ficam no cofre do sistema
  (`safeStorage`) e **nunca** cruzam a ponte para o renderer.
- Sem telemetria: o app não envia dados de uso nem de conexão para servidores
  externos (a checagem de atualização consulta apenas o GitHub Releases).
- **TLS verificável** (`verificar_ca`/`verificar_identidade`) e **chave de host
  SSH** conferida contra `~/.ssh/known_hosts`.
- Janelas com `sandbox` + `contextIsolation` e CSP no build de produção.
- Releases geradas exclusivamente pelo GitHub Actions, com **SHA-256** e
  **atestação de proveniência** (build provenance).
- Dependências monitoradas (Dependabot) e análise estática (CodeQL).

## Verificação de um download

Passo a passo em [`docs/verificacao.md`](docs/verificacao.md).
