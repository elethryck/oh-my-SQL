import type { Connection } from 'mysql2/promise'
import type { EstadoBinlog } from '../../shared/tipos'

/**
 * Tenta desligar o binlog apenas na conexão informada (`SESSION`). O servidor e
 * as conexões normais do cliente continuam gravando o binlog. Exige SUPER ou
 * SYSTEM_VARIABLES_ADMIN no MySQL 8; sem privilégio, apenas reporta o erro para
 * a janela de debug avisar.
 */
export async function suprimirBinlogSessao(
  conexao: Connection
): Promise<EstadoBinlog> {
  try {
    const [linhas] = await conexao.query(
      'SELECT @@global.log_bin AS ligado'
    )
    const bruto = (linhas as Array<{ ligado?: unknown }>)[0]?.ligado
    const ligado =
      bruto === 1 ||
      bruto === '1' ||
      String(bruto ?? '').toUpperCase() === 'ON'

    if (!ligado) return { ligado: false, suprimido: false }

    try {
      await conexao.query('SET SESSION sql_log_bin = 0')
      return { ligado: true, suprimido: true }
    } catch (falha) {
      return {
        ligado: true,
        suprimido: false,
        erro: falha instanceof Error ? falha.message : String(falha)
      }
    }
  } catch (falha) {
    // Servidor antigo/sem permissão para ler log_bin: o debug continua, mas
    // não há como garantir a supressão.
    return {
      ligado: false,
      suprimido: false,
      erro: falha instanceof Error ? falha.message : String(falha)
    }
  }
}
