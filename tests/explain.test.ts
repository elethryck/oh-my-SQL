import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  converterParaExplain,
  parseExplainJson,
  parseExplainTabular
} from '../src/shared/explain.ts'

test('SELECT passa direto, sem conversão', () => {
  const r = converterParaExplain("SELECT * FROM t WHERE nome = 'x;set' ORDER BY id LIMIT 3;")
  assert.ok(r)
  assert.equal(r.convertida, false)
  assert.ok(r.consulta.startsWith('SELECT * FROM t'))
})

test('UPDATE vira SELECT com o mesmo FROM/JOIN/WHERE, sem SET/ORDER/LIMIT', () => {
  const r = converterParaExplain(
    "UPDATE LOW_PRIORITY IGNORE clientes c JOIN pedidos p ON p.cliente_id = c.id SET c.nome = 'a;b', p.total = 1 WHERE c.ativo = 1 ORDER BY c.id LIMIT 5"
  )
  assert.ok(r)
  assert.equal(r.convertida, true)
  assert.equal(
    r.consulta,
    'SELECT * FROM clientes c JOIN pedidos p ON p.cliente_id = c.id WHERE c.ativo = 1'
  )
})

test('UPDATE sem WHERE vira SELECT sem cláusula', () => {
  const r = converterParaExplain('UPDATE t SET a = 1')
  assert.ok(r)
  assert.equal(r.consulta, 'SELECT * FROM t')
})

test('DELETE vira SELECT; LIMIT some', () => {
  const r = converterParaExplain('DELETE FROM pedidos WHERE criado < \'2020-01-01\' LIMIT 10;')
  assert.ok(r)
  assert.equal(r.consulta, "SELECT * FROM pedidos WHERE criado < '2020-01-01'")
})

test('INSERT…SELECT explica só a consulta, cortando o ON DUPLICATE (não o ON do JOIN)', () => {
  const r = converterParaExplain(
    'INSERT INTO resumo SELECT c.id, COUNT(*) FROM clientes c JOIN pedidos p ON p.cliente_id = c.id GROUP BY c.id ON DUPLICATE KEY UPDATE total = VALUES(total)'
  )
  assert.ok(r)
  assert.equal(r.convertida, true)
  assert.ok(r.consulta.startsWith('SELECT c.id, COUNT(*) FROM clientes c JOIN pedidos p ON p.cliente_id = c.id'))
  assert.ok(!r.consulta.includes('DUPLICATE'))
})

test('INSERT…VALUES/SET e DDL não são explicáveis', () => {
  assert.equal(converterParaExplain('INSERT INTO t VALUES (1), (2)'), null)
  assert.equal(converterParaExplain('INSERT INTO t SET a = 1'), null)
  assert.equal(converterParaExplain('CREATE TABLE t (id INT)'), null)
  assert.equal(converterParaExplain('DROP TABLE t'), null)
  assert.equal(converterParaExplain('CALL sp_x()'), null)
})

test('SET dentro de subquery não confunde o UPDATE', () => {
  const r = converterParaExplain('UPDATE t SET a = (SELECT MAX(x) FROM u WHERE u.id = t.id) WHERE t.ativo = 1')
  assert.ok(r)
  assert.equal(r.consulta, 'SELECT * FROM t WHERE t.ativo = 1')
})

test('parse do JSON: árvore com custo da raiz e acesso ALL crítico', () => {
  const json = JSON.stringify({
    query_block: {
      select_id: 1,
      cost_info: { query_cost: '12.34' },
      table: {
        table_name: 'pedidos',
        access_type: 'ALL',
        rows_produced_per_join: 100,
        filtered: '10.00',
        using_filesort: true
      }
    }
  })
  const arvore = parseExplainJson(json)
  assert.ok(arvore)
  assert.equal(arvore.rotulo, 'Query')
  assert.deepEqual(arvore.detalhes, [{ chave: 'query_cost', valor: '12.34' }])
  assert.equal(arvore.filhos[0].rotulo, 'pedidos')
  assert.equal(arvore.filhos[0].severidade, 'critica')
})

test('parse do JSON: nested_loop vira filhos do Query, sem nó intermediário', () => {
  const json = JSON.stringify({
    query_block: {
      select_id: 1,
      nested_loop: [
        { table: { table_name: 'clientes', access_type: 'const', key: 'PRIMARY' } },
        { table: { table_name: 'pedidos', access_type: 'ref', key: 'idx_cliente', rows_produced_per_join: 5 } }
      ]
    }
  })
  const arvore = parseExplainJson(json)
  assert.ok(arvore)
  assert.deepEqual(arvore.filhos.map((f) => f.rotulo), ['clientes', 'pedidos'])
  assert.equal(arvore.filhos[0].severidade, 'ok')
})

test('parse do JSON inválido devolve null', () => {
  assert.equal(parseExplainJson('não é json'), null)
  assert.equal(parseExplainJson('[]'), null)
  assert.equal(parseExplainJson('{}'), null)
})

test('parse tabular: ALL é crítico e parent_id aninha', () => {
  const colunas = ['id', 'select_type', 'table', 'type', 'key', 'rows', 'Extra']
  const nos = parseExplainTabular(colunas, [
    ['1', 'PRIMARY', 'clientes', 'ALL', null, '100', null],
    ['1', 'PRIMARY', 'pedidos', 'ref', 'idx_cliente', '5', 'Using index']
  ] as never)
  assert.equal(nos.length, 2)
  assert.equal(nos[0].severidade, 'critica')
  assert.equal(nos[0].rotulo, 'clientes')
  assert.ok(nos[0].detalhes.some((d) => d.chave === 'rows' && d.valor === '100'))
})

test('JSON de WHERE impossível: mensagem destacada, sem nó table vazio', () => {
  const json = JSON.stringify({
    query_block: {
      select_id: 1,
      table: { message: 'Impossible WHERE noticed after reading const tables' }
    }
  })
  const arvore = parseExplainJson(json)
  assert.ok(arvore)
  assert.equal(arvore.filhos.length, 1)
  assert.equal(arvore.filhos[0].rotulo, 'Impossible WHERE')
  assert.equal(arvore.filhos[0].mensagem, 'Impossible WHERE noticed after reading const tables')
  assert.equal(arvore.filhos[0].severidade, 'alerta')
  assert.deepEqual(arvore.filhos[0].detalhes, [])
})

test('JSON de DELETE nativo traz delete=1 e a tabela', () => {
  const json = JSON.stringify({
    query_block: {
      select_id: 1,
      table: {
        delete: 1,
        table_name: 'pedidos',
        access_type: 'range',
        key: 'PRIMARY',
        rows: 1
      }
    }
  })
  const arvore = parseExplainJson(json)
  assert.ok(arvore)
  assert.equal(arvore.filhos[0].rotulo, 'pedidos')
  assert.ok(arvore.filhos[0].detalhes.some((d) => d.chave === 'delete' && d.valor === '1'))
})

test('tabular de WHERE impossível carrega a mensagem', () => {
  const colunas = ['id', 'select_type', 'table', 'type', 'possible_keys', 'key', 'key_len', 'ref', 'rows', 'Extra']
  const nos = parseExplainTabular(colunas, [
    ['1', 'SIMPLE', null, null, null, null, null, null, null, 'Impossible WHERE noticed after reading const tables']
  ] as never)
  assert.equal(nos.length, 1)
  assert.equal(nos[0].rotulo, 'Impossible WHERE')
  assert.ok(nos[0].mensagem?.startsWith('Impossible WHERE'))
})

test('MariaDB: custo direto do bloco e block-nl-join com condição não é cartesiano', () => {
  const json = JSON.stringify({
    query_block: {
      select_id: 1,
      cost: 125.08,
      nested_loop: [
        { table: { table_name: 'c', access_type: 'ref', key: 'idx_cidade', rows: 250 } },
        {
          'block-nl-join': {
            table: { table_name: 'e', access_type: 'ALL', rows: 3000 },
            buffer_type: 'flat',
            join_type: 'BNL',
            attached_condition: 'trigcond(e.cliente_id = c.id)'
          }
        }
      ]
    }
  })
  const arvore = parseExplainJson(json)
  assert.ok(arvore)
  assert.deepEqual(arvore.detalhes, [{ chave: 'query_cost', valor: '125.08' }])
  const e = arvore.filhos.find((f) => f.rotulo === 'e')
  assert.ok(e)
  assert.equal(e.cartesianSuspeito, undefined)
  assert.ok(e.detalhes.some((d) => d.chave === 'attached_condition'))
  assert.ok(e.detalhes.some((d) => d.chave === 'join_type' && d.valor === 'BNL'))
})

test('CROSS JOIN: segundo acesso ALL sem condição é marcado cartesiano', () => {
  const json = JSON.stringify({
    query_block: {
      select_id: 1,
      cost: 3698.56,
      nested_loop: [
        { table: { table_name: 'c', access_type: 'ALL', rows: 2000 } },
        {
          'block-nl-join': {
            table: { table_name: 'p', access_type: 'ALL', rows: 19893, loops: 2000 },
            join_type: 'BNL'
          }
        }
      ]
    }
  })
  const arvore = parseExplainJson(json)
  assert.ok(arvore)
  const c = arvore.filhos.find((f) => f.rotulo === 'c')
  const p = arvore.filhos.find((f) => f.rotulo === 'p')
  assert.ok(c && p)
  assert.equal(c.cartesianSuspeito, undefined)
  assert.equal(p.cartesianSuspeito, true)
  assert.equal(p.severidade, 'critica')
})

test('JOIN com ref não é cartesiano mesmo com ALL na primeira tabela', () => {
  const json = JSON.stringify({
    query_block: {
      select_id: 1,
      nested_loop: [
        { table: { table_name: 'c', access_type: 'ALL', rows: 2000 } },
        { table: { table_name: 'p', access_type: 'ref', key: 'idx_cliente', ref: ['c.id'], rows: 9 } }
      ]
    }
  })
  const arvore = parseExplainJson(json)
  assert.ok(arvore)
  assert.ok(arvore.filhos.every((f) => !f.cartesianSuspeito))
})

test('possible_keys e used_key_parts (arrays) viram detalhes', () => {
  const json = JSON.stringify({
    query_block: {
      select_id: 1,
      table: {
        table_name: 'a',
        access_type: 'ALL',
        possible_keys: ['idx_data'],
        rows: 377,
        attached_condition: "a.data_prevista between '2023-01-01' and '2026-01-01'"
      }
    }
  })
  const arvore = parseExplainJson(json)
  assert.ok(arvore)
  const a = arvore.filhos[0]
  assert.ok(a.detalhes.some((d) => d.chave === 'possible_keys' && d.valor === 'idx_data'))
})

test('MariaDB filesort: temporary+filesort anotados na tabela', () => {
  const json = JSON.stringify({
    query_block: {
      select_id: 1,
      cost: 3.33,
      filesort: {
        sort_key: 'count(0) desc',
        temporary_table: {
          nested_loop: [
            { table: { table_name: 'pedidos', access_type: 'ALL', rows: 19893 } }
          ]
        }
      }
    }
  })
  const arvore = parseExplainJson(json)
  assert.ok(arvore)
  const buscar = (no: import('../src/shared/explain.ts').NoExplain): import('../src/shared/explain.ts').NoExplain | undefined =>
    no.rotulo === 'pedidos' ? no : no.filhos.flatMap((f) => [buscar(f)]).find(Boolean)
  const pedidos = buscar(arvore)
  assert.ok(pedidos)
  assert.deepEqual([...(pedidos.operacoesExtra ?? [])].sort(), [
    'Using filesort',
    'Using temporary'
  ])
  assert.ok(pedidos.detalhes.some((d) => d.chave === 'sort_key' && d.valor === 'count(0) desc'))
})

test('tabular com Using filesort sobe a severidade para alerta', () => {
  const colunas = ['id', 'select_type', 'table', 'type', 'possible_keys', 'key', 'key_len', 'ref', 'rows', 'Extra']
  const nos = parseExplainTabular(colunas, [
    ['1', 'SIMPLE', 'pedidos', 'ALL', null, null, null, null, '19893', 'Using temporary; Using filesort']
  ] as never)
  assert.equal(nos[0].severidade, 'critica') // ALL continua crítico
  const ref = parseExplainTabular(colunas, [
    ['1', 'SIMPLE', 'pedidos', 'ref', 'idx_x', 'idx_x', '4', 'const', '9', 'Using filesort']
  ] as never)
  assert.equal(ref[0].severidade, 'alerta')
})
