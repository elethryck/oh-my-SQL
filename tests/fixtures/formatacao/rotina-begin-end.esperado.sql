-- Modelo sintético de rotina para o teste do formatador
DROP PROCEDURE IF EXISTS sincronizar_vendas;

CREATE DEFINER = `root`@`%` PROCEDURE sincronizar_vendas()
BEGIN
    /*
        comentario de exemplo
    */
    SET @@sql_mode = "";
    DELETE v.*
      FROM vendas v,
           clientes c
     WHERE v.cliente_id = c.id
       AND v.hash_registro <> c.hash_registro;
    INSERT INTO vendas (
      id,
      cliente_id,
      valor,
      qtd
    )
    SELECT c.id_loja,
           c.id,
           SUM(c.valor),
           COUNT(*) AS qtd
      FROM clientes_app c
           LEFT JOIN itens_pedido ip ON ip.cliente_id = c.id
     WHERE c.ativo = 1
       AND IF(c.tipo = 2, ip.valor > 0, c.id > 0)
     GROUP BY c.id_loja,
              c.id;
END;
