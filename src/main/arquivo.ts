import { abrirDialogoNativo, salvarDialogoNativo } from './dialogo-nativo-electron'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { ChaveI18n } from '../shared/i18n'
import { traduzir } from '../shared/i18n'
import {
  formatarTamanhoArquivo,
  LIMITE_ARQUIVO_EDITOR_BYTES,
  LIMITE_ARQUIVO_EDITOR_MB
} from '../shared/arquivo'
import type { ArquivoSalvo, ArquivoSql, PedidoSalvarArquivo } from '../shared/tipos'
import { idiomaAtual } from './config'
import { janelaDoDialogo, perguntarMensagem } from './mensagem-app'

function t(chave: ChaveI18n): string {
  return traduzir(idiomaAtual(), chave)
}

/** Nome sugerido do save-as já com `.sql` (título de aba pode não ter). */
function nomeArquivoSql(nomeSugerido: string | undefined): string {
  const base = nomeSugerido?.trim() || 'consulta.sql'
  return extname(base).toLowerCase() === '.sql' ? base : `${base}.sql`
}

function filtros(): Electron.FileFilter[] {
  return [
    { name: t('file.filterSql'), extensions: ['sql'] },
    { name: t('file.filterAll'), extensions: ['*'] }
  ]
}

import { caminhoInicial, lembrarPasta, pastaInicial } from './pastas'

export async function abrirArquivo(): Promise<ArquivoSql | null> {
  const resultado = await abrirDialogoNativo({
    title: t('file.openDialog'),
    defaultPath: pastaInicial('sql'),
    properties: ['openFile'],
    filters: filtros()
  })

  const caminho = resultado.canceled ? undefined : resultado.filePaths[0]
  if (!caminho) return null

  lembrarPasta('sql', caminho)
  const informacao = await stat(caminho)
  if (informacao.size > LIMITE_ARQUIVO_EDITOR_BYTES) {
    // Também deixa o próximo Importar SQL abrindo na mesma pasta.
    lembrarPasta('importarSql', caminho)
    const idioma = idiomaAtual()
    const escolha = await perguntarMensagem(janelaDoDialogo(), {
      tipo: 'warning',
      titulo: traduzir(idioma, 'file.tooLargeTitle'),
      mensagem: traduzir(idioma, 'file.tooLarge', {
        name: basename(caminho),
        size: formatarTamanhoArquivo(informacao.size),
        limit: `${LIMITE_ARQUIVO_EDITOR_MB} MB`
      }),
      botoes: [
        { rotulo: traduzir(idioma, 'form.cancel') },
        { rotulo: traduzir(idioma, 'file.tooLargeOpenAnyway'), perigo: true }
      ],
      padrao: 0,
      cancelar: 0
    })
    if (escolha !== 1) return null
  }
  const conteudo = (await readFile(caminho, 'utf8')).replace(/^\uFEFF/, '')
  return { caminho, nome: basename(caminho), conteudo }
}

export async function salvarArquivo(
  pedido: PedidoSalvarArquivo
): Promise<ArquivoSalvo | null> {
  let caminho = typeof pedido.caminho === 'string' ? pedido.caminho.trim() : ''

  if (!caminho) {
    const resultado = await salvarDialogoNativo({
      title: t('file.saveDialog'),
      defaultPath: caminhoInicial('sql', nomeArquivoSql(pedido.nomeSugerido)),
      filters: [{ name: t('file.filterSql'), extensions: ['sql'] }]
    })

    if (resultado.canceled || !resultado.filePath) return null
    caminho = resultado.filePath
  }

  if (!extname(caminho)) caminho = `${caminho}.sql`

  lembrarPasta('sql', caminho)
  await writeFile(caminho, String(pedido.conteudo ?? ''), 'utf8')
  return { caminho, nome: basename(caminho) }
}
