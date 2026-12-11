# oh-my-SQL

Cliente SQL desktop para MySQL e MariaDB, com versões para **Windows** e
**Linux**.

Interface em inglês (padrão) ou português, temas próprios **oh-my-SQL** (padrão,
claro) e **oh-my-SQL (Dark)**, editor de temas e importação do VS Code/VSCodium.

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

## O que é

O oh-my-SQL é um cliente SQL desktop para MySQL e MariaDB, feito para o dia a
dia de quem trabalha com bancos: conectar, navegar nos objetos, escrever e
formatar SQL, editar resultados e cuidar de backup e importação.

O projeto é open source e nasceu para uso pessoal. A documentação procura ser
direta e proporcional ao uso, sem tratar o aplicativo como um produto comercial.

## Diferenciais

- **Debug de rotinas** — trace de procedures e events com pausa, passo a passo
  (inclusive step into sob demanda), breakpoints, pilha, watches e avaliação de
  expressões; functions e triggers rodam em modo trace. Está em desenvolvimento
  e ainda **não faz parte do release 0.75.0**.
- **Comparação de linhas** — marque registros na grade e veja lado a lado apenas
  os campos diferentes, inclusive com edições pendentes.
- **Workspace sob controle** — salvar e restaurar independentes, descarte,
  proteção a cada execução e recuperação após queda abrupta.
- **SSH com jump host e porta local** — túnel para o banco e opção de expor a
  mesma conexão para ERP ou scripts.
- **Temas e editor de tema** — temas nativos, importação do VS Code/VSCodium e
  prévia ao vivo.
- **Operações seguras** — execução de scripts DDL com restauração de objetos e
  backup portátil `.ohmysql` com senha.

Detalhes funcionais em [Recursos e diferenciais](docs/recursos.md).

## Estado atual

**Versão 0.75.0** — atualizada em 09/12/2026 e validada contra um MariaDB 11.8.8
real. O debugger também foi validado em MySQL 5.1.37, 5.5.62 e 8.0.46, com SQL
compatível com MySQL 5.1.

- Windows 10/11 (x64) e Linux (x64): AppImage, `.deb` e `.rpm`; no Windows,
  instalador NSIS ou portable.
- MySQL 5.1+ e MariaDB 5.5+; conexão com SSL/TLS liga/desliga.
- Debugger em desenvolvimento: functions/triggers em modo trace, events como
  procedure temporária e restauração automática da rotina original.

Limitações e próximos passos em [Limitações e roadmap](docs/limitacoes.md).

## Instalação

Baixe a versão mais recente em
[GitHub Releases](https://github.com/elethryck/oh-my-SQL/releases). Os assets
publicados são:

- **Windows**: instalador NSIS (`.exe`) ou portable (`.zip`).
- **Linux**: AppImage, `.deb` (Debian/Ubuntu) ou `.rpm` (Fedora/openSUSE).

Requisitos resumidos: Windows 10/11 x64, Linux x64, servidor MySQL 5.1+ ou
MariaDB 5.5+. Para desenvolver, use Node.js 22.12+ e npm 10+.

Instruções completas, geração de instaladores e atualização em
[Instalação](docs/instalacao.md).

## Primeiros passos

1. Abra o app e clique em **Nova conexão** (ou use `Ctrl+K`) para cadastrar um
   servidor.
2. Selecione o banco na árvore e abra uma consulta com `Ctrl+T`.
3. Escreva o SQL e execute a seleção ou a instrução do cursor com `F9` ou
   `Ctrl+Enter`.
4. Use o menu de contexto da árvore para abrir tabelas, editar objetos ou
   iniciar o debug de uma rotina. Breakpoints ficam no gutter do editor. `F1`
   mostra os atalhos.

O guia completo está em [Guia de uso](docs/guia-uso.md).

## Documentação

- [Índice da documentação](docs/README.md)
- [Instalação e atualização](docs/instalacao.md)
- [Guia de uso](docs/guia-uso.md)
- [Recursos e diferenciais](docs/recursos.md)
- [Limitações e roadmap](docs/limitacoes.md)
- [Arquitetura e identidade](docs/arquitetura.md)
- [Release](docs/release.md)
- [Debugger: janela e layout](docs/debugger-ui.md)
- [Debugger: limites e melhorias](docs/debugger-limites-e-melhorias.md)
- [Debugger: pendências e guardrails](docs/debugger-pendencias.md)
- [Debugger: POC histórico](docs/poc-trace-rotinas.md)
- [Prints e roteiro de captura](docs/prints/README.md)
- [Histórico de versões](CHANGELOG.md)

## Contribuindo

1. Abra uma issue descrevendo o problema ou a ideia.
2. Crie um branch a partir de `main`.
3. Rode `npm run typecheck` e `npm test` antes de abrir o pull request.
4. Descreva a mudança no `CHANGELOG.md`.

## Licença

Apache License 2.0. Veja [LICENSE](LICENSE) e [NOTICE](NOTICE).
