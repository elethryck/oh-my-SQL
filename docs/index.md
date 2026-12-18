# oh-my-SQL

Cliente SQL desktop para **MySQL** e **MariaDB**, para Windows e Linux. É um
projeto open source feito para o dia a dia: conectar, navegar nos objetos,
escrever e executar scripts, editar dados na grade, exportar/importar e
**depurar procedures no servidor**.

![Tela principal](prints/tela-principal-default.png)

## Instalar

Baixe a versão mais recente na
[página de releases](https://github.com/elethryck/oh-my-SQL/releases):

| Sistema | Arquivo |
|---|---|
| Windows | `oh-my-SQL-Setup-*.exe` (instalador) ou `*-portable.exe` |
| Linux | `.AppImage`, `.deb` ou `.rpm` |

No AppImage, marque o arquivo como executável (`chmod +x`) e rode direto. O
`.deb` precisa de `libxcrypt-compat`; o AppImage não.

## Primeiros passos

1. **Nova conexão** (`Ctrl+K` abre a lista): informe host, porta, usuário,
   senha e bases. Marque **Salvar senha** se quiser que o app guarde no cofre
   do sistema.
2. **Escolha o banco** na árvore à esquerda. `Enter` abre tabela/rotina;
   `F6` edita o objeto; `Ctrl+F` filtra o que está focado.
3. **Escreva o SQL** e rode com `F9` (seleção → instrução sob o cursor →
   documento) ou `Shift+F9` para o script inteiro. `F8` executa já em
   modo de edição da grade; `F12` formata.
4. **Veja o resultado** na grade: clique numa célula e edite; `Salvar` aplica
   as mudanças numa transação.

## Guia por assunto

- [Primeiros passos e telas](ajuda/primeiros-passos.md) — conexões, pastas,
  produção, árvore, editor e grade.
- [Depurador](ajuda/debugger.md) — breakpoints, passos, black box, Immediate
  Window, parâmetros de trigger, replay e cobertura.
- [Dump, cópia e backup](ajuda/dump-backup.md) — exportar `.sql`, copiar banco,
  backup `.ohmysql`, importação.
- [Gerenciador de usuários](gerenciador-usuarios.md) — contas e privilégios
  por escopo.
- [FLUSH do servidor](flush-servidor.md) — `FLUSH` visual, compatibilidade e
  travas de tabela.
- [Atalhos](ajuda/atalhos.md) — referência rápida por área.
- [Perguntas frequentes](ajuda/faq.md) — senha antiga, conexão caindo, dump
  lento, túnel SSH.

## Recursos

- Abas por conexão, cada uma com suas consultas, histórico e grade.
- Árvore com filtro por grupo, contagem de linhas (estimativa `≈` no InnoDB e
  contagem exata sob demanda) e menus de contexto com as operações de DDL.
- Execução segura de scripts: comandos com DDL são aplicados com pré-voo e
  restauração dos objetos se algo falhar.
- Proteção para conexões de produção: aviso na aba e confirmação antes de
  instruções destrutivas.
- Depurador com passo a passo, breakpoints condicionais, logpoints,
  breakpoint de dados, avaliação de expressões, edição de variáveis e
  cobertura.
- Dump/backup com modo estrutura/dados, INSERT em lote, compressão de conexão
  em servidores remotos.
- Temas claros/escuros, com importação de temas do VS Code/VSCodium.

## Documentação técnica

Para quem contribui ou quer entender a implementação:

- [Arquitetura](arquitetura.md)
- [Recursos detalhados](recursos.md)
- [Guia de uso (completo)](guia-uso.md)
- [Depurador — janela e limitações](debugger-ui.md) ·
  [limites e melhorias](debugger-limites-e-melhorias.md) ·
  [pendências](debugger-pendencias.md)
- [POC do trace de rotinas](poc-trace-rotinas.md)
- [Release](release.md) · [Instalação](instalacao.md) · [Limitações](limitacoes.md)

## Licença

Apache License 2.0. O crédito é obrigatório: preserve os avisos de copyright e
o `NOTICE` em cópias e trabalhos derivados.
