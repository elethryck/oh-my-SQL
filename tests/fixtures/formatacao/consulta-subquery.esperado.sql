SELECT *
  FROM (SELECT id_prod, SUM(quant) AS q FROM itens WHERE id_compra IN (1, 2) GROUP BY id_prod ORDER BY id_prod) x
UNION ALL
SELECT *
  FROM (SELECT id_prod, 0 AS q FROM itens GROUP BY id_prod) y;
