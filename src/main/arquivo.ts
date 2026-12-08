import { dialog } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { ChaveI18n } from '../shared/i18n'
import { traduzir } from '../shared/i18n'
import type { ArquivoSalvo, ArquivoSql, PedidoSalvarArquivo } from '../shared/tipos'
import { idiomaAtual } from './config'

function t(chave: ChaveI18n): string {
  return traduzir(idiomaAtual(), chave)
}

function filtros(): Electron.FileFilter[] {
  return [
    { name: t('file.filterSql'), extensions: ['sql'] },
    { name: t('file.filterAll'), extensions: ['*'] }
  ]
}

export async function abrirArquivo(): Promise<ArquivoSql | null> {
  const resultado = await dialog.showOpenDialog({
    title: t('file.openDialog'),
    properties: ['openFile'],
    filters: filtros()
  })

  const caminho = resultado.canceled ? undefined : resultado.filePaths[0]
  if (!caminho) return null

  const conteudo = (await readFile(caminho, 'utf8')).replace(/^\uFEFF/, '')
  return { caminho, nome: basename(caminho), conteudo }
}

export async function salvarArquivo(
  pedido: PedidoSalvarArquivo
): Promise<ArquivoSalvo | null> {
  let caminho = typeof pedido.caminho === 'string' ? pedido.caminho.trim() : ''

  if (!caminho) {
    const resultado = await dialog.showSaveDialog({
      title: t('file.saveDialog'),
      defaultPath: pedido.nomeSugerido?.trim() || 'consulta.sql',
      filters: [{ name: t('file.filterSql'), extensions: ['sql'] }]
    })

    if (resultado.canceled || !resultado.filePath) return null
    caminho = resultado.filePath
  }

  if (!extname(caminho)) caminho = `${caminho}.sql`

  await writeFile(caminho, String(pedido.conteudo ?? ''), 'utf8')
  return { caminho, nome: basename(caminho) }
}
