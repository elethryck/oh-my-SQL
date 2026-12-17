import {
  BrowserWindow,
  dialog,
  type OpenDialogOptions,
  type OpenDialogReturnValue,
  type SaveDialogOptions,
  type SaveDialogReturnValue
} from 'electron'
import { dialogoNativoUnico, garantirExtensaoPadrao } from './dialogo-nativo'
import {
  pedirSeletorArquivo,
  resolverInicialSeletor
} from './seletor-arquivo'

/** Janela que recebe o diálogo como modal (a ativa no momento do clique). */
function janelaDoDialogo(): BrowserWindow | null {
  const foco = BrowserWindow.getFocusedWindow()
  if (foco && !foco.isDestroyed()) return foco
  return (
    BrowserWindow.getAllWindows().find(
      (janela) => !janela.isDestroyed() && janela.isVisible()
    ) ?? null
  )
}

/**
 * O seletor próprio (tema do app) é o padrão; o nativo do SO fica como
 * fallback atrás de `OHMY_DIALOGO_NATIVO=1` ou quando não há janela para
 * exibir o seletor próprio.
 */
function usarNativo(): boolean {
  return process.env.OHMY_DIALOGO_NATIVO === '1'
}

export function abrirDialogoNativo(
  opcoes: OpenDialogOptions
): Promise<OpenDialogReturnValue> {
  const janela = janelaDoDialogo()
  if (usarNativo() || !janela) {
    return dialogoNativoUnico(
      () =>
        janela
          ? dialog.showOpenDialog(janela, opcoes)
          : dialog.showOpenDialog(opcoes),
      { canceled: true, filePaths: [] }
    )
  }

  const alvo = janela
  return dialogoNativoUnico(
    async () => {
      const inicial = resolverInicialSeletor(opcoes.defaultPath ?? '')
      const caminho = await pedirSeletorArquivo(alvo, {
        modo: 'abrir',
        titulo: opcoes.title,
        rotuloBotao: opcoes.buttonLabel,
        diretorioInicial: inicial.diretorio,
        filtros: (opcoes.filters ?? []).map((filtro) => ({
          nome: filtro.name,
          extensoes: filtro.extensions
        }))
      })
      return caminho
        ? { canceled: false, filePaths: [caminho] }
        : { canceled: true, filePaths: [] }
    },
    { canceled: true, filePaths: [] }
  )
}

export async function salvarDialogoNativo(
  opcoes: SaveDialogOptions
): Promise<SaveDialogReturnValue> {
  const janela = janelaDoDialogo()

  if (usarNativo() || !janela) {
    const resultado = await dialogoNativoUnico(
      () =>
        janela
          ? dialog.showSaveDialog(janela, opcoes)
          : dialog.showSaveDialog(opcoes),
      { canceled: true, filePath: '' }
    )
    if (resultado.canceled || !resultado.filePath) return resultado
    return {
      ...resultado,
      filePath: garantirExtensaoPadrao(resultado.filePath, opcoes.defaultPath)
    }
  }

  const alvo = janela
  const resultado = await dialogoNativoUnico(
    async () => {
      const inicial = resolverInicialSeletor(opcoes.defaultPath ?? '')
      const caminho = await pedirSeletorArquivo(alvo, {
        modo: 'salvar',
        titulo: opcoes.title,
        rotuloBotao: opcoes.buttonLabel,
        diretorioInicial: inicial.diretorio,
        nomeSugerido: inicial.nomeSugerido,
        filtros: (opcoes.filters ?? []).map((filtro) => ({
          nome: filtro.name,
          extensoes: filtro.extensions
        }))
      })
      return caminho
        ? { canceled: false, filePath: caminho }
        : { canceled: true, filePath: '' }
    },
    { canceled: true, filePath: '' }
  )
  if (resultado.canceled || !resultado.filePath) return resultado
  return {
    ...resultado,
    filePath: garantirExtensaoPadrao(resultado.filePath, opcoes.defaultPath)
  }
}
