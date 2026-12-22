# oh-my-SQL

Cliente SQL desktop para MySQL e MariaDB, com versões para **Windows** e
**Linux**.

Interface em inglês (padrão) ou português, temas próprios **oh-my-SQL** (padrão,
claro) e **oh-my-SQL (Dark)**, editor de temas e importação do VS Code/VSCodium.
Projeto open source, desenvolvido inicialmente para uso pessoal.

## Telas

<!-- INICIO: prints -->
<p align="center">
  <a href="docs/prints/tela-principal-default.png"><img src="docs/prints/tela-principal-default.png" width="49%" alt="Tela principal no tema oh-my-SQL (padrão, claro)"></a>
  <a href="docs/prints/tela-principal-dark.png"><img src="docs/prints/tela-principal-dark.png" width="49%" alt="Tela principal no tema oh-my-SQL (Dark)"></a>
</p>
<p align="center"><sub>Da esquerda para a direita: <b>oh-my-SQL</b> (padrão, claro) e <b>oh-my-SQL (Dark)</b>. A mesma tela mostra a árvore com Columns expandido, o editor, o rodapé de ações e o resultado com três linhas selecionadas. As capturas usam a conexão <b>Local</b> e o banco fictício <code>ohmy_demo</code>; nenhuma conexão por túnel ou base real aparece.</sub></p>

<p align="center">
  <a href="docs/prints/comparacao-linhas.png"><img src="docs/prints/comparacao-linhas.png" width="64%" alt="Diálogo de comparação de linhas"></a>
</p>
<p align="center"><sub>Comparação de linhas: campos com valores diferentes ficam destacados, com o valor de cada linha.</sub></p>
<!-- FIM: prints -->

## Diferenciais

- **Debug de rotinas** — debugger integrado para investigar procedures,
  functions, triggers e events, com execução passo a passo, breakpoints (inclusive de dados),
  logpoints, watches de expressão, valores inline, inspeção de JSON/BLOB,
  edição de variáveis e do código da rotina (com reinício), e replay de
  eventos da timeline. Functions também podem ser depuradas como procedure
  temporária. Chegou na 0.76.0 e evolui a cada versão.
- **Comparação de linhas** — marque registros na grade e veja lado a lado apenas
  os campos diferentes, inclusive com edições pendentes.
- **Plano de execução visual** — EXPLAIN em tabela (acesso, chave, linhas,
  custo), com alerta para produto cartesiano e filesort; em servidor antigo,
  o DML é explicado pela forma convertida em SELECT, sem executar nada.
- **Workspace sob controle** — salvar e restaurar independentes, descarte,
  proteção a cada execução e recuperação após queda abrupta.
- **SSH com jump host e encaminhamentos** — túnel para o banco, vários
  encaminhamentos pré-cadastrados `-L`/`-R` e opção de expor a mesma
  conexão para ERP ou scripts.
- **Temas e editor de tema** — temas nativos, importação do VS Code/VSCodium e
  prévia ao vivo.
- **Gerenciador de usuários** — contas e privilégios por escopo (global, banco,
  tabela/view, coluna, rotina), com o catálogo de privilégios lido do servidor
  (inclui dinâmicos do MySQL 8) e edição só das diferenças. Detalhes em
  [Gerenciador de usuários](docs/gerenciador-usuarios.md).
- **Diagnóstico e manutenção do banco** — detecta tabelas corrompidas ou marcadas
  como crashed, engines não transacionais, tabelas sem chave primária e fragmentação, e
  executa `CHECK`, `ANALYZE`, `OPTIMIZE` e `REPAIR` com prévia, progresso,
  cancelamento e relatório copiável. Detalhes no
  [guia de uso](docs/guia-uso.md#diagnóstico-e-manutenção-do-banco).
- **FLUSH do servidor** — monta visualmente comandos `FLUSH` de logs,
  privilégios, caches, status, replicação, estatísticas do MariaDB e tabelas
  (incluindo `WITH READ LOCK` e `FOR EXPORT`), com prévia do SQL, opções
  compatíveis com o servidor conectado e liberação de trava por `UNLOCK TABLES`.
  Detalhes em [FLUSH do servidor](docs/flush-servidor.md).
- **Lista de processos** — atalho na barra superior para `SHOW FULL PROCESSLIST`
  com filtro, opção de ocultar `Sleep`, atualização automática e
  `KILL QUERY`/`KILL` do processo selecionado com confirmação. Detalhes no
  [guia de uso](docs/guia-uso.md#lista-de-processos).
- **Operações seguras** — execução de scripts DDL com restauração de objetos,
  backup portátil `.ohmysql` com senha e confirmação antes de instruções
  destrutivas em conexão marcada como produção.

Detalhes funcionais em [Recursos e diferenciais](docs/recursos.md).

## Estado atual

**Versão 0.90.0** — atualizada em 22/12/2026 e validada contra MariaDB 12.3.4 e
11.8 reais. O debugger foi validado em MySQL 5.1.37, 5.5.62 e 8.0.46, com SQL
compatível com MySQL 5.1.

- Windows 10/11 (x64) e Linux (x64): AppImage, `.deb` e `.rpm`; no Windows,
  instalador NSIS ou portable.
- MySQL 5.1+ e MariaDB 5.5+; conexão com **TLS** (CA, mTLS e verificação de
  identidade) e túnel SSH com **known_hosts**.

Limitações e próximos passos em [Limitações e roadmap](docs/limitacoes.md).

## Instalação

Baixe a versão mais recente em
[GitHub Releases](https://github.com/elethryck/oh-my-SQL/releases). Os assets
publicados são:

- **Windows**: instalador NSIS (`.exe`) ou portable (`.exe`).
- **Linux**: AppImage, `.deb` (Debian/Ubuntu) ou `.rpm` (Fedora/openSUSE).

Requisitos resumidos: Windows 10/11 x64, Linux x64, servidor MySQL 5.1+ ou
MariaDB 5.5+. Para desenvolver, use Node.js 22.12+ e npm 10+.

Instruções completas, geração de instaladores e atualização em
[Instalação](docs/instalacao.md).

### Verificação do download

Cada release publica **SHA-256** (`SHA256SUMS.txt`) e uma **atestação de
proveniência** assinada pelo GitHub Actions:

```bash
sha256sum -c SHA256SUMS.txt                      # Linux
gh attestation verify <arquivo> --repo elethryck/oh-my-SQL
```

No Windows, o instalador **ainda não tem assinatura de código**: o SmartScreen
pode avisar. Confira o hash/proveniência e use **Mais informações → Executar
assim mesmo**. O passo a passo e a decisão sobre assinatura estão em
[Verificação](docs/verificacao.md) e
[Assinatura no Windows](docs/assinatura-windows.md). A política de assinatura
está em [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md) e a privacidade em
[PRIVACY.md](PRIVACY.md). Falhas de segurança: [SECURITY.md](SECURITY.md).

## Primeiros passos

1. Abra o app e clique em **Nova conexão** (ou use `Ctrl+K`) para cadastrar um
   servidor.
2. Selecione o banco na árvore e abra uma consulta com `Ctrl+T`.
3. Escreva o SQL e execute a seleção ou a instrução do cursor com `F9` ou
   `Ctrl+Enter`.
4. Use o menu de contexto da árvore para abrir tabelas e editar objetos. `F1`
   mostra os atalhos.

O guia completo está em [Guia de uso](docs/guia-uso.md).

## Documentação

- [Índice da documentação](docs/README.md)
- [Instalação e atualização](docs/instalacao.md)
- [Guia de uso](docs/guia-uso.md)
- [Recursos e diferenciais](docs/recursos.md)
- [Limitações e roadmap](docs/limitacoes.md)
- [Verificação do download](docs/verificacao.md)
- [Assinatura no Windows](docs/assinatura-windows.md)
- [Política de segurança](SECURITY.md)
- [Política de assinatura de código](CODE_SIGNING_POLICY.md)
- [Privacidade](PRIVACY.md)
- [Código de conduta](CODE_OF_CONDUCT.md)
- [Arquitetura e identidade](docs/arquitetura.md)
- [Release](docs/release.md)
- [Debugger](docs/README.md#debugger)
- [Prints e roteiro de captura](docs/prints/README.md)
- [Histórico de versões](CHANGELOG.md)

## Contribuindo

1. Abra uma issue descrevendo o problema ou a ideia.
2. Crie um branch a partir de `main`.
3. Rode `npm run typecheck` e `npm test` antes de abrir o pull request.
4. Descreva a mudança no `CHANGELOG.md`.

## Licença

Apache License 2.0. Veja [LICENSE](LICENSE) e [NOTICE](NOTICE).
