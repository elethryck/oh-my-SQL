import test from 'node:test'
import assert from 'node:assert/strict'
import {
  completarSql,
  fontesDeTabela,
  prepararIndiceEsquema
} from '../src/shared/completar-sql.ts'
import { mascararSql } from '../src/shared/sql.ts'

const esquema = {
  clientes: ['id', 'nome', 'email', 'cidade'],
  pedidos: ['id', 'cliente_id', 'total', 'criado_em'],
  'itens pedido': ['id', 'pedido_id', 'produto']
}
const indice = prepararIndiceEsquema('loja', esquema)

/** `|` marca a posição do cursor; o texto enviado não contém o marcador. */
function comp(marcado: string, explicito = false) {
  const pos = marcado.indexOf('|')
  const texto = marcado.replace('|', '')
  const resultado = completarSql(texto, pos, indice, explicito)
  return { texto, pos, resultado }
}

function rotulos(resultado: ReturnType<typeof completarSql>): string[] {
  return (resultado?.opcoes ?? []).map((opcao) => opcao.label)
}

test('sugere nome de campo não qualificado (antes e depois do FROM)', () => {
  const antes = comp('SELECT ema|')
  assert.ok(antes.resultado)
  assert.equal(antes.resultado.from, antes.pos - 3)
  assert.deepEqual(rotulos(antes.resultado), ['email'])
  assert.equal(antes.resultado.opcoes[0]?.detail, 'clientes')
  assert.equal(antes.resultado.opcoes[0]?.type, 'property')

  const depois = comp('SELECT ema| FROM clientes')
  assert.deepEqual(rotulos(depois.resultado), ['email'])
  assert.equal(depois.resultado?.opcoes[0]?.detail, 'clientes')

  const where = comp('SELECT * FROM pedidos WHERE to|')
  assert.deepEqual(rotulos(where.resultado), ['total'])

  const meio = comp('SELECT no| FROM clientes')
  assert.deepEqual(rotulos(meio.resultado), ['nome'])
  assert.equal(meio.resultado?.from, 7)

  const fuzzy = comp('SELECT em| FROM clientes')
  assert.deepEqual(rotulos(fuzzy.resultado), ['email'])
  const fuzzyTodos = comp('SELECT em|')
  assert.deepEqual(rotulos(fuzzyTodos.resultado), ['criado_em', 'email'])
})

test('sugere campos de tabelas e aliases citados no FROM/JOIN, sem duplicar colunas', () => {
  const join = comp(
    'SELECT * FROM clientes c JOIN pedidos p ON p.cliente_id = c.id WHERE to|'
  )
  assert.deepEqual(rotulos(join.resultado), ['total'])
  assert.equal(join.resultado?.opcoes[0]?.detail, 'pedidos')

  const ids = comp('SELECT i| FROM clientes c JOIN pedidos p ON c.id = p.cliente_id')
  const opcoesId = ids.resultado?.opcoes.filter((opcao) => opcao.label === 'id') ?? []
  assert.equal(opcoesId.length, 1)
  assert.equal(opcoesId[0]?.detail, 'clientes +1')

  // Alias sugerido no contexto de coluna (não qualificado)
  const alias = comp('SELECT c| FROM clientes c WHERE id > 0')
  assert.ok(alias.resultado?.opcoes.some((opcao) => opcao.label === 'c' && opcao.type === 'variable'))
})

test('qualificador alias/tabela/banco é insensitive a caixa e resolve colunas', () => {
  const alias = comp('SELECT c.ema| FROM clientes c')
  assert.deepEqual(rotulos(alias.resultado), ['email'])
  assert.equal(alias.resultado?.from, alias.pos - 3)

  const aliasMaiusculo = comp('SELECT C.EM| FROM clientes c')
  assert.deepEqual(rotulos(aliasMaiusculo.resultado), ['email'])

  const tabelaMaiuscula = comp('SELECT CLIENTES.| FROM clientes')
  assert.deepEqual(rotulos(tabelaMaiuscula.resultado), [
    'id',
    'nome',
    'email',
    'cidade'
  ])

  const bancoTabela = comp('SELECT loja.clientes.| FROM clientes')
  assert.deepEqual(rotulos(bancoTabela.resultado), [
    'id',
    'nome',
    'email',
    'cidade'
  ])

  const tabelaBanco = comp('SELECT LOJA.PEDIDOS.to| FROM clientes')
  assert.deepEqual(rotulos(tabelaBanco.resultado), ['total'])

  const aliasQualificado = comp('SELECT * FROM loja.clientes AS c WHERE c.ci|')
  assert.deepEqual(rotulos(aliasQualificado.resultado), ['cidade'])

  const aliasAntesDoFrom = comp('SELECT c.ema| FROM clientes c')
  assert.deepEqual(rotulos(aliasAntesDoFrom.resultado), ['email'])
})

test('após FROM/JOIN/UPDATE/INSERT INTO sugere tabelas; após ponto do banco também', () => {
  const from = comp('SELECT * FROM cl|')
  assert.deepEqual(rotulos(from.resultado), ['clientes'])
  assert.equal(from.resultado?.opcoes[0]?.type, 'type')

  const fromVazio = comp('SELECT * FROM |', true)
  assert.deepEqual(rotulos(fromVazio.resultado), [
    'clientes',
    'itens pedido',
    'pedidos'
  ])
  assert.equal(comp('SELECT * FROM |', false).resultado, null)

  const join = comp('SELECT * FROM clientes JOIN ped|')
  assert.ok(rotulos(join.resultado).includes('pedidos'))

  const banco = comp('SELECT * FROM loja.|')
  assert.deepEqual(rotulos(banco.resultado), [
    'clientes',
    'itens pedido',
    'pedidos'
  ])

  const update = comp('UPDATE clientes SET no|')
  assert.deepEqual(rotulos(update.resultado), ['nome'])

  const insert = comp('INSERT INTO pedidos (to|')
  assert.deepEqual(rotulos(insert.resultado), ['total'])

  const deleteFrom = comp('DELETE FROM pedidos WHERE cl|')
  assert.deepEqual(rotulos(deleteFrom.resultado), ['cliente_id'])
})

test('identificadores com espaço/crase usam apply com crases', () => {
  const tabelas = comp('SELECT * FROM iten|')
  assert.deepEqual(rotulos(tabelas.resultado), ['itens pedido'])
  assert.equal(tabelas.resultado?.opcoes[0]?.apply, '`itens pedido`')

  const colunas = comp('SELECT * FROM `itens pedido` i WHERE i.pr|')
  assert.deepEqual(rotulos(colunas.resultado), ['produto'])

  const fallback = comp('SELECT pro| FROM `itens pedido`')
  assert.deepEqual(rotulos(fallback.resultado), ['produto'])
})

test('FROM dentro de função (EXTRACT) ou subconsulta não vira tabela', () => {
  const extrato = mascararSql('SELECT EXTRACT(YEAR FROM criado_em) FROM pedidos')
  assert.deepEqual(
    fontesDeTabela(extrato, 'loja').map((fonte) => fonte.tabela),
    ['pedidos']
  )
  // Dentro da função: ignora o FROM interno e usa o FROM externo.
  const completarExtract = comp('SELECT EXTRACT(YEAR FROM cr|) FROM pedidos')
  assert.deepEqual(rotulos(completarExtract.resultado), ['criado_em'])

  const subconsulta = mascararSql(
    'SELECT * FROM clientes WHERE id IN (SELECT cliente_id FROM pedidos)'
  )
  assert.deepEqual(
    fontesDeTabela(subconsulta, 'loja').map((fonte) => fonte.tabela),
    ['clientes']
  )
  // Dentro da subconsulta usa as tabelas da subconsulta, não a externa.
  const dentroSub = comp(
    'SELECT * FROM clientes WHERE id IN (SELECT to| FROM pedidos)'
  )
  assert.deepEqual(rotulos(dentroSub.resultado), ['total'])
  assert.equal(dentroSub.resultado?.opcoes[0]?.detail, 'pedidos')
})

test('não completa dentro de string ou comentário e usa fallback para CTE/outro banco', () => {
  assert.equal(comp("SELECT 'em|").resultado, null)
  assert.equal(comp('SELECT em -- comentario|', false).resultado, null)

  const cte = comp('WITH x AS (SELECT 1) SELECT ema| FROM x')
  assert.ok(rotulos(cte.resultado).includes('email'))

  const outroBanco = comp('SELECT * FROM outra.clientes WHERE ema|')
  assert.ok(rotulos(outroBanco.resultado).includes('email'))
})
