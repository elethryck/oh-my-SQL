import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ehTipoKillProcesso,
  filtrarProcessos,
  lerProcessosLista,
  sqlKillProcesso
} from '../src/shared/processos.ts'

test('lê SHOW FULL PROCESSLIST do MariaDB e do MySQL', () => {
  const maria = lerProcessosLista([
    {
      Id: 12,
      User: 'app',
      Host: '10.0.0.5:3306',
      db: 'vendas',
      Command: 'Query',
      Time: 42,
      State: 'Sending data',
      Info: 'SELECT * FROM pedidos WHERE id = 1',
      Progress: 35.5
    },
    {
      ID: 13,
      USER: 'root',
      HOST: 'localhost',
      DB: null,
      COMMAND: 'Sleep',
      TIME: 120,
      STATE: '',
      INFO: null
    },
    null,
    [],
    { User: 'sem id' }
  ])

  assert.equal(maria.length, 2)
  assert.deepEqual(maria[0], {
    id: 12,
    usuario: 'app',
    host: '10.0.0.5:3306',
    banco: 'vendas',
    comando: 'Query',
    tempo: 42,
    estado: 'Sending data',
    info: 'SELECT * FROM pedidos WHERE id = 1',
    progresso: 35.5
  })
  assert.deepEqual(maria[1], {
    id: 13,
    usuario: 'root',
    host: 'localhost',
    banco: null,
    comando: 'Sleep',
    tempo: 120,
    estado: '',
    info: null,
    progresso: null
  })

  // MySQL não devolve a coluna Progress.
  const mysql = lerProcessosLista([
    {
      Id: 7,
      User: 'root',
      Host: 'localhost',
      db: 'teste',
      Command: 'Query',
      Time: 0,
      State: 'init',
      Info: 'SHOW FULL PROCESSLIST'
    }
  ])
  assert.equal(mysql[0]?.progresso, null)
  assert.equal(mysql[0]?.info, 'SHOW FULL PROCESSLIST')
  assert.deepEqual(lerProcessosLista(null), [])
})

test('gera KILL QUERY e KILL only com id válido', () => {
  assert.equal(sqlKillProcesso('query', 42), 'KILL QUERY 42')
  assert.equal(sqlKillProcesso('conexao', 42), 'KILL 42')
  assert.equal(ehTipoKillProcesso('query'), true)
  assert.equal(ehTipoKillProcesso('conexao'), true)
  assert.equal(ehTipoKillProcesso('connection'), false)

  for (const invalido of [0, -1, 1.5, Number.NaN, 4294967296]) {
    assert.throws(
      () => sqlKillProcesso('query', invalido),
      /processlist\.errInvalidId/
    )
  }
  assert.throws(
    () => sqlKillProcesso('outro' as never, 1),
    /processlist\.errInvalidType/
  )
})

test('filtra processos por colunas, sem acento e ocultando Sleep', () => {
  const processos = lerProcessosLista([
    {
      Id: 10,
      User: 'relatorios',
      Host: 'relatorios.local',
      db: 'vendas',
      Command: 'Query',
      Time: 55,
      State: 'Sending data',
      Info: 'SELECT * FROM clientes WHERE nome = "João"',
      Progress: 50
    },
    {
      Id: 11,
      User: 'app',
      Host: 'app.local',
      db: 'vendas',
      Command: 'Sleep',
      Time: 300,
      State: '',
      Info: null,
      Progress: 0
    }
  ])

  assert.equal(filtrarProcessos(processos, '', false).length, 2)
  assert.equal(filtrarProcessos(processos, '', true).length, 1)
  assert.equal(filtrarProcessos(processos, '', true)[0]?.id, 10)
  assert.equal(filtrarProcessos(processos, 'joao', false)[0]?.id, 10)
  assert.equal(filtrarProcessos(processos, 'relatorios.local', false)[0]?.id, 10)
  assert.equal(filtrarProcessos(processos, '11', false)[0]?.id, 11)
  assert.equal(filtrarProcessos(processos, 'sleep', false)[0]?.id, 11)
  assert.equal(filtrarProcessos(processos, 'nada', false).length, 0)
})
