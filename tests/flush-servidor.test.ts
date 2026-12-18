import test from 'node:test'
import assert from 'node:assert/strict'
import {
  detectarInfoServidorFlush,
  GRUPOS_OPCOES_FLUSH,
  interpretarDominiosGtid,
  modoTabelaSuportadoFlush,
  montarSqlFlush,
  opcaoSuportadaFlush,
  OPCOES_FLUSH_ORDEM,
  relayLogsUsaForChannel,
  suportaEscopoStatusFlush
} from '../src/shared/flush-servidor.ts'
import type { PedidoFlushServidor } from '../src/shared/tipos.ts'

function pedido(
  extra: Partial<Omit<PedidoFlushServidor, 'conexaoId'>> = {}
): Omit<PedidoFlushServidor, 'conexaoId'> {
  return {
    modo: 'opcoes',
    opcoes: ['privileges'],
    ...extra
  }
}

test('detecta marca e versão do servidor, inclusive prefixo 5.5.5 da MariaDB', () => {
  const mysql = detectarInfoServidorFlush('8.0.46')
  assert.equal(mysql.marca, 'mysql')
  assert.deepEqual([mysql.major, mysql.minor, mysql.patch], [8, 0, 46])

  const maria = detectarInfoServidorFlush('5.5.5-10.6.12-MariaDB')
  assert.equal(maria.marca, 'mariadb')
  assert.deepEqual([maria.major, maria.minor, maria.patch], [10, 6, 12])

  const mariaNova = detectarInfoServidorFlush('11.8.10-MariaDB')
  assert.equal(mariaNova.marca, 'mariadb')
  assert.deepEqual(
    [mariaNova.major, mariaNova.minor, mariaNova.patch],
    [11, 8, 10]
  )

  assert.equal(detectarInfoServidorFlush('').marca, 'desconhecido')
})

test('compatibilidade das opções por marca e versão', () => {
  const mysql80 = detectarInfoServidorFlush('8.0.46')
  const mysql57 = detectarInfoServidorFlush('5.7.44')
  const mysql55 = detectarInfoServidorFlush('5.5.62')
  const mysql84 = detectarInfoServidorFlush('8.4.2')
  const maria106 = detectarInfoServidorFlush('10.6.12-MariaDB')
  const maria1011 = detectarInfoServidorFlush('10.11.8-MariaDB')
  const maria115 = detectarInfoServidorFlush('11.5.2-MariaDB')

  assert.equal(opcaoSuportadaFlush('privileges', mysql80), true)
  assert.equal(opcaoSuportadaFlush('hosts', mysql80), true)
  assert.equal(opcaoSuportadaFlush('hosts', mysql84), false)
  assert.equal(opcaoSuportadaFlush('optimizer_costs', mysql80), true)
  assert.equal(opcaoSuportadaFlush('optimizer_costs', mysql55), false)
  assert.equal(opcaoSuportadaFlush('optimizer_costs', maria1011), false)
  assert.equal(opcaoSuportadaFlush('query_cache', mysql80), false)
  assert.equal(opcaoSuportadaFlush('query_cache', mysql57), true)
  assert.equal(opcaoSuportadaFlush('des_key_file', mysql57), false)
  assert.equal(opcaoSuportadaFlush('ssl', mysql80), false)
  assert.equal(opcaoSuportadaFlush('ssl', maria1011), true)
  assert.equal(opcaoSuportadaFlush('client_statistics', maria1011), true)
  assert.equal(opcaoSuportadaFlush('client_statistics', mysql80), false)
  assert.equal(opcaoSuportadaFlush('query_response_time_read', maria1011), false)
  assert.equal(opcaoSuportadaFlush('query_response_time_read', maria115), true)

  assert.equal(modoTabelaSuportadoFlush('exportar_selecionadas', mysql55), false)
  assert.equal(modoTabelaSuportadoFlush('exportar_selecionadas', mysql80), true)
  assert.equal(
    modoTabelaSuportadoFlush('trava_global_sem_checkpoint', maria1011),
    true
  )
  assert.equal(
    modoTabelaSuportadoFlush('trava_global_sem_checkpoint', mysql80),
    false
  )

  assert.equal(suportaEscopoStatusFlush(maria115), true)
  assert.equal(suportaEscopoStatusFlush(maria1011), false)
  assert.equal(suportaEscopoStatusFlush(mysql80), false)

  assert.equal(relayLogsUsaForChannel(maria106), false)
  assert.equal(relayLogsUsaForChannel(maria1011), true)
  assert.equal(relayLogsUsaForChannel(maria115), true)
  assert.equal(relayLogsUsaForChannel(mysql80), true)

  // Servidor desconhecido permite tentar todas as opções.
  const desconhecido = detectarInfoServidorFlush('')
  assert.equal(opcaoSuportadaFlush('ssl', desconhecido), true)
  assert.equal(modoTabelaSuportadoFlush('trava_global_sem_checkpoint', desconhecido), true)

  // QUERY_RESPONSE_TIME só existe quando o plugin está ativo no MariaDB.
  assert.equal(opcaoSuportadaFlush('query_response_time', maria1011), true)
  assert.equal(
    opcaoSuportadaFlush('query_response_time', maria1011, []),
    false
  )
  assert.equal(
    opcaoSuportadaFlush('query_response_time', maria1011, [
      'QUERY_RESPONSE_TIME'
    ]),
    true
  )
  assert.equal(
    opcaoSuportadaFlush('query_response_time_read', maria115, [
      'QUERY_RESPONSE_TIME'
    ]),
    false
  )
  assert.equal(
    opcaoSuportadaFlush('query_response_time_read', maria115, [
      'QUERY_RESPONSE_TIME_READ'
    ]),
    true
  )
  // Sem a lista de plugins (não foi possível conferir), permite tentar.
  assert.equal(opcaoSuportadaFlush('query_response_time', maria1011), true)
})

test('catálogo de opções cobre todas sem duplicatas', () => {
  const unicas = new Set(OPCOES_FLUSH_ORDEM)
  assert.equal(unicas.size, OPCOES_FLUSH_ORDEM.length)
  assert.equal(OPCOES_FLUSH_ORDEM.length, 25)
  assert.equal(
    GRUPOS_OPCOES_FLUSH.reduce((total, grupo) => total + grupo.opcoes.length, 0),
    OPCOES_FLUSH_ORDEM.length
  )
})

test('monta FLUSH de opções na ordem canônica e com LOCAL', () => {
  assert.deepEqual(montarSqlFlush(pedido(), '8.0.46'), {
    sql: 'FLUSH PRIVILEGES',
    trava: false,
    descricaoTrava: undefined
  })

  const montado = montarSqlFlush(
    pedido({
      opcoes: ['slow_logs', 'privileges', 'error_logs'],
      local: true
    }),
    '8.0.46'
  )
  assert.equal(montado.sql, 'FLUSH LOCAL ERROR LOGS, SLOW LOGS, PRIVILEGES')
  assert.equal(montado.trava, false)

  assert.equal(
    montarSqlFlush(pedido({ opcoes: ['logs'] }), '8.0.46').sql,
    'FLUSH LOGS'
  )
  assert.equal(
    montarSqlFlush(pedido({ opcoes: ['status'] }), '8.0.46').sql,
    'FLUSH STATUS'
  )
  assert.equal(
    montarSqlFlush(
      pedido({ opcoes: ['status'], escopoStatus: 'session' }),
      '11.5.2-MariaDB'
    ).sql,
    'FLUSH SESSION STATUS'
  )
  assert.equal(
    montarSqlFlush(
      pedido({ opcoes: ['status'], escopoStatus: 'global' }),
      '10.11.8-MariaDB'
    ).sql,
    'FLUSH STATUS'
  )
})

test('relay logs respeita canal e sintaxe por servidor', () => {
  assert.equal(
    montarSqlFlush(
      pedido({ opcoes: ['relay_logs'], canalRelay: "canal'1" }),
      '8.0.46'
    ).sql,
    "FLUSH RELAY LOGS FOR CHANNEL 'canal''1'"
  )
  assert.equal(
    montarSqlFlush(
      pedido({ opcoes: ['relay_logs'], canalRelay: 'canal1' }),
      '10.6.12-MariaDB'
    ).sql,
    "FLUSH RELAY LOGS 'canal1'"
  )
  assert.equal(
    montarSqlFlush(
      pedido({ opcoes: ['relay_logs'], canalRelay: 'canal1' }),
      '10.11.8-MariaDB'
    ).sql,
    "FLUSH RELAY LOGS FOR CHANNEL 'canal1'"
  )
  assert.equal(
    montarSqlFlush(pedido({ opcoes: ['relay_logs'] }), '8.0.46').sql,
    'FLUSH RELAY LOGS'
  )
})

test('monta BINARY LOGS DELETE_DOMAIN_ID com validação', () => {
  const montado = montarSqlFlush(
    pedido({
      opcoes: ['binary_logs_delete_domain_id'],
      dominiosDelete: [2, 0, 2]
    }),
    '10.11.8-MariaDB'
  )
  assert.equal(montado.sql, 'FLUSH BINARY LOGS DELETE_DOMAIN_ID=(0, 2)')

  assert.throws(
    () =>
      montarSqlFlush(
        pedido({
          opcoes: ['binary_logs', 'binary_logs_delete_domain_id'],
          dominiosDelete: [0]
        }),
        '10.11.8-MariaDB'
      ),
    /flush\.err\.conflict/
  )
  assert.throws(
    () =>
      montarSqlFlush(
        pedido({ opcoes: ['binary_logs_delete_domain_id'] }),
        '10.11.8-MariaDB'
      ),
    /flush\.err\.noDomain/
  )
  assert.throws(
    () =>
      montarSqlFlush(
        pedido({
          opcoes: ['binary_logs_delete_domain_id'],
          dominiosDelete: [-1]
        }),
        '10.11.8-MariaDB'
      ),
    /flush\.err\.invalidDomain/
  )

  assert.deepEqual(interpretarDominiosGtid(''), {
    dominios: [],
    invalido: false
  })
  assert.deepEqual(interpretarDominiosGtid('3, 1, 3'), {
    dominios: [3, 1],
    invalido: false
  })
  assert.equal(interpretarDominiosGtid('1, x').invalido, true)
  assert.equal(interpretarDominiosGtid('4294967296').invalido, true)
})

test('rejeita pedidos inválidos ou não suportados', () => {
  assert.throws(
    () => montarSqlFlush(pedido({ opcoes: [] }), '8.0.46'),
    /flush\.err\.noOption/
  )
  assert.throws(
    () => montarSqlFlush(pedido({ opcoes: ['nope' as never] }), '8.0.46'),
    /flush\.err\.invalidOption/
  )
  assert.throws(
    () => montarSqlFlush(pedido({ opcoes: ['ssl'] }), '8.0.46'),
    /flush\.err\.unsupported/
  )
  assert.throws(
    () =>
      montarSqlFlush(
        pedido({ opcoes: ['relay_logs'], canalRelay: 'a\nb' }),
        '8.0.46'
      ),
    /flush\.err\.invalidChannel/
  )
  assert.throws(
    () =>
      montarSqlFlush(
        pedido({ opcoes: ['query_response_time'] }),
        '10.11.8-MariaDB',
        []
      ),
    /flush\.err\.unsupported/
  )
  assert.equal(
    montarSqlFlush(
      pedido({ opcoes: ['query_response_time'] }),
      '10.11.8-MariaDB',
      ['QUERY_RESPONSE_TIME']
    ).sql,
    'FLUSH QUERY_RESPONSE_TIME'
  )
})

test('monta os modos de tabela, inclusive trava e FOR EXPORT', () => {
  assert.deepEqual(montarSqlFlush(pedido({ modo: 'tabelas' }), '8.0.46'), {
    sql: 'FLUSH TABLES',
    trava: false,
    descricaoTrava: undefined
  })

  assert.equal(
    montarSqlFlush(
      pedido({
        modo: 'tabelas',
        modoTabelas: 'selecionadas',
        tabelas: ['clientes', 'cli`entes', 'clientes']
      }),
      '8.0.46'
    ).sql,
    'FLUSH TABLES `clientes`, `cli``entes`'
  )

  const trava = montarSqlFlush(
    pedido({ modo: 'tabelas', modoTabelas: 'trava_global' }),
    '8.0.46'
  )
  assert.equal(trava.sql, 'FLUSH TABLES WITH READ LOCK')
  assert.equal(trava.trava, true)

  const travaLista = montarSqlFlush(
    pedido({
      modo: 'tabelas',
      modoTabelas: 'trava_selecionadas',
      tabelas: ['pedidos'],
      local: true
    }),
    '8.0.46'
  )
  assert.equal(travaLista.sql, 'FLUSH LOCAL TABLES `pedidos` WITH READ LOCK')
  assert.equal(travaLista.trava, true)

  const exportar = montarSqlFlush(
    pedido({
      modo: 'tabelas',
      modoTabelas: 'exportar_selecionadas',
      tabelas: ['pedidos']
    }),
    '10.11.8-MariaDB'
  )
  assert.equal(exportar.sql, 'FLUSH TABLES `pedidos` FOR EXPORT')
  assert.equal(exportar.trava, true)

  assert.equal(
    montarSqlFlush(
      pedido({
        modo: 'tabelas',
        modoTabelas: 'trava_global_sem_checkpoint'
      }),
      '10.11.8-MariaDB'
    ).sql,
    'FLUSH TABLES WITH READ LOCK AND DISABLE CHECKPOINT'
  )

  assert.throws(
    () =>
      montarSqlFlush(
        pedido({ modo: 'tabelas', modoTabelas: 'selecionadas' }),
        '8.0.46'
      ),
    /flush\.err\.noTable/
  )
  assert.throws(
    () =>
      montarSqlFlush(
        pedido({
          modo: 'tabelas',
          modoTabelas: 'exportar_selecionadas',
          tabelas: ['t']
        }),
        '5.5.62'
      ),
    /flush\.err\.unsupported/
  )
  assert.throws(
    () =>
      montarSqlFlush(
        pedido({
          modo: 'tabelas',
          modoTabelas: 'trava_global_sem_checkpoint'
        }),
        '8.0.46'
      ),
    /flush\.err\.unsupported/
  )
})
