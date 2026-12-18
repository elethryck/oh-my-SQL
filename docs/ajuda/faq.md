# Perguntas frequentes

> Este guia é um resumo para o site. O manual completo e atualizado está em [Guia de uso](../guia-uso.md).


## A conexão caiu sozinha e a aba ficou vermelha

Servidor reiniciou, `wait_timeout` derrubou a conexão ociosa ou a rede caiu.
A aba fica com o ícone quebrado e os botões de gerenciamento desabilitados:
use **Reconnect** na barra lateral (ou duplo clique na conexão em
`Ctrl+K`). Sessões de aba em execução são recriadas automaticamente na
próxima consulta.

## “Senha antiga” / MySQL 5.0 ou 5.1

Marque **Senha antiga** no perfil. O servidor precisa permitir
`mysql_old_password` (`secure_auth=0`) — é inseguro e serve só para legado.
O app também tenta `utf8`, porque o 5.1 não conhece `utf8mb4`.

## Conta nova do MySQL 8 não conecta sem TLS?

O app já envia `allowPublicKeyRetrieval` para obter a chave RSA pública do
servidor quando a conta usa `caching_sha2_password` sem TLS — usuários criados
com o plugin padrão conectam normalmente. Se o servidor exigir TLS por
política, configure o modo TLS em **SSL/TLS** no formulário de conexão.

## Minha rotina aparece como já instrumentada

Significa que uma sessão de debug anterior foi interrompida sem restaurar a
definição. Abra **Trace routine** de novo: o app limpa sessões órfãs antes de
começar. Em último caso, use **Restore** na janela de debug ou recrie a rotina
pelo DDL original.

## A edição da grade está desabilitada

Só dá para editar quando a tabela tem **chave primária** e **todas** as
colunas dela estão no resultado. Consultas com `JOIN`, `DISTINCT`, `GROUP BY`
ou funções normalmente perdem a chave — use `F8`/abrir a tabela pela árvore.

## O dump está lento

1. Prefira **INSERT em lote** (bulk).
2. Em servidor remoto, a conexão é comprimida automaticamente; se usar SSH,
   o túnel também comprime.
3. Meça o limite do link com `SELECT COUNT(*) FROM tabela` e
   `SELECT * FROM tabela LIMIT 1000` no editor — se o segundo já é lento, é
   rede/servidor, não o app.
4. Tabelas muito grandes: use *Structure only* num dump e os dados em outro,
   ou copie pelo diálogo **Copiar** com as duas conexões abertas.

## Onde fica o arquivo do dump?

Na pasta escolhida ao clicar **Exportar** — o diálogo abre na última pasta que
você usou para dumps. Se você cancelar, o app pergunta se mantém o parcial.

## O app guarda minha senha?

Só se você marcar **Salvar senha**. Ela é cifrada com o cofre do sistema
(`safeStorage`); sem a opção, fica apenas na memória desta execução e o app
pede de novo ao reabrir.

## Perdi os favoritos/workspace, como recuperar?

Use **Configurações → Backup** para importar seu `.ohmysql`. Ele leva perfis,
pastas, favoritos, workspace, configurações e temas — e pede reinício.

## Como levar tudo para outra máquina?

**Backup → Exportar** com uma passphrase, copie o `.ohmysql` e importe do
outro lado. Bancos não vão no pacote: use **Dump** para cada um.

## Atualizações

O app verifica no arranque (e a cada 24 h). Em *Configurações → Updates* há
**Check for updates** manual, e dá para pular uma versão específica. No
Windows o instalador roda silencioso; no Linux, AppImage/`.rpm`/`.deb` instalam
pelo próprio app.
