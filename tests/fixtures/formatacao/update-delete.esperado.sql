UPDATE produtos
   SET preco = preco * 1.1
 WHERE ativo = 1
   AND categoria IN ('a', 'b')
    OR estoque > 0;

DELETE FROM produtos
 WHERE criado_em < '2024-01-01'
   AND status <> 'vendido';
