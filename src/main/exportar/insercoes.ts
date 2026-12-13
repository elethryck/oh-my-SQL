import { salvarDialogoNativo } from '../dialogo-nativo-electron'
import { writeFile } from 'node:fs/promises'
import type { PedidoInsertsResultado } from '../../shared/tipos'
import { listarColunas, obterDefinicao } from '../db/metadados'
import { caminhoInicial, lembrarPasta } from '../pastas'
import {
  dropIfExists,
  insertsDeLinhas,
  qualificado,
  semPontoFinal
} from '../dump/sql'

/** Exporta as linhas de uma consulta como INSERTs, com estrutura opcional. */
export async function exportarInserts(
  pedido: PedidoInsertsResultado
): Promise<string | null> {
  const colunasTabela = await listarColunas(pedido.perfilId, pedido.banco, pedido.tabela)
  const permitidas = new Set(colunasTabela.map((coluna) => coluna.nome))
  const invalidas = pedido.colunas.filter((coluna) => !permitidas.has(coluna))

  if (invalidas.length > 0) {
    throw new Error(`Colunas fora da tabela ${pedido.banco}.${pedido.tabela}: ${invalidas.join(', ')}`)
  }

  if (pedido.linhas.length === 0 && !pedido.incluirEstrutura) {
    throw new Error('Não há linhas para exportar.')
  }

  const tabela = qualificado(pedido.banco, pedido.tabela)
  let conteudo = `-- oh-my-SQL inserts\n-- Tabela: ${pedido.banco}.${pedido.tabela}\n`
  conteudo += `-- Linhas: ${pedido.linhas.length}\n\n`

  if (pedido.incluirEstrutura) {
    const definicao = await obterDefinicao(
      pedido.perfilId,
      pedido.banco,
      'tabela',
      pedido.tabela
    )

    if (pedido.incluirDrop) {
      conteudo += dropIfExists('tabela', pedido.banco, pedido.tabela)
    }
    conteudo += `${semPontoFinal(definicao)};\n\n`
  }

  conteudo += insertsDeLinhas(tabela, pedido.colunas, pedido.linhas, pedido.insercoes)

  const nome = (pedido.nomeSugerido || pedido.tabela).replace(/[\\/:*?"<>|]/g, '_')
  const { canceled, filePath } = await salvarDialogoNativo({
    title: 'Exportar INSERTs',
    defaultPath: caminhoInicial('insercoes', `${nome}-inserts.sql`),
    filters: [{ name: 'SQL', extensions: ['sql'] }]
  })

  if (canceled || !filePath) return null

  lembrarPasta('insercoes', filePath)
  await writeFile(filePath, conteudo, 'utf8')
  return filePath
}
