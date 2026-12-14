import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { extrairNotasVersao, type NotasVersao } from '../shared/novidades'

/**
 * Lê o `CHANGELOG.md` (empacotado com o app) e devolve a seção da versão em
 * execução. Sem rede: funciona offline e depois de uma atualização.
 */
export async function lerNovidades(): Promise<NotasVersao | null> {
  try {
    const texto = await readFile(join(app.getAppPath(), 'CHANGELOG.md'), 'utf8')
    return extrairNotasVersao(texto, app.getVersion())
  } catch {
    // Build sem o CHANGELOG (ex.: empacotamento antigo) ou arquivo ilegível.
    return null
  }
}
