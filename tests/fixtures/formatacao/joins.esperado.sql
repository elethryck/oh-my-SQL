SELECT c.id,
       c.nome,
       p.descricao,
       m.nome AS marca
  FROM cadmer c
       LEFT JOIN marca m ON m.codigo = c.marca
       INNER JOIN cadmer_exportacao ce ON ce.id = c.id
 WHERE c.disponivel = 1
   AND (c.promocao = 0 OR c.estoque > 0)
 ORDER BY c.nome;
