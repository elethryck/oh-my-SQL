# Prints do README

Imagens usadas na seção **Telas** do README. Mantenha os nomes fixos; o README
referencia estes caminhos e o bloco está entre os marcadores
`<!-- INICIO: prints -->` e `<!-- FIM: prints -->`.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `tela-principal-default.png` | Tela completa no tema **oh-my-SQL (Default Theme)** |
| `tela-principal-one-monokai.png` | A mesma tela no tema **One Monokai** |
| `tela-principal-one-light.png` | A mesma tela no tema **One Light** |
| `comparacao-linhas.png` | Diálogo **Compare selected rows**, com 3 linhas e os campos diferentes destacados |

## Roteiro para recapturar

1. Use uma janela de **1440×900** (a captura é feita pelo conteúdo do app).
2. Crie uma tabela de demonstração em `cortex`:
   `demo_clientes` com `id`, `nome`, `email`, `cidade`, `status`, `valor`,
   `criado_em`, uma PK e um índice em `status`; insira ~18 linhas fictícias.
3. Abra uma conexão **Local** e, na árvore, expanda `cortex` → Tables →
   `demo_clientes` e depois **Columns**.
4. Execute:
   ```sql
   SELECT c.id,
          c.nome,
          c.email,
          c.cidade,
          c.status,
          c.valor
     FROM cortex.demo_clientes c
    WHERE c.status = 'ativo'
    ORDER BY c.nome;
   ```
5. Marque **3 linhas**, clique em uma célula para mostrar o foco e mantenha o
   limite em `500`.
6. Capture a tela nos temas **oh-my-SQL (Default Theme)**, **One Monokai** e
   **One Light** (seletor de tema na barra superior).
7. No tema padrão, clique em **Compare** no rodapé e capture o diálogo como
   `comparacao-linhas.png`.
8. Substitua os arquivos em `docs/prints/`, mantendo os nomes. Não é necessário
   editar o README.
