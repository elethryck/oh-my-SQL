update produtos set preco = preco * 1.1 where ativo = 1 and categoria in ('a', 'b') or estoque > 0;
delete from produtos where criado_em < '2024-01-01' and status <> 'vendido';
