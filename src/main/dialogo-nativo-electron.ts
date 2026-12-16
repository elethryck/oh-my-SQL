import {
  BrowserWindow,
  dialog,
  type OpenDialogOptions,
  type OpenDialogReturnValue,
  type SaveDialogOptions,
  type SaveDialogReturnValue
} from 'electron'
import { dialogoNativoUnico, garantirExtensaoPadrao } from './dialogo-nativo'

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

export function abrirDialogoNativo(
  opcoes: OpenDialogOptions
): Promise<OpenDialogReturnValue> {
  const janela = janelaDoDialogo()
  return dialogoNativoUnico(
    () =>
      janela
        ? dialog.showOpenDialog(janela, opcoes)
        : dialog.showOpenDialog(opcoes),
    { canceled: true, filePaths: [] }
  )
}

export async function salvarDialogoNativo(
  opcoes: SaveDialogOptions
): Promise<SaveDialogReturnValue> {
  const janela = janelaDoDialogo()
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
