/**
 * Trava global para diálogos nativos de arquivo (abrir/salvar). O Electron
 * permite mais de um `showOpenDialog`/`showSaveDialog` pendente; cliques
 * repetidos no botão abrem várias janelas do SO. Enquanto um diálogo está
 * aberto, as chamadas seguintes recebem o valor de "cancelado" na hora.
 */
let aberto = false

export async function dialogoNativoUnico<T>(
  abrir: () => Promise<T>,
  cancelado: T
): Promise<T> {
  if (aberto) return cancelado
  aberto = true
  try {
    return await abrir()
  } finally {
    aberto = false
  }
}
