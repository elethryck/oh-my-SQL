import { BrowserWindow, dialog, ipcMain } from 'electron'
import type { PedidoMensagemApp } from '../shared/tipos'


let janelaPrincipal: BrowserWindow | null = null

/**
 * Janela principal registrada na criação (index.ts). Pedidos de diálogo vão
 * para ela por padrão — a janela de debug não monta todos os provedores (o
 * seletor de arquivos, por exemplo, só existe na principal; mandar para lá
 * deixaria a promise sem resposta e a trava de diálogos presa para sempre).
 */
export function registrarJanelaPrincipal(janela: BrowserWindow): void {
  janelaPrincipal = janela
  janela.once('closed', () => {
    if (janelaPrincipal === janela) janelaPrincipal = null
  })
}

const pendentes = new Map<string, (indice: number) => void>()
let registrado = false
let contador = 0

function garantirManipulador(): void {
  if (registrado) return
  registrado = true
  ipcMain.handle('mensagem:responder', (_evento, id: string, indice: number) => {
    const resolver = pendentes.get(id)
    if (!resolver) return
    pendentes.delete(id)
    resolver(indice)
  })
}

/**
 * Pede um diálogo temático ao renderer da janela (o `showMessageBox` nativo
 * não segue o tema do app) e devolve o índice do botão escolhido. Sem janela
 * utilizável (splash, renderer morto), cai para o diálogo nativo — melhor
 * perguntar fora do tema do que não perguntar.
 */
export function perguntarMensagem(
  janela: BrowserWindow | null,
  pedido: Omit<PedidoMensagemApp, 'id'>
): Promise<number> {
  garantirManipulador()
  const cancelar = pedido.cancelar ?? 0
  const alvo =
    janela && !janela.isDestroyed() && !janela.webContents.isDestroyed()
      ? janela
      : null

  if (!alvo) {
    return dialog
      .showMessageBox({
        type: pedido.tipo === 'info' ? 'info' : (pedido.tipo ?? 'question'),
        title: pedido.titulo,
        message: pedido.mensagem,
        detail: pedido.detalhe,
        buttons: pedido.botoes.map((botao) => botao.rotulo),
        defaultId: pedido.padrao ?? cancelar,
        cancelId: cancelar,
        noLink: true
      })
      .then((resposta) => resposta.response)
      .catch(() => cancelar)
  }

  contador += 1
  const id = `mensagem-${Date.now()}-${contador}`
  return new Promise<number>((resolver) => {
    const concluir = (indice: number): void => {
      pendentes.delete(id)
      alvo.removeListener('closed', aoFechar)
      resolver(indice)
    }
    const aoFechar = (): void => concluir(cancelar)
    pendentes.set(id, concluir)
    alvo.once('closed', aoFechar)
    try {
      alvo.webContents.send('mensagem:pedir', { ...pedido, id })
    } catch {
      concluir(cancelar)
    }
  })
}

/** Janela preferida para um diálogo: a focada, senão a primeira visível. */
export function janelaDoDialogo(): BrowserWindow | null {
  if (janelaPrincipal && !janelaPrincipal.isDestroyed()) {
    return janelaPrincipal
  }
  const foco = BrowserWindow.getFocusedWindow()
  if (foco && !foco.isDestroyed()) return foco
  return (
    BrowserWindow.getAllWindows().find(
      (janela) => !janela.isDestroyed() && janela.isVisible()
    ) ?? null
  )
}

