CREATE PROCEDURE calcula_desconto(IN p_valor DECIMAL(10, 2), OUT p_final DECIMAL(10, 2))
BEGIN
    DECLARE vigger DECIMAL(10, 2) DEFAULT 0;
    SET @@sql_mode = "";
    IF p_valor >= 1000 THEN
        SET vigger = p_valor * 0.20;
    ELSEIF p_valor >= 500 THEN
        SET vigger = p_valor * 0.10;
    ELSE
        SET vigger = 0;
    END IF;
    SET p_final = p_valor - vigger;
    WHILE p_final > 100 DO
        SET p_final = p_final - 1;
    END WHILE;
    SELECT CASE WHEN p_final > 0 THEN 'ok' ELSE 'zerado' END AS situacao;

END;
