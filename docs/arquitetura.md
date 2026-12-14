# Arquitetura e identidade

## Estrutura

```
src/
  main/            processo principal (Node)
    index.ts       janela, menu, ciclo de vida
    ipc.ts         handlers IPC com resposta padronizada
    menu.ts        menu nativo da aplicação
    perfis.ts      perfis salvos + cifra de senha
    config.ts      preferências, idioma e cores personalizadas
    workspace.ts   sessões, abas e recuperação após queda
    fs-atomico.ts  gravação com .tmp + rename (workspace/config)
    favoritos.ts   favoritos de SQL
    backup.ts      backup portátil .ohmysql
    dialogo-nativo.ts trava global dos diálogos de arquivo
    dialogo-nativo-electron.ts wrappers modais de showOpenDialog/showSaveDialog
    arquivo.ts     abrir/salvar arquivos .sql
    atualizacoes.ts electron-updater e releases
    janela-debug.ts janela separada do debugger
    db/
      sessoes.ts   conexões mysql2, cancelamento por KILL QUERY
      metadados.ts information_schema (objetos, colunas, detalhes da tabela)
      consulta.ts  execução, serialização e limite de linhas
      edicao.ts    estrutura, tabelas e gravação transacional da grade
      designer.ts  estrutura completa para o designer de tabelas
      debug.ts     sessões, breakpoints e restauração do debugger
      debug-sql.ts schema e procedures do engine ohmy_dbg
      resultados.ts leitura incremental dos result sets do CALL
      ssh.ts       túnel SSH, jump host e porta local
      ssh-known-hosts.ts verificação da chave do host SSH
      binlog.ts    supressão de binlog por sessão no debug
      auth-old-password.ts plugin mysql_old_password
    dump/
      sql.ts       escape, INSERTs, DROP, DELIMITER
      banco.ts     dump completo do banco em streaming
      copiar.ts    cópia de objetos entre conexões/bancos
    importar/
      divisor.ts   divisão de scripts com DELIMITER
      sql.ts       importação em streaming
      csv.ts       importação CSV/TSV (lotes, tipos, erros)
    exportar/
      grade.ts     CSV, TXT, XML e XLSX do resultado
      insercoes.ts resultado como INSERTs
    temas/         importação de temas do VS Code/VSCodium
  preload/         ponte segura (contextBridge) → window.ohMySql
  shared/
    tipos.ts       contratos IPC e tipos de domínio
    i18n.ts        chaves EN/PT-BR
    sql.ts         divisão de instruções e detecção de DDL
    modelos-sql.ts scaffolds de CREATE
    designer-sql.ts validação e geração de CREATE/ALTER
    temas.ts       paletas da interface e da sintaxe
    cores.ts       validação e lista das cores personalizadas
    fontes.ts      fontes e tamanhos
    formatador-sql.ts formatação (F12)
    instrumentador-procedure.ts instrumentação do debugger
    trigger-insert.ts leitura do INSERT que preenche o mock de trigger
    atalhos-debug.ts presets de atalhos do debugger
    debug-guard.ts confirmação de hosts remotos no debug
    restauracao-script.ts recuperação de DDL por script
    tunel.ts       endereço/porta padrão da exposição SSH
    grade-colar.ts parser TSV da colagem na grade
    bancos.ts      lista de bancos por perfil
    csv.ts         parser/detecção de CSV/TSV e tipos
    tls.ts         opções ssl do mysql2 por modo/TLS
    known-hosts.ts parser de ~/.ssh/known_hosts
    lote-insercao.ts dimensiona INSERTs por max_allowed_packet
  renderer/        React 19 + Tailwind 4
    src/temas.ts       aplica a paleta como variáveis CSS
    src/editor-tema.ts tema do CodeMirror derivado da paleta
    src/componentes/   barra lateral, editor, grade, diálogos…
```

## Segurança

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` nas
  três janelas e CSP injetada no build de produção (`csp-producao`).
- O renderer nunca recebe a senha: só um booleano `temSenha`.
- Links externos são abertos no navegador do sistema, nunca dentro do app.
- TLS configurável por perfil (CA, mTLS e SNI, com verificação de identidade) e
  chave do host SSH conferida contra `~/.ssh/known_hosts`.
- O debug suprime o binlog apenas nas conexões da sessão (`sql_log_bin=0`), sem
  alterar o binlog global; conexão marcada como produção confirma instruções
  destrutivas antes de executar.

Pendência de endurecimento: assinatura de código dos instaladores
(Windows Authenticode / repositório APT assinado).

## Identidade

Os temas vivem em `src/shared/temas.ts` (paletas da interface e da sintaxe) e a
aplicação em `src/renderer/src/temas.ts`. Para trocar a marca, ajuste também:

1. `src/renderer/src/marca.ts` — nome, descrição e cores de conexão.
2. `package.json` (`name`, `productName`, `desktopName`) e `electron-builder.yml`
   (`appId`, `productName`, `shortcutName`).
3. `build/icon.png` (512×512) e `build/icon.ico`.
