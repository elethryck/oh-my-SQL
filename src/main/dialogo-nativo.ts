import { extname } from 'node:path'

/**
 * O diálogo nativo de salvar não anexa extensão sozinho (no Linux ele
 * devolve o nome digitado como está, mesmo com o filtro informando o tipo):
 * arquivo exportado ficava sem extensão. Se o caminho devolvido não tiver
 * nenhuma, anexa a do `defaultPath` (que é a do formato escolhido); extensão
 * digitada pelo usuário — ainda que outra — é respeitada.
 */
export function garantirExtensaoPadrao(
  caminho: string,
  caminhoPadrao: string | undefined
): string {
  if (!caminho) return caminho
  const extensaoPadrao = caminhoPadrao ? extname(caminhoPadrao) : ''
  if (!extensaoPadrao || extname(caminho) !== '') return caminho
  return caminho + extensaoPadrao
}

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
