# Privacidade

O oh-my-SQL é um cliente SQL desktop. Ele **não coleta telemetria**, não cria
conta e não envia dados de uso para o autor.

## O que fica na sua máquina

Na pasta de dados do usuário (`~/.config/oh-my-SQL` no Linux,
`%APPDATA%/oh-my-SQL` no Windows):

- `perfis.json` — conexões salvas (pasta, cor, host, usuário). Senhas, chaves
  SSH e chaves de cliente TLS ficam cifradas pelo cofre do sistema
  (`safeStorage`); quando o usuário escolhe **não salvar a senha**, ela vive
  apenas na memória do processo.
- `favoritos.json`, `workspace.json`, `abas-conexao.json`,
  `debug-janela.json`, `config.json`, `temas.json` e o arquivo de
  `known_hosts` gerenciado pelo próprio app (o mesmo do `ssh`).
- Arquivos `.sql`, dumps, exports e backups **somente** nos caminhos que você
  escolher.

Nada disso é sincronizado ou enviado a terceiros.

## Quando o app acessa a rede

- **Seus servidores MySQL/MariaDB**: conexões diretas ou pelo túnel SSH que você
  configurou. O conteúdo das consultas vai apenas para o servidor escolhido.
- **Servidor SSH**: autenticação e encaminhamento de porta do túnel.
- **GitHub Releases**: verificação de atualização (versão, notas e download do
  instalador, se você aceitar). Como qualquer requisição HTTP, o GitHub vê o IP
  de origem; nenhum identificador do app é enviado.
- **Importação de temas**: leitura local das pastas do VS Code/VSCodium
  instaladas, quando você pede para importar um tema.

O app não envia SQL, resultados, credenciais, nomes de banco ou qualquer
metadado para o autor.

## Clipboard, arquivos e diálogos

- O clipboard do sistema é lido apenas no **Ctrl+V** dentro da grade e no
  **colar SQL** (ação explícita sua).
- Os diálogos nativos de abrir/salvar só acessam os arquivos que você escolher.
- O modo debug cria objetos temporários **no seu próprio servidor** e os remove
  ao encerrar (ver [`docs/poc-trace-rotinas.md`](docs/poc-trace-rotinas.md)).

## Atualizações

A verificação consulta o feed público do GitHub. O download só acontece depois
de você confirmar no diálogo de atualização. O instalador baixado é conferido
pelo `electron-updater` (hash do `latest.yml`) e, quando a assinatura for
habilitada, pela assinatura de código
([`CODE_SIGNING_POLICY.md`](CODE_SIGNING_POLICY.md)).

## Contato

Dúvidas de privacidade podem ser abertas como issue. Para assuntos sensíveis,
use o canal privado descrito em [`SECURITY.md`](SECURITY.md).
