# Dump, cópia e backup

> Este guia é um resumo para o site. O manual completo e atualizado está em [Guia de uso](../guia-uso.md).


## Dump do banco (`.sql`)

Na barra superior, **Backup** abre o diálogo de dump da conexão/banco ativo.

- **Objetos**: escolha tabelas, views, procedimentos, funções, triggers e
  eventos. O filtro é só de visualização — **Check all** e **Uncheck all** agem
  apenas nos objetos visíveis no filtro (os escondidos mantêm a seleção), e o
  contador mostra “N de M objetos selecionados”.
- **Modo**: *Structure only*, *Data only* ou *Structure and data*.
- **Opções**: **usar banco de dados** (`USE` e nomes qualificados
  `banco.tabela`; desmarcada, o dump não inclui `USE` nem o nome do banco nos
  objetos), `DROP` antes de recriar, `FOREIGN_KEY_CHECKS=0`, ignorar
  `DEFINER`, converter BLOB para HEX, versão do servidor e
  `max_allowed_packet` (aumenta no início e restaura no fim; exige `SUPER`).
  `CREATE DATABASE` não é incluído; o dump exporta tabelas/rotinas/eventos
  antes das views e os triggers por último.
- **INSERTs**: uma linha por comando ou **bulk** (500 linhas por `INSERT`) —
  bulk é bem mais rápido e gera arquivo menor.
- O destino é escolhido ao clicar **Exportar**; ele abre na última pasta usada
  para dumps.

As opções escolhidas são **lembradas** para os próximos dumps.

### Cancelar

Ao cancelar, o app pergunta se você quer **manter o arquivo parcial** (padrão)
ou descartar. Mantendo, o arquivo recebe um trailer avisando que o dump foi
interrompido — útil para aproveitar o que já saiu.

### Desempenho

O dump lê com `SELECT *` em streaming (sem `ORDER BY`) numa **conexão
dedicada**, grava em blocos e mostra linhas/MB a cada meio segundo. Em
servidor remoto a conexão usa **compressão do protocolo MySQL**, o que costuma
dar ganho de várias vezes. Se ainda estiver lento, o gargalo é a banda ou o
servidor — não a escrita.

## Copiar banco

**Copiar** replica objetos entre duas conexões abertas (ou duas bases na mesma
conexão), criando o banco de destino se preciso. Estrutura via `SHOW CREATE`
(com reescrita do nome do banco e `DEFINER` opcional) e dados em streaming com
INSERT em lote. Também tem progresso e cancelamento.

## Backup do app (`.ohmysql`)

Em **Configurações → Backup** você exporta um pacote com perfis (com senhas
decifradas), pastas/cores, favoritos, workspace, configurações e temas.

- O arquivo é JSON + gzip + AES-256-GCM, com chave derivada por `scrypt` da
  sua passphrase (mínimo 8 caracteres) — guarde a passphrase, sem ela o
  arquivo não abre.
- A importação **substitui** os dados atuais e pede reinício.
- É o caminho para levar tudo para outra máquina.

![Atualização](../prints/tela-atualizacao.png)

## Importar SQL

Se o arquivo tiver `USE \`banco\`` e o banco ainda não existir no servidor
(quando nenhum banco de destino foi escolhido), a importação cria o banco
automaticamente.

**Importar** executa um arquivo `.sql` grande com streaming, comando a
comando, respeitando `DELIMITER`, strings e comentários. Dá para parar no
primeiro erro e cancelar a qualquer momento.

## Exportar da grade

Na grade, o menu de exportação gera CSV (com BOM e `;`), XLSX, XML, TXT (TSV)
e `INSERTs` SQL com estrutura opcional. A exportação usa as linhas carregadas
— todas ou só as marcadas.
