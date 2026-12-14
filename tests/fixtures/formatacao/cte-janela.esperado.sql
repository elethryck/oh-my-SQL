WITH ranked AS (SELECT id, valor, ROW_NUMBER() OVER (PARTITION BY categoria ORDER BY valor DESC) AS rn FROM produtos)
SELECT *
  FROM ranked
 WHERE rn <= 3;
