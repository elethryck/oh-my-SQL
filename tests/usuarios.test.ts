import test from 'node:test'
import assert from 'node:assert/strict'
import {
  analisarShowGrants,
  contaSql,
  definirPrivilegiosDoEscopo,
  escopoIgual,
  gerarComandosPrivilegios,
  listasDePrivilegios,
  listasParaEscopo,
  normalizarPrivilegio,
  normalizarPrivilegiosUsuario,
  privilegiosVazios,
  sqlAlterarSenhaUsuario,
  sqlCriarUsuario,
  sqlDefinirSenhaLegado,
  sqlExcluirUsuario,
  sqlLimitesUsuario,
  sqlLimitesUsuarioLegado,
  sqlRenomearUsuario,
  suportaPluginPorVersao
} from '../src/shared/usuarios.ts'
import type {
  PrivilegioServidor,
  PrivilegiosUsuario
} from '../src/shared/tipos.ts'

const catalogoMysql: PrivilegioServidor[] = [
  ['Alter', 'Tables'],
  ['Alter routine', 'Functions,Procedures'],
  ['Create', 'Databases,Tables,Indexes'],
  ['Create role', 'Server Admin'],
  ['Create routine', 'Databases'],
  ['Create temporary tables', 'Databases'],
  ['Create view', 'Tables'],
  ['Create user', 'Server Admin'],
  ['Delete', 'Tables'],
  ['Drop', 'Databases,Tables'],
  ['Drop role', 'Server Admin'],
  ['Event', 'Server Admin'],
  ['Execute', 'Functions,Procedures'],
  ['File', 'File access on server'],
  ['Grant option', 'Databases,Tables,Functions,Procedures'],
  ['Index', 'Tables'],
  ['Insert', 'Tables'],
  ['Lock tables', 'Databases'],
  ['Process', 'Server Admin'],
  ['Proxy', 'Server Admin'],
  ['References', 'Databases,Tables'],
  ['Reload', 'Server Admin'],
  ['Replication client', 'Server Admin'],
  ['Replication slave', 'Server Admin'],
  ['Select', 'Tables'],
  ['Show databases', 'Server Admin'],
  ['Show view', 'Tables'],
  ['Shutdown', 'Server Admin'],
  ['Super', 'Server Admin'],
  ['Trigger', 'Tables'],
  ['Update', 'Tables'],
  ['Usage', 'Server Admin'],
  ['BACKUP_ADMIN', 'Server Admin'],
  ['SELECT_HISTORY', 'Server Admin']
].map(([nome, contexto]) => ({ nome, contexto, comentario: '' }))

const catalogoMariaDb: PrivilegioServidor[] = [
  ['Alter', 'Tables'],
  ['Alter routine', 'Functions,Procedures'],
  ['Create', 'Databases,Tables,Indexes'],
  ['Create routine', 'Databases'],
  ['Create temporary tables', 'Databases'],
  ['Create view', 'Tables'],
  ['Delete', 'Tables'],
  ['Delete history', 'Tables'],
  ['Drop', 'Databases,Tables'],
  ['Event', 'Server Admin'],
  ['Execute', 'Functions,Procedures'],
  ['File', 'File access on server'],
  ['Grant option', 'Databases,Tables,Functions,Procedures'],
  ['Index', 'Tables'],
  ['Insert', 'Tables'],
  ['Lock tables', 'Databases'],
  ['Proxy', 'Server Admin'],
  ['References', 'Databases,Tables'],
  ['Reload', 'Server Admin'],
  ['Binlog admin', 'Server'],
  ['Binlog monitor', 'Server'],
  ['Binlog replay', 'Server'],
  ['Replication master admin', 'Server'],
  ['Replication slave admin', 'Server'],
  ['Slave monitor', 'Server'],
  ['Replication slave', 'Server Admin'],
  ['Select', 'Tables'],
  ['Show databases', 'Server Admin'],
  ['Show view', 'Tables'],
  ['Shutdown', 'Server Admin'],
  ['Super', 'Server Admin'],
  ['Trigger', 'Tables'],
  ['Update', 'Tables'],
  ['Usage', 'Server Admin'],
  ['Show Create Routine', 'Databases,Functions,Procedures']
].map(([nome, contexto]) => ({ nome, contexto, comentario: '' }))

test('listas de privilégios separam níveis pelo contexto do servidor', () => {
  const mysql = listasDePrivilegios(catalogoMysql)
  assert.ok(mysql.globais.includes('BACKUP_ADMIN'))
  assert.ok(mysql.globais.includes('SELECT_HISTORY'))
  assert.ok(mysql.globais.includes('GRANT OPTION'))
  assert.ok(!mysql.globais.includes('USAGE'))
  assert.ok(!mysql.globais.includes('PROXY'))
  assert.deepEqual(mysql.coluna, ['INSERT', 'REFERENCES', 'SELECT', 'UPDATE'])
  assert.ok(mysql.banco.includes('CREATE ROUTINE'))
  assert.ok(mysql.banco.includes('SELECT'))
  assert.ok(mysql.banco.includes('GRANT OPTION'))
  assert.ok(!mysql.banco.includes('BACKUP_ADMIN'))
  assert.ok(!mysql.banco.includes('FILE'))
  assert.ok(mysql.objeto.includes('TRIGGER'))
  assert.ok(mysql.objeto.includes('GRANT OPTION'))
  assert.ok(!mysql.objeto.includes('EXECUTE'))
  assert.deepEqual(mysql.rotina, [
    'ALTER ROUTINE',
    'EXECUTE',
    'GRANT OPTION'
  ])

  const maria = listasDePrivilegios(catalogoMariaDb)
  assert.ok(maria.globais.includes('BINLOG ADMIN'))
  assert.ok(maria.globais.includes('SHOW CREATE ROUTINE'))
  assert.ok(maria.objeto.includes('DELETE HISTORY'))
  assert.ok(maria.rotina.includes('SHOW CREATE ROUTINE'))
  assert.ok(listasParaEscopo({ tipo: 'procedure', banco: 'd', objeto: 'p' }, maria).includes('EXECUTE'))
  assert.equal(normalizarPrivilegio('Grant option'), 'GRANT OPTION')
  assert.equal(escopoIgual({ tipo: 'banco', banco: 'd' }, { tipo: 'banco', banco: 'd' }), true)
  assert.equal(contaSql({ usuario: "o'neil", host: '%' }), `'o''neil'@'%'`)
})

test('analisa SHOW GRANTS do MySQL 8: ALL global expandido, dinâmicos e grant option', () => {
  const listas = listasDePrivilegios(catalogoMysql)
  const resultado = analisarShowGrants(
    [
      'GRANT ALL PRIVILEGES ON *.* TO `root`@`localhost` WITH GRANT OPTION',
      'GRANT BACKUP_ADMIN ON *.* TO `u`@`%`',
      'GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, DROP, REFERENCES, INDEX, ALTER, CREATE VIEW, SHOW VIEW, TRIGGER, CREATE ROUTINE, ALTER ROUTINE, EXECUTE ON `app`.* TO `u`@`%`',
      'GRANT SELECT (`id`, `nome`), UPDATE (`nome`) ON `app`.`clientes` TO `u`@`%` WITH GRANT OPTION',
      'GRANT EXECUTE ON PROCEDURE `app`.`sp_algo` TO `u`@`%`',
      'GRANT EXECUTE ON FUNCTION `app`.`fn_algo` TO `u`@`%`',
      'GRANT PROXY ON ``@`` TO `root`@`localhost` WITH GRANT OPTION',
      'GRANT `papel`@`%` TO `u`@`%`'
    ],
    listas,
    catalogoMysql
  )
  assert.ok(resultado.globais.includes('BACKUP_ADMIN'))
  assert.ok(resultado.globais.includes('GRANT OPTION'))
  // 'ALL PRIVILEGES' global não inclui dinâmicos (nem PROXY/USAGE).
  assert.ok(resultado.globais.includes('SELECT'))
  assert.ok(!resultado.globais.includes('SELECT_HISTORY'))
  assert.ok(!resultado.globais.includes('PROXY'))
  assert.ok(!resultado.globais.includes('USAGE'))
  const banco = resultado.escopos.find((e) => e.escopo.tipo === 'banco')
  assert.ok(banco)
  assert.ok(banco.privilegios.includes('ALTER ROUTINE'))
  assert.ok(banco.privilegios.includes('CREATE ROUTINE'))
  const objeto = resultado.escopos.find((e) => e.escopo.tipo === 'objeto')
  assert.ok(objeto)
  assert.deepEqual(objeto.privilegios, ['GRANT OPTION'])
  const colId = resultado.escopos.find(
    (e) => e.escopo.tipo === 'coluna' && e.escopo.coluna === 'id'
  )
  assert.deepEqual(colId?.privilegios, ['SELECT'])
  const colNome = resultado.escopos.find(
    (e) => e.escopo.tipo === 'coluna' && e.escopo.coluna === 'nome'
  )
  assert.deepEqual(colNome?.privilegios, ['SELECT', 'UPDATE'])
  const proc = resultado.escopos.find((e) => e.escopo.tipo === 'procedure')
  assert.deepEqual(proc?.privilegios, ['EXECUTE'])
  const fn = resultado.escopos.find((e) => e.escopo.tipo === 'function')
  assert.deepEqual(fn?.privilegios, ['EXECUTE'])
})

test('analisa SHOW GRANTS do MariaDB: ALL em tabela, linha com senha/limites e aliases', () => {
  const listas = listasDePrivilegios(catalogoMariaDb)
  const resultado = analisarShowGrants(
    [
      'GRANT SELECT, BINLOG MONITOR ON *.* TO `u`@`%` IDENTIFIED BY PASSWORD \'*HASH\' WITH MAX_QUERIES_PER_HOUR 11 MAX_UPDATES_PER_HOUR 21 MAX_CONNECTIONS_PER_HOUR 31 MAX_USER_CONNECTIONS 41',
      'GRANT ALL PRIVILEGES ON `app`.`clientes` TO `u`@`%`',
      'GRANT DELETE HISTORY ON `app`.* TO `u`@`%` WITH GRANT OPTION',
      'GRANT SELECT (`a`), REFERENCES (`b`) ON `app`.`t` TO `u`@`%`'
    ],
    listas,
    catalogoMariaDb
  )
  assert.deepEqual(resultado.globais, ['BINLOG MONITOR', 'SELECT'])
  const objeto = resultado.escopos.find((e) => e.escopo.tipo === 'objeto')
  assert.ok(objeto)
  assert.ok(objeto.privilegios.includes('SELECT'))
  assert.ok(objeto.privilegios.includes('TRIGGER'))
  assert.ok(objeto.privilegios.includes('CREATE VIEW'))
  assert.ok(objeto.privilegios.includes('REFERENCES'))
  const banco = resultado.escopos.find((e) => e.escopo.tipo === 'banco')
  assert.ok(banco?.privilegios.includes('DELETE HISTORY'))
  assert.ok(banco?.privilegios.includes('GRANT OPTION'))
  const colA = resultado.escopos.find(
    (e) => e.escopo.tipo === 'coluna' && e.escopo.coluna === 'a'
  )
  assert.deepEqual(colA?.privilegios, ['SELECT'])
})

test('gera comandos de GRANT/REVOKE com colunas, rotinas e grant option', () => {
  const listas = listasDePrivilegios(catalogoMysql)
  const conta = { usuario: 'u', host: '%' }
  const atuais: PrivilegiosUsuario = {
    globais: ['GRANT OPTION', 'SELECT'],
    escopos: [
      { escopo: { tipo: 'banco', banco: 'app' }, privilegios: ['INSERT', 'SELECT'] },
      {
        escopo: { tipo: 'coluna', banco: 'app', objeto: 'clientes', coluna: 'nome' },
        privilegios: ['SELECT']
      },
      {
        escopo: { tipo: 'procedure', banco: 'app', objeto: 'sp_x' },
        privilegios: ['EXECUTE']
      }
    ]
  }
  const desejados: PrivilegiosUsuario = {
    globais: ['SELECT', 'BACKUP_ADMIN'],
    escopos: [
      { escopo: { tipo: 'banco', banco: 'app' }, privilegios: ['SELECT'] },
      {
        escopo: { tipo: 'coluna', banco: 'app', objeto: 'clientes', coluna: 'nome' },
        privilegios: ['SELECT', 'UPDATE']
      },
      {
        escopo: { tipo: 'objeto', banco: 'app', objeto: 'clientes' },
        privilegios: ['GRANT OPTION']
      },
      {
        escopo: { tipo: 'function', banco: 'app', objeto: 'fn_x' },
        privilegios: ['EXECUTE']
      }
    ]
  }
  const comandos = gerarComandosPrivilegios(conta, atuais, desejados, listas)
  assert.deepEqual(comandos, [
    `REVOKE GRANT OPTION ON *.* FROM 'u'@'%'`,
    `GRANT BACKUP_ADMIN ON *.* TO 'u'@'%'`,
    `REVOKE INSERT ON \`app\`.* FROM 'u'@'%'`,
    `GRANT UPDATE (\`nome\`) ON \`app\`.\`clientes\` TO 'u'@'%'`,
    `GRANT EXECUTE ON FUNCTION \`app\`.\`fn_x\` TO 'u'@'%'`,
    `GRANT USAGE ON \`app\`.\`clientes\` TO 'u'@'%' WITH GRANT OPTION`,
    `REVOKE EXECUTE ON PROCEDURE \`app\`.\`sp_x\` FROM 'u'@'%'`
  ])

  // Sem diferença não gera comandos; ida e volta normaliza.
  assert.deepEqual(
    gerarComandosPrivilegios(conta, desejados, desejados, listas),
    []
  )
  assert.deepEqual(normalizarPrivilegiosUsuario(atuais), atuais)

  // Adicionar só grant option em um banco usa USAGE ... WITH GRANT OPTION.
  const soGo = gerarComandosPrivilegios(
    conta,
    privilegiosVazios(),
    {
      globais: [],
      escopos: [{ escopo: { tipo: 'banco', banco: 'app' }, privilegios: ['GRANT OPTION'] }]
    },
    listas
  )
  assert.deepEqual(soGo, [`GRANT USAGE ON \`app\`.* TO 'u'@'%' WITH GRANT OPTION`])
})

test('SQL de conta: criar/alterar senha com plugin, renomear, limites e excluir', () => {
  const conta = { usuario: "o'neil", host: '10.%' }
  assert.equal(
    sqlCriarUsuario(conta, 'segredo', '', false),
    `CREATE USER 'o''neil'@'10.%' IDENTIFIED BY 'segredo'`
  )
  assert.equal(
    sqlCriarUsuario(conta, 'segredo', 'mysql_native_password', true),
    `CREATE USER 'o''neil'@'10.%' IDENTIFIED VIA \`mysql_native_password\` USING PASSWORD('segredo')`
  )
  assert.equal(
    sqlAlterarSenhaUsuario(conta, 'segredo', 'caching_sha2_password', false),
    `ALTER USER 'o''neil'@'10.%' IDENTIFIED WITH \`caching_sha2_password\` BY 'segredo'`
  )
  assert.equal(
    sqlDefinirSenhaLegado(conta, 'segredo'),
    `SET PASSWORD FOR 'o''neil'@'10.%' = PASSWORD('segredo')`
  )
  assert.equal(
    sqlRenomearUsuario(conta, { usuario: 'novo', host: 'localhost' }),
    `RENAME USER 'o''neil'@'10.%' TO 'novo'@'localhost'`
  )
  const limites = {
    maxQueriesPorHora: 10,
    maxUpdatesPorHora: 20,
    maxConexoesPorHora: 30,
    maxConexoesUsuario: 40
  }
  assert.equal(
    sqlLimitesUsuario(conta, limites),
    `ALTER USER 'o''neil'@'10.%' WITH MAX_QUERIES_PER_HOUR 10 MAX_UPDATES_PER_HOUR 20 MAX_CONNECTIONS_PER_HOUR 30 MAX_USER_CONNECTIONS 40`
  )
  assert.deepEqual(sqlLimitesUsuarioLegado(conta, limites), [
    `GRANT USAGE ON *.* TO 'o''neil'@'10.%' WITH MAX_QUERIES_PER_HOUR 10 MAX_UPDATES_PER_HOUR 20 MAX_CONNECTIONS_PER_HOUR 30 MAX_USER_CONNECTIONS 40`
  ])
  assert.equal(suportaPluginPorVersao('5.5.62'), false)
  assert.equal(suportaPluginPorVersao('5.7.44'), true)
  assert.equal(suportaPluginPorVersao('8.0.46'), true)
  assert.equal(suportaPluginPorVersao('5.5.5-10.3.39-MariaDB'), false)
  assert.equal(suportaPluginPorVersao('10.11.8-MariaDB'), true)
  assert.equal(sqlExcluirUsuario(conta), `DROP USER 'o''neil'@'10.%'`)
  assert.deepEqual(
    definirPrivilegiosDoEscopo(privilegiosVazios(), null, ['select', ' SELECT']),
    { globais: ['SELECT'], escopos: [] }
  )
})
