SET @total := 0;

SELECT @total := @total + valor,
       @@session.sql_mode,
       'texto; com ponto e virgula e SELECT falso',
       "outro FROM dentro"
  FROM vendas
 WHERE nome = 'a;bc'
   AND obs LIKE '%from%';

SELECT *
  FROM t
 WHERE x = 'it''s'
   AND y = "aspas;duplas";
