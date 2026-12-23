# Prints do README

Imagens usadas no README e nos documentos de recursos/instalação. Mantenha os
nomes fixos; o README referencia as telas principais e o bloco está entre os
marcadores `<!-- INICIO: prints -->` e `<!-- FIM: prints -->`.

> **Capturas principais atualizadas em 23/12/2026**; o print de atualização
> mostra a versão **0.91.0** e a barra superior já inclui os botões de **Users**,
> **FLUSH** e **Lista de processos**. As imagens de SSH foram mantidas de
> 14/12/2026; o formulário já usa a sidebar **Conexão/SSH/SSL-TLS**. O roteiro
> abaixo continua valendo para futuras recapturas; a seção **Telas** do README
> não precisa mudar.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `tela-principal-default.png` | Tela completa no tema padrão **oh-my-SQL** (claro) |
| `tela-principal-dark.png` | A mesma tela no tema **oh-my-SQL (Dark)** |
| `comparacao-linhas.png` | Diálogo **Compare selected rows**, com 3 linhas e os campos diferentes destacados |
| `tela-ssh-tunel.png` | Conexão SSH com jump, aba Local Demo e dock **Active tunnels** (porta 13310) |
| `tela-ssh-perfil.png` | Formulário de conexão com SSH server, chave no cofre e jump host |
| `tela-editor-maiusculas.png` | Editor SQL com palavras-chave convertidas para maiúsculas |
| `tela-atualizacao.png` | Diálogo de atualização com notas, **Download and install**, **Later** e **Skip this version** |

## Roteiro para recapturar

1. Use uma janela de **1440×900** (a captura é feita pelo conteúdo do app).
2. Crie um banco **fictício** `ohmy_demo` e a tabela `demo_clientes` com
   `id`, `nome`, `email`, `cidade`, `status`, `valor`, `criado_em`, uma PK e um
   índice em `status`; insira ~18 linhas fictícias. Use o perfil **Local**
   apontando temporariamente para esse banco (o `base` do perfil) e restaure
   depois.
3. Abra uma conexão **Local** e, na árvore, expanda `ohmy_demo` → Tables →
   `demo_clientes` e depois **Columns**.
4. Execute:
   ```sql
   SELECT c.id,
          c.nome,
          c.email,
          c.cidade,
          c.status,
          c.valor
     FROM ohmy_demo.demo_clientes c
    WHERE c.status = 'ativo'
    ORDER BY c.nome;
   ```
5. Marque **3 linhas**, clique em uma célula para mostrar o foco e mantenha o
   limite em `500`.
6. Capture a tela nos temas **oh-my-SQL** (claro, padrão) e **oh-my-SQL
   (Dark)** (seletor de tema na barra superior).
7. No tema **oh-my-SQL (Dark)**, clique em **Compare** no rodapé e capture o
   diálogo como `comparacao-linhas.png`.
8. Substitua os arquivos em `docs/prints/`, mantendo os nomes. Não é necessário
   editar o README.

> As capturas usam apenas o banco fictício `ohmy_demo` e um servidor SSH local de
> teste. Não use conexões por túnel nem bases/dados reais nos prints.

## Novas capturas (SSH/editor/atualização)

Para refazer `tela-ssh-tunel.png`, `tela-editor-maiusculas.png`,
`tela-ssh-perfil.png` e `tela-atualizacao.png`:

1. Use um banco `ohmy_demo` fictício e um SSH local com jump para o teste.
2. Abra `SSH Demo (jump)` e `Local Demo` (ambos em `ohmy_demo`), ative a porta
   local `13310` e deixe a dock visível.
3. No formulário, confira a sidebar **Conexão/SSH/SSL-TLS** e abra a seção
   **SSH**; use hosts de teste (`127.0.0.1`) ou genéricos
   (`bastion.exemplo.com`, `jump.exemplo.com`) e a chave de teste.
4. Simule a atualização para a versão atual do `package.json` (ou a próxima
   versão) com notas reais do changelog (`tests/e2e/prints-driver.cjs` envia o
   evento `atualizacoes:estado` com versão e notas).
5. Mantenha os nomes dos arquivos; o README e este guia já apontam para eles.
