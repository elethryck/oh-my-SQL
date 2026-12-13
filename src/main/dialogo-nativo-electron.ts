import {
  dialog,
  type OpenDialogOptions,
  type OpenDialogReturnValue,
  type SaveDialogOptions,
  type SaveDialogReturnValue
} from 'electron'
import { dialogoNativoUnico } from './dialogo-nativo'

export function abrirDialogoNativo(
  opcoes: OpenDialogOptions
): Promise<OpenDialogReturnValue> {
  return dialogoNativoUnico(
    () => dialog.showOpenDialog(opcoes),
    { canceled: true, filePaths: [] }
  )
}

export function salvarDialogoNativo(
  opcoes: SaveDialogOptions
): Promise<SaveDialogReturnValue> {
  return dialogoNativoUnico(
    () => dialog.showSaveDialog(opcoes),
    { canceled: true, filePath: '' }
  )
}
