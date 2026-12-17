import test from 'node:test'
import assert from 'node:assert/strict'
import {
  achadosMetadados,
  avaliarTabela,
  classificarResultadoCheck,
  ehEngineTransacional,
  formatarBytesDiagnostico,
  lerLinhasManutencao,
  ordenarTabelasDiagnostico,
  podeTentarReparo,
  severidadeLinhaManutencao,
  sqlAnalisarTabela,
  sqlCheckTabela,
  sqlManutencaoTabela,
  sqlOtimizarTabela,
  sqlRepararTabela,
  suportaReparo,
  temFragmentacaoRelevante,
  validarOpcaoReparo,
  validarProfundidade
} from '../src/shared/diagnostico-banco.ts'
import type { TabelaDiagnostico } from '../src/shared/tipos.ts'

function tabela(
  extra: Partial<TabelaDiagnostico> = {}
): TabelaDiagnostico {
  return {
    nome: 'clientes',
    engine: 'InnoDB',
    linhas: 100,
    dataBytes: 1024 * 1024,
    indexBytes: 256 * 1024,
    dataFree: 0,
    rowFormat: 'Dynamic',
    collation: 'utf8mb4_general_ci',
    comentarioStatus: null,
    atualizadaEm: null,
    temChavePrimaria: true,
    verificacao: null,
    ...extra
  }
}

test('reconhece engines com REPAIR e transacionais sem diferenciar caixa', () => {
  for (const engine of ['MyISAM', 'myisam', 'Aria', 'CSV', 'ARCHIVE']) {
    assert.equal(suportaReparo(engine), true, engine)
  }
  for (const engine of ['InnoDB', 'MEMORY', 'BLACKHOLE', null]) {
    assert.equal(suportaReparo(engine), false, String(engine))
  }
  // Engine desconhecido pode ser tentado (crashed MyISAM vem com Engine nulo).
  assert.equal(podeTentarReparo(null), true)
  assert.equal(podeTentarReparo(''), true)
  assert.equal(podeTentarReparo('MyISAM'), true)
  assert.equal(podeTentarReparo('InnoDB'), false)
  assert.equal(ehEngineTransacional('InnoDB'), true)
  assert.equal(ehEngineTransacional('xtradb'), true)
  assert.equal(ehEngineTransacional('MyISAM'), false)
  assert.equal(ehEngineTransacional(null), false)
})

test('gera SQL de CHECK/REPAIR/OPTIMIZE/ANALYZE com identificadores escapados', () => {
  assert.equal(
    sqlCheckTabela('db', 'cli`entes', 'rapido'),
    'CHECK TABLE `db`.`cli``entes` QUICK'
  )
  assert.equal(
    sqlCheckTabela('db', 'clientes', 'padrao'),
    'CHECK TABLE `db`.`clientes` MEDIUM'
  )
  assert.equal(
    sqlCheckTabela('db', 'clientes', 'completo'),
    'CHECK TABLE `db`.`clientes` EXTENDED'
  )
  assert.equal(
    sqlRepararTabela('db', 'clientes', 'completo'),
    'REPAIR TABLE `db`.`clientes` EXTENDED'
  )
  assert.equal(
    sqlRepararTabela('db', 'clientes', 'use_frm'),
    'REPAIR TABLE `db`.`clientes` USE_FRM'
  )
  assert.equal(
    sqlOtimizarTabela('db', 'clientes'),
    'OPTIMIZE TABLE `db`.`clientes`'
  )
  assert.equal(
    sqlAnalisarTabela('db', 'clientes'),
    'ANALYZE TABLE `db`.`clientes`'
  )
  assert.equal(
    sqlManutencaoTabela('db', 'clientes', 'reparar', {
      opcaoReparo: 'rapido'
    }),
    'REPAIR TABLE `db`.`clientes` QUICK'
  )
  assert.equal(validarProfundidade('x'), 'padrao')
  assert.equal(validarOpcaoReparo('x'), 'completo')
})

test('lê result sets com chaves em maiúsculas/minúsculas e ignora vazios', () => {
  const linhas = lerLinhasManutencao([
    {
      Table: 'db.clientes',
      Op: 'check',
      Msg_type: 'status',
      Msg_text: 'OK'
    },
    {
      table: 'pedidos',
      op: 'repair',
      msg_type: 'warning',
      msg_text: 'Number of rows changed 3'
    },
    null,
    [],
    { Msg_text: '   ' }
  ])
  assert.deepEqual(linhas, [
    {
      tabela: 'db.clientes',
      operacao: 'check',
      tipo: 'status',
      texto: 'OK'
    },
    {
      tabela: 'pedidos',
      operacao: 'repair',
      tipo: 'warning',
      texto: 'Number of rows changed 3'
    }
  ])
})

test('classifica mensagens do CHECK TABLE em achados', () => {
  assert.deepEqual(
    classificarResultadoCheck([
      { tabela: 't', operacao: 'check', tipo: 'status', texto: 'OK' }
    ]),
    []
  )
  assert.deepEqual(
    classificarResultadoCheck([
      {
        tabela: 't',
        operacao: 'check',
        tipo: 'error',
        texto: 'Table is marked as crashed and should be repaired'
      }
    ]),
    [
      {
        codigo: 'corrupt',
        severidade: 'erro',
        detalhe: 'Table is marked as crashed and should be repaired'
      }
    ]
  )
  assert.deepEqual(
    classificarResultadoCheck([
      {
        tabela: 't',
        operacao: 'check',
        tipo: 'warning',
        texto: "1 client is using or hasn't closed the table properly"
      }
    ]),
    [
      {
        codigo: 'check_aviso',
        severidade: 'aviso',
        detalhe: "1 client is using or hasn't closed the table properly"
      }
    ]
  )
  const erro = classificarResultadoCheck([
    {
      tabela: 't',
      operacao: 'check',
      tipo: 'error',
      texto: "Table 'db.t' doesn't exist"
    }
  ])
  assert.equal(erro[0]?.codigo, 'check_erro')
  assert.equal(erro[0]?.severidade, 'erro')

  assert.equal(
    severidadeLinhaManutencao({
      tabela: 't',
      operacao: 'optimize',
      tipo: 'status',
      texto: 'OK'
    }),
    'ok'
  )
  assert.equal(
    severidadeLinhaManutencao({
      tabela: 't',
      operacao: 'optimize',
      tipo: 'note',
      texto: 'Table does not support optimize, doing recreate + analyze instead'
    }),
    'aviso'
  )
})

test('detecta problemas nos metadados e combina com a verificação', () => {
  const limpa = tabela()
  assert.equal(avaliarTabela(limpa).estado, 'pendente')
  assert.equal(avaliarTabela(limpa).achados.length, 0)

  const verificada = tabela({
    verificacao: {
      profundidade: 'rapido',
      achados: [],
      executadoEm: '2026-12-17T00:00:00.000Z'
    }
  })
  assert.equal(avaliarTabela(verificada).estado, 'ok')

  const crash = tabela({
    engine: null,
    comentarioStatus: 'Table is marked as crashed and should be repaired'
  })
  const avalCrash = avaliarTabela(crash)
  assert.equal(avalCrash.estado, 'erro')
  assert.equal(avalCrash.temCorrupcao, true)
  assert.equal(avalCrash.podeReparar, true)
  assert.equal(avalCrash.achados[0]?.codigo, 'crashed')

  const crashInno = tabela({
    comentarioStatus: 'Table is marked as crashed and should be repaired'
  })
  assert.equal(avaliarTabela({ ...crashInno, engine: 'InnoDB' }).podeReparar, false)

  const myisam = tabela({
    engine: 'MyISAM',
    temChavePrimaria: false,
    comentarioStatus: 'Table is marked as crashed'
  })
  const avalMyisam = avaliarTabela(myisam)
  assert.equal(avalMyisam.podeReparar, true)
  assert.deepEqual(
    avalMyisam.achados.map((achado) => achado.codigo),
    ['crashed', 'engine_nao_transacional', 'sem_pk']
  )

  const avisos = achadosMetadados(
    tabela({ engine: 'MEMORY', temChavePrimaria: false })
  )
  assert.deepEqual(
    avisos.map((achado) => achado.codigo),
    ['engine_nao_transacional', 'sem_pk']
  )
})

test('fragmentação exige volume e proporção mínimos', () => {
  assert.equal(
    temFragmentacaoRelevante({ dataBytes: 100, indexBytes: 0, dataFree: 50 }),
    false
  )
  assert.equal(
    temFragmentacaoRelevante({
      dataBytes: 40 * 1024 * 1024,
      indexBytes: 0,
      dataFree: 12 * 1024 * 1024
    }),
    false
  )
  assert.equal(
    temFragmentacaoRelevante({
      dataBytes: 32 * 1024 * 1024,
      indexBytes: 0,
      dataFree: 16 * 1024 * 1024
    }),
    true
  )
  const aval = avaliarTabela(
    tabela({
      dataBytes: 32 * 1024 * 1024,
      indexBytes: 0,
      dataFree: 16 * 1024 * 1024
    })
  )
  assert.equal(aval.estado, 'aviso')
  assert.deepEqual(
    aval.achados.map((achado) => achado.codigo),
    ['fragmentacao']
  )
})

test('formata bytes de forma legível', () => {
  assert.equal(formatarBytesDiagnostico(0), '0 B')
  assert.equal(formatarBytesDiagnostico(900), '900 B')
  assert.equal(formatarBytesDiagnostico(1536), '1.5 KiB')
  assert.equal(formatarBytesDiagnostico(32 * 1024 * 1024), '32 MiB')
})

test('ordena tabelas por coluna com vazios no fim e alterna direção', () => {
  const lista: TabelaDiagnostico[] = [
    tabela({ nome: 'b_tabela', engine: 'MyISAM', linhas: 20, dataBytes: 200 }),
    tabela({ nome: 'a_tabela', engine: 'InnoDB', linhas: null, dataBytes: 300 }),
    tabela({
      nome: 'c_tabela',
      engine: null,
      linhas: 5,
      dataBytes: 100,
      comentarioStatus: 'Table is marked as crashed and should be repaired'
    }),
    tabela({
      nome: 'd_tabela',
      engine: 'InnoDB',
      linhas: 10,
      dataBytes: 100,
      temChavePrimaria: false
    }),
    tabela({
      nome: 'e_tabela',
      engine: 'InnoDB',
      linhas: 10,
      dataBytes: 100,
      verificacao: {
        profundidade: 'rapido',
        achados: [],
        executadoEm: '2026-12-17T00:00:00.000Z'
      }
    })
  ]
  const nomes = (ordenacao: Parameters<typeof ordenarTabelasDiagnostico>[1]): string[] =>
    ordenarTabelasDiagnostico(lista, ordenacao).map((item) => item.nome)

  assert.deepEqual(nomes(null), [
    'b_tabela',
    'a_tabela',
    'c_tabela',
    'd_tabela',
    'e_tabela'
  ])
  assert.deepEqual(nomes({ coluna: 'tabela', direcao: 'asc' }), [
    'a_tabela',
    'b_tabela',
    'c_tabela',
    'd_tabela',
    'e_tabela'
  ])
  assert.deepEqual(nomes({ coluna: 'tabela', direcao: 'desc' }), [
    'e_tabela',
    'd_tabela',
    'c_tabela',
    'b_tabela',
    'a_tabela'
  ])

  // linhas nulas ficam no fim nos dois sentidos
  assert.deepEqual(nomes({ coluna: 'linhas', direcao: 'asc' }), [
    'c_tabela',
    'd_tabela',
    'e_tabela',
    'b_tabela',
    'a_tabela'
  ])
  assert.deepEqual(nomes({ coluna: 'linhas', direcao: 'desc' }), [
    'b_tabela',
    'd_tabela',
    'e_tabela',
    'c_tabela',
    'a_tabela'
  ])

  // engine nulo fica no fim; tamanho soma data + índice
  assert.deepEqual(nomes({ coluna: 'engine', direcao: 'asc' }), [
    'a_tabela',
    'd_tabela',
    'e_tabela',
    'b_tabela',
    'c_tabela'
  ])
  const porTamanhoDesc = ordenarTabelasDiagnostico(lista, {
    coluna: 'tamanho',
    direcao: 'desc'
  })
  assert.equal(porTamanhoDesc[0]?.nome, 'a_tabela')

  // estado: asc coloca erro primeiro e ok por último; desc inverte
  assert.deepEqual(nomes({ coluna: 'estado', direcao: 'asc' }), [
    'c_tabela',
    'b_tabela',
    'd_tabela',
    'a_tabela',
    'e_tabela'
  ])
  assert.deepEqual(nomes({ coluna: 'estado', direcao: 'desc' }), [
    'e_tabela',
    'a_tabela',
    'b_tabela',
    'd_tabela',
    'c_tabela'
  ])

  // problemas: primeiro os erros, depois avisos, depois sem achados
  const porAchados = ordenarTabelasDiagnostico(lista, {
    coluna: 'achados',
    direcao: 'asc'
  })
  assert.equal(porAchados[0]?.nome, 'c_tabela')
  assert.equal(porAchados[porAchados.length - 1]?.nome, 'e_tabela')
})
