import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  gerarAlter,
  gerarCreate,
  validarDesign
} from '../src/shared/designer-sql.ts'
import type { EstruturaDesign } from '../src/shared/tipos.ts'

function estrutura(extra: Partial<EstruturaDesign> = {}): EstruturaDesign {
  return {
    banco: 'base',
    tabela: 'tabela',
    colunas: [
      {
        nome: 'id',
        tipo: 'INT',
        nulo: false,
        chavePrimaria: true,
        autoIncremento: true,
        padrao: '',
        comentario: ''
      },
      {
        nome: 'nome',
        tipo: 'VARCHAR(200)',
        nulo: true,
        chavePrimaria: false,
        autoIncremento: false,
        padrao: '',
        comentario: ''
      },
      {
        nome: 'obs',
        tipo: 'TEXT',
        nulo: true,
        chavePrimaria: false,
        autoIncremento: false,
        padrao: '',
        comentario: ''
      }
    ],
    indices: [],
    chaves: [],
    opcoes: { motor: 'InnoDB', charset: 'utf8mb4', collation: 'utf8mb4_general_ci', comentario: '' },
    ...extra
  }
}

test('índice com prefixo vira coluna(prefixo)', () => {
  const sql = gerarCreate(
    estrutura({
      indices: [
        {
          nome: 'idx_obs',
          unico: false,
          partes: [{ coluna: 'obs', prefixo: 50 }]
        }
      ]
    })
  )
  assert.match(sql, /INDEX `idx_obs` \(`obs`\(50\)\)/)
})

test('índice por expressão ganha parênteses duplos', () => {
  const sql = gerarCreate(
    estrutura({
      indices: [
        {
          nome: 'idx_lower',
          unico: true,
          partes: [{ expressao: 'lower(`nome`)' }]
        }
      ]
    })
  )
  assert.match(sql, /UNIQUE INDEX `idx_lower` \(\(lower\(`nome`\)\)\)/)
})

test('índice misto preserva a ordem das partes', () => {
  const sql = gerarCreate(
    estrutura({
      indices: [
        {
          nome: 'idx_misto',
          unico: false,
          partes: [
            { coluna: 'nome', prefixo: 20 },
            { expressao: 'lower(nome)' }
          ]
        }
      ]
    })
  )
  assert.match(sql, /INDEX `idx_misto` \(`nome`\(20\), \(lower\(nome\)\)\)/)
})

test('validação: prefixo só em texto/binário, expressão e prefixo válidos', () => {
  const erros = validarDesign(
    null,
    estrutura({
      indices: [
        {
          nome: 'idx_id',
          unico: false,
          partes: [{ coluna: 'id', prefixo: 10 }]
        },
        {
          nome: 'idx_expr',
          unico: false,
          partes: [{ expressao: 'lower(nome)' }]
        },
        {
          nome: 'idx_ruim',
          unico: false,
          partes: [{ expressao: '(select 1)' }]
        }
      ]
    })
  )
  assert.ok(erros.includes('indexPrefixType'))
  assert.ok(erros.includes('indexExpression'))
})

test('validação: prefixo zero ou expressão com prefixo', () => {
  const erros = validarDesign(
    null,
    estrutura({
      indices: [
        {
          nome: 'idx_zero',
          unico: false,
          partes: [{ coluna: 'nome', prefixo: 0 }]
        },
        {
          nome: 'idx_expr_prefixo',
          unico: false,
          partes: [{ expressao: 'lower(nome)', prefixo: 5 }]
        }
      ]
    })
  )
  assert.ok(erros.includes('indexPrefix'))
  assert.ok(erros.includes('indexPrefixExpression'))
})

test('expressão é bloqueada no MariaDB e no MySQL antigo', () => {
  const base = estrutura({
    indices: [
      { nome: 'idx_expr', unico: false, partes: [{ expressao: 'lower(nome)' }] }
    ]
  })
  assert.ok(
    validarDesign(null, base, '11.8.10-MariaDB-ubu2404').includes(
      'indexExpressionMariaDb'
    )
  )
  assert.ok(validarDesign(null, base, '5.7.44').includes('indexExpressionVersion'))
  const mysql8 = validarDesign(null, base, '8.0.36')
  assert.equal(mysql8.includes('indexExpressionVersion'), false)
  assert.equal(mysql8.includes('indexExpressionMariaDb'), false)
})

test('alteração detecta prefixo e expressão novos', () => {
  const original = estrutura({
    indices: [
      { nome: 'idx_nome', unico: false, partes: [{ coluna: 'nome' }] }
    ]
  })
  const novo = estrutura({
    indices: [
      {
        nome: 'idx_nome',
        unico: false,
        partes: [{ coluna: 'nome', prefixo: 10 }]
      },
      {
        nome: 'idx_obs',
        unico: false,
        partes: [{ coluna: 'obs', prefixo: 50 }]
      }
    ]
  })
  const sql = gerarAlter(original, novo)
  assert.match(sql, /DROP INDEX `idx_nome`/)
  assert.match(sql, /ADD INDEX `idx_nome` \(`nome`\(10\)\)/)
  assert.match(sql, /ADD INDEX `idx_obs` \(`obs`\(50\)\)/)
})

function comOriginais(base: EstruturaDesign): EstruturaDesign {
  return {
    ...base,
    colunas: base.colunas.map((coluna) => ({ ...coluna, original: coluna.nome }))
  }
}

test('reordenar colunas emite MODIFY com FIRST/AFTER só nas que mudam de predecessor', () => {
  const original = comOriginais(estrutura())
  const colunas = original.colunas
  const novo = comOriginais(
    estrutura({ colunas: [colunas[2], colunas[0], colunas[1]] })
  )
  const sql = gerarAlter(original, novo)
  assert.match(sql, /MODIFY COLUMN `obs`[^;]*FIRST/)
  // id: predecessor original era nenhum (era a primeira), novo é obs
  assert.match(sql, /MODIFY COLUMN `id`[^;]*AFTER `obs`/)
  // nome: predecessor continua id nos dois lados — sem cláusula
  assert.ok(!/MODIFY COLUMN `nome`/.test(sql))
})

test('coluna nova no meio nasce com AFTER; no começo, com FIRST', () => {
  const original = comOriginais(estrutura())
  const meio = comOriginais(
    estrutura({
      colunas: [
        original.colunas[0],
        { nome: 'nova', tipo: 'INT', nulo: true, chavePrimaria: false, autoIncremento: false, padrao: '', comentario: '' },
        original.colunas[1],
        original.colunas[2]
      ]
    })
  )
  const sqlMeio = gerarAlter(original, meio)
  assert.match(sqlMeio, /ADD COLUMN `nova` INT NULL AFTER `id`/)
  // quem vinha depois também ganha AFTER dela (predecessor mudou)
  assert.match(sqlMeio, /MODIFY COLUMN `nome`[^;]*AFTER `nova`/)

  const inicio = comOriginais(
    estrutura({
      colunas: [
        { nome: 'primeira', tipo: 'INT', nulo: true, chavePrimaria: false, autoIncremento: false, padrao: '', comentario: '' },
        ...original.colunas
      ]
    })
  )
  assert.match(gerarAlter(original, inicio), /ADD COLUMN `primeira` INT NULL FIRST/)
})

test('renomear e mover combina CHANGE com a posição', () => {
  const original = comOriginais(estrutura())
  const colunas = original.colunas
  const novo = estrutura({
    colunas: [
      { ...colunas[1], nome: 'titulo', original: 'nome' },
      { ...colunas[0], original: 'id' },
      { ...colunas[2], original: 'obs' }
    ]
  })
  const sql = gerarAlter(original, novo)
  assert.match(sql, /CHANGE COLUMN `nome` `titulo` VARCHAR\(200\) NULL FIRST/)
})
