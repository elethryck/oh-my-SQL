import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { formatarSql } from '../src/shared/formatador-sql.ts'

/**
 * Fixtures douradas do formatador: cada `<nome>.entrada.sql` tem um
 * `<nome>.esperado.sql` com a formatação aceita. Se uma mudança no formatador
 * alterar a saída, o teste falha mostrando expected vs actual — aí você
 * decide: corrigir o formatador ou aceitar a nova saída com
 * `ATUALIZAR_FIXTURES=1 npm test` (regrava os `.esperado.sql`).
 * Toda fixture também precisa ser idempotente (formatar duas vezes = igual).
 */

const DIR = join(import.meta.dirname, 'fixtures', 'formatacao')
const ATUALIZAR = process.env.ATUALIZAR_FIXTURES === '1'

const entradas = readdirSync(DIR)
  .filter((arquivo) => arquivo.endsWith('.entrada.sql'))
  .sort()

assert.ok(entradas.length > 0, 'nenhuma fixture em tests/fixtures/formatacao')

function primeiraDiferenca(esperado: string, atual: string): string {
  const linhasEsperado = esperado.split('\n')
  const linhasAtual = atual.split('\n')
  const total = Math.max(linhasEsperado.length, linhasAtual.length)
  for (let i = 0; i < total; i += 1) {
    if (linhasEsperado[i] !== linhasAtual[i]) {
      return [
        `primeira diferença na linha ${i + 1}:`,
        `  esperado: ${JSON.stringify(linhasEsperado[i] ?? '<sem linha>')}`,
        `  atual:    ${JSON.stringify(linhasAtual[i] ?? '<sem linha>')}`
      ].join('\n')
    }
  }
  return 'saídas diferem apenas no fim do arquivo'
}

for (const arquivo of entradas) {
  const nome = arquivo.replace(/\.entrada\.sql$/, '')
  test(`fixture formatador: ${nome}`, () => {
    const entrada = readFileSync(join(DIR, arquivo), 'utf8')
    const caminhoEsperado = join(DIR, `${nome}.esperado.sql`)
    const atual = formatarSql(entrada)

    // Segunda formatação tem que ser ponto fixo (o F12 repetido relatado).
    assert.equal(
      formatarSql(atual),
      atual,
      `fixture ${nome} não é idempotente: formatar de novo muda a saída`
    )

    if (ATUALIZAR) {
      writeFileSync(caminhoEsperado, `${atual}\n`)
      console.log(`  fixture ${nome} atualizada (ATUALIZAR_FIXTURES=1)`)
      return
    }

    // No Windows o checkout converte os .sql para CRLF; a saída do
    // formatador é sempre LF.
    const esperado = readFileSync(caminhoEsperado, 'utf8').replace(/\r\n?/g, '\n')
    assert.equal(
      atual,
      esperado.trimEnd(),
      [
        `A formatação de "${nome}" mudou.`,
        primeiraDiferenca(esperado.trimEnd(), atual),
        'Se a nova saída estiver certa, rode `ATUALIZAR_FIXTURES=1 npm test`',
        'para aceitar; senão, corrija o formatador.'
      ].join('\n')
    )
  })
}
