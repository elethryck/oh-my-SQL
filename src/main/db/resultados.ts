import type { Connection } from 'mysql2/promise'
import type { ResultadoDebug } from '../../shared/tipos'

interface ConsultaEventos {
  on(
    evento: 'fields',
    ouvinte: (campos: Array<{ name?: string }> | undefined) => void
  ): void
  on(evento: 'result', ouvinte: (linha: Record<string, unknown>) => void): void
  on(evento: 'error', ouvinte: (erro: Error) => void): void
  on(evento: 'end', ouvinte: () => void): void
}

/** Mesmo limite usado na exibição da aba Saída. */
export const LIMITE_RESULTADOS_DEBUG = 200

export function valorResultado(valor: unknown): string {
  if (valor === null || valor === undefined) return 'NULL'
  if (Buffer.isBuffer(valor)) return valor.toString('hex')
  if (valor instanceof Date) return valor.toISOString()
  return String(valor)
}

/**
 * Executa um `CALL` e publica cada result set assim que o servidor o envia,
 * antes do fim da execução. O callback recebe o array vivo; a janela de debug
 * lê o estado pelo poll de `debug:estado`.
 */
export function coletarResultados(
  conexao: Connection,
  sql: string,
  aoAtualizar: (resultados: ResultadoDebug[]) => void
): Promise<ResultadoDebug[]> {
  return new Promise((resolver, rejeitar) => {
    const resultados: ResultadoDebug[] = []
    let colunas: string[] | null = null
    let linhas: string[][] = []
    let truncado = false
    let finalizado = false

    function fecharResultado(): void {
      if (colunas === null) return
      resultados.push({ colunas, linhas, truncado })
      colunas = null
      linhas = []
      truncado = false
    }

    function publicar(): void {
      // Inclui o result set em andamento para a janela ver as linhas durante
      // a pausa, antes de o próximo SELECT (ou o fim do CALL) chegar.
      if (colunas === null) {
        aoAtualizar([...resultados])
        return
      }
      aoAtualizar([...resultados, { colunas, linhas, truncado }])
    }

    const bruta = conexao as unknown as {
      connection: { query(sql: string): ConsultaEventos }
    }
    const consulta = bruta.connection.query(sql)

    consulta.on('fields', (campos: Array<{ name?: string }> | undefined) => {
      fecharResultado()
      if (!campos) {
        publicar()
        return
      }
      colunas = campos.map((campo) => String(campo.name ?? '?'))
      publicar()
    })

    consulta.on('result', (linha: Record<string, unknown>) => {
      if (colunas === null) return
      if (linhas.length >= LIMITE_RESULTADOS_DEBUG) {
        truncado = true
        return
      }
      linhas.push(colunas.map((coluna) => valorResultado(linha?.[coluna])))
      publicar()
    })

    consulta.on('error', (erro: Error) => {
      if (finalizado) return
      finalizado = true
      rejeitar(erro)
    })

    consulta.on('end', () => {
      if (finalizado) return
      finalizado = true
      fecharResultado()
      publicar()
      resolver(resultados)
    })
  })
}
