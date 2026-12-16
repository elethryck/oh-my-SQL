import { salvarDialogoNativo } from '../dialogo-nativo-electron'
import { writeFile } from 'node:fs/promises'
import * as XLSX from 'xlsx'
import type { FormatoExportacao, PedidoExportacao, ValorCelula } from '../../shared/tipos'
import { caminhoInicial, lembrarPasta } from '../pastas'

const EXTENSAO: Record<FormatoExportacao, string> = {
  csv: 'csv',
  txt: 'txt',
  xml: 'xml',
  xlsx: 'xlsx'
}

const FILTRO: Record<FormatoExportacao, { name: string; extensions: string[] }> = {
  csv: { name: 'CSV', extensions: ['csv'] },
  txt: { name: 'Texto', extensions: ['txt'] },
  xml: { name: 'XML', extensions: ['xml'] },
  xlsx: { name: 'Excel', extensions: ['xlsx'] }
}

function texto(valor: ValorCelula): string {
  return valor === null ? '' : String(valor)
}

function celulaCsv(valor: ValorCelula): string {
  const bruto = texto(valor)
  return /[";\r\n]/.test(bruto) ? `"${bruto.replace(/"/g, '""')}"` : bruto
}

function escaparXml(valor: ValorCelula): string {
  return texto(valor)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Gera o conteúdo do arquivo no formato pedido. */
export function gerarConteudo(pedido: PedidoExportacao): string | Buffer {
  if (pedido.formato === 'csv') {
    const linhas = [pedido.colunas.map(celulaCsv).join(';')]
    for (const linha of pedido.linhas) linhas.push(linha.map(celulaCsv).join(';'))
    return `\uFEFF${linhas.join('\r\n')}\r\n`
  }

  if (pedido.formato === 'txt') {
    const linhas = [pedido.colunas.join('\t')]
    for (const linha of pedido.linhas) linhas.push(linha.map(texto).join('\t'))
    return `${linhas.join('\r\n')}\r\n`
  }

  if (pedido.formato === 'xml') {
    const linhas: string[] = ['<?xml version="1.0" encoding="UTF-8"?>', '<resultado>']

    for (const linha of pedido.linhas) {
      linhas.push('  <linha>')
      pedido.colunas.forEach((coluna, indice) => {
        linhas.push(`    <coluna nome="${escaparXml(coluna)}">${escaparXml(linha[indice])}</coluna>`)
      })
      linhas.push('  </linha>')
    }

    linhas.push('</resultado>')
    return `${linhas.join('\n')}\n`
  }

  // Números como números: célula numérica no Excel (somar/ordenar lá),
  // não texto formatado. Texto continua texto.
  const dados = [
    pedido.colunas,
    ...pedido.linhas.map((linha) =>
      linha.map((valor) => (typeof valor === 'number' ? valor : texto(valor)))
    )
  ]
  const planilha = XLSX.utils.aoa_to_sheet(dados)
  const pasta = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(pasta, planilha, 'Resultado')

  return XLSX.write(pasta, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}

export async function exportarGrade(pedido: PedidoExportacao): Promise<string | null> {
  if (!FILTRO[pedido.formato]) throw new Error(`Formato de exportação inválido: ${String(pedido.formato)}`)
  const nome = (pedido.nomeSugerido || 'resultado').replace(/[\\/:*?"<>|]/g, '_')

  const { canceled, filePath } = await salvarDialogoNativo({
    title: `Exportar como ${FILTRO[pedido.formato].name}`,
    defaultPath: caminhoInicial('grade', `${nome}.${EXTENSAO[pedido.formato]}`),
    filters: [FILTRO[pedido.formato]]
  })

  if (canceled || !filePath) return null

  lembrarPasta('grade', filePath)
  await writeFile(filePath, gerarConteudo(pedido))
  return filePath
}
