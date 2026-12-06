import { app, dialog } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { PedidoCsv, ValorCelula } from '../../shared/tipos'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'

function celula(valor: ValorCelula): string {
  if (valor === null) return ''
  const texto = String(valor)
  return /[";\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto
}

export async function exportarCsv(pedido: PedidoCsv): Promise<string | null> {
  const nome = pedido.nomeSugerido.replace(/[\\/:*?"<>|]/g, '_') || 'resultado'

  const { canceled, filePath } = await dialog.showSaveDialog({
    title: traduzir(idiomaAtual(), 'csv.dialogTitle'),
    defaultPath: join(app.getPath('documents'), `${nome}.csv`),
    filters: [{ name: traduzir(idiomaAtual(), 'csv.filter'), extensions: ['csv'] }]
  })

  if (canceled || !filePath) return null

  const linhas = [pedido.colunas.map(celula).join(';')]
  for (const linha of pedido.linhas) {
    linhas.push(linha.map(celula).join(';'))
  }

  // BOM para o Excel reconhecer UTF-8; ';' como separador (padrão pt-BR).
  await writeFile(filePath, `\uFEFF${linhas.join('\r\n')}\r\n`, 'utf8')
  return filePath
}
