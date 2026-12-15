-- Base de testes do EXPLAIN visual (não destrutiva para dados reais:
-- é um banco sintético para o MariaDB/MySQL local de desenvolvimento).
--
-- Como (re)criar no servidor descartável (porta 3308):
--   mysql -h127.0.0.1 -P3308 -uroot < tests/fixtures/explain-teste.sql
--
-- Desenho pensado para os cenários do recurso:
--   * pedidos.cliente_id e itens_pedido.produto_id TÊM índice (ref/eq_ref);
--   * enderecos.cliente_id NÃO tem índice (LEFT JOIN cai em join buffer);
--   * contas_receber.venda_pagamento_id é espelho de FK sem índice próprio
--     no lado do pagamento? não: venda_pagamentos.id é PK (eq_ref), e
--     contas_receber.data_prevista tem índice (possible_keys sem uso);
--   * 50 categorias × 800 produtos servem ao CROSS JOIN sem explodir custo.

DROP DATABASE IF EXISTS explain_teste;
CREATE DATABASE explain_teste CHARACTER SET utf8mb4;
USE explain_teste;
SET SESSION max_recursive_iterations = 100000;

CREATE TABLE categorias (
  id INT PRIMARY KEY AUTO_INCREMENT,
  nome VARCHAR(60) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE clientes (
  id INT PRIMARY KEY AUTO_INCREMENT,
  nome VARCHAR(100) NOT NULL,
  cidade VARCHAR(60),
  categoria_fav INT,
  INDEX idx_cidade (cidade)
) ENGINE=InnoDB;

CREATE TABLE produtos (
  id INT PRIMARY KEY AUTO_INCREMENT,
  nome VARCHAR(100) NOT NULL,
  categoria_id INT NOT NULL,
  preco DECIMAL(10,2) NOT NULL,
  INDEX idx_cat (categoria_id),
  INDEX idx_preco (preco)
) ENGINE=InnoDB;

CREATE TABLE pedidos (
  id INT PRIMARY KEY AUTO_INCREMENT,
  cliente_id INT NOT NULL,
  vendedor VARCHAR(60),
  total DECIMAL(12,2) NOT NULL DEFAULT 0,
  criado DATE NOT NULL,
  INDEX idx_cliente (cliente_id),
  INDEX idx_criado (criado)
) ENGINE=InnoDB;

CREATE TABLE itens_pedido (
  id INT PRIMARY KEY AUTO_INCREMENT,
  pedido_id INT NOT NULL,
  produto_id INT NOT NULL,
  qtd INT NOT NULL,
  INDEX idx_pedido (pedido_id),
  INDEX idx_produto (produto_id)
) ENGINE=InnoDB;

-- enderecos.cliente_id propositalmente SEM índice: cenário de join buffer.
CREATE TABLE enderecos (
  id INT PRIMARY KEY AUTO_INCREMENT,
  cliente_id INT NOT NULL,
  uf VARCHAR(2) NOT NULL,
  INDEX idx_uf (uf)
) ENGINE=InnoDB;

CREATE TABLE venda_pagamentos (
  id INT PRIMARY KEY AUTO_INCREMENT,
  forma VARCHAR(20) NOT NULL,
  valor DECIMAL(12,2) NOT NULL
) ENGINE=InnoDB;

-- Espelho do formato que motivou a revisão visual: LEFT JOIN por PK com
-- possible_keys de data_prevista não usado (ALL + Using where).
CREATE TABLE contas_receber (
  id INT PRIMARY KEY AUTO_INCREMENT,
  cliente_id INT NOT NULL,
  venda_pagamento_id INT NULL,
  valor DECIMAL(12,2) NOT NULL,
  data_prevista DATE NOT NULL,
  data_recebimento DATE NULL,
  INDEX idx_data_prevista (data_prevista),
  INDEX idx_cliente (cliente_id)
) ENGINE=InnoDB;

INSERT INTO categorias (nome)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 50)
SELECT CONCAT('categoria ', n) FROM seq;

INSERT INTO clientes (nome, cidade, categoria_fav)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 2000)
SELECT CONCAT('cliente ', n),
       ELT(1 + n % 8, 'Sao Paulo', 'Rio de Janeiro', 'Curitiba', 'Belo Horizonte',
                  'Porto Alegre', 'Recife', 'Salvador', 'Fortaleza'),
       1 + n % 50
FROM seq;

INSERT INTO produtos (nome, categoria_id, preco)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 800)
SELECT CONCAT('produto ', n), 1 + n % 50, ROUND(1 + n % 400 + (n % 97) / 100, 2)
FROM seq;

INSERT INTO pedidos (cliente_id, vendedor, total, criado)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 20000)
SELECT 1 + n % 2000,
       ELT(1 + n % 6, 'ana', 'bruno', 'carla', 'diegao', 'elisa', 'fabio'),
       ROUND(n % 5000 / 10, 2),
       DATE_SUB(CURDATE(), INTERVAL n % 700 DAY)
FROM seq;

INSERT INTO itens_pedido (pedido_id, produto_id, qtd)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 40000)
SELECT 1 + n % 20000, 1 + n % 800, 1 + n % 5 FROM seq;

INSERT INTO enderecos (cliente_id, uf)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 3000)
SELECT 1 + n % 2000, ELT(1 + n % 5, 'SP', 'RJ', 'PR', 'MG', 'RS') FROM seq;

INSERT INTO venda_pagamentos (forma, valor)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 3000)
SELECT ELT(1 + n % 4, 'boleto', 'pix', 'cartao', 'dinheiro'), ROUND(n % 900 / 10 + 1, 2)
FROM seq;

INSERT INTO contas_receber (cliente_id, venda_pagamento_id, valor, data_prevista, data_recebimento)
WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 5000)
SELECT 1 + n % 2000,
       CASE WHEN n % 7 = 0 THEN NULL ELSE 1 + n % 3000 END,
       ROUND(n % 800 / 10 + 1, 2),
       DATE_SUB('2026-01-01', INTERVAL n % 900 DAY),
       CASE WHEN n % 3 = 0 THEN NULL ELSE DATE_SUB('2026-01-01', INTERVAL n % 800 DAY) END
FROM seq;

ANALYZE TABLE categorias, clientes, produtos, pedidos, itens_pedido, enderecos,
              venda_pagamentos, contas_receber;

SELECT (SELECT COUNT(*) FROM clientes)     AS clientes,
       (SELECT COUNT(*) FROM produtos)     AS produtos,
       (SELECT COUNT(*) FROM pedidos)      AS pedidos,
       (SELECT COUNT(*) FROM itens_pedido) AS itens,
       (SELECT COUNT(*) FROM contas_receber) AS contas_receber;

-- Cenários do recurso EXPLAIN nas abas 9-11 da instância de teste:
--   9  UPDATE multi-tabelas (EXPLAIN nativo; recurso não executa)
--  10  DELETE multi-tabelas (EXPLAIN nativo; recurso não executa)
--  11a SELECT ... WHERE id IN (SELECT ... GROUP BY ...) — subquery materializada
--  11b SELECT ... FROM (SELECT ... JOIN ...) d GROUP BY d.cidade — derivada mesclada
-- As consultas literais estão nas abas da instância em
-- /tmp/opencode/explain-teste-userdata (workspace.json).
