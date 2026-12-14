alter table produtos_appshop add column hashcode varchar(32) default null;
ALTER TABLE t MODIFY COLUMN nome VARCHAR(100) NOT NULL, ADD INDEX idx_nome (nome), DROP COLUMN legado;
