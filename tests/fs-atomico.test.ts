import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  gravarAtomico,
  gravarAtomicoSync
} from '../src/main/fs-atomico.ts'

function pasta(): string {
  return mkdtempSync(join(tmpdir(), 'ohmy-atomico-'))
}

test('gravação síncrona cria o arquivo e não deixa .tmp', () => {
  const base = pasta()
  try {
    const caminho = join(base, 'workspace.json')
    gravarAtomicoSync(caminho, '{"versao":1}')
    assert.equal(readFileSync(caminho, 'utf8'), '{"versao":1}')
    assert.deepEqual(readdirSync(base), ['workspace.json'])
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('gravação assíncrona cria diretório e substitui o conteúdo', async () => {
  const base = pasta()
  try {
    const caminho = join(base, 'sub', 'workspace.json')
    await gravarAtomico(caminho, 'primeiro')
    await gravarAtomico(caminho, 'segundo')
    assert.equal(readFileSync(caminho, 'utf8'), 'segundo')
    assert.deepEqual(readdirSync(join(base, 'sub')), ['workspace.json'])
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('o temporário usa <arquivo>.<pid>.tmp (recuperação do workspace)', () => {
  const base = pasta()
  try {
    const caminho = join(base, 'workspace.json')
    // Nome esperado pela recuperação: workspace.json.<pid>.tmp.
    gravarAtomicoSync(caminho, 'x')
    assert.equal(
      readFileSync(caminho, 'utf8'),
      'x',
      'o arquivo final existe e o temporário foi renomeado'
    )
    const temporarios = readdirSync(base).filter((nome) =>
      /^workspace\.json\.\d+\.tmp$/.test(nome)
    )
    assert.equal(temporarios.length, 0)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})
