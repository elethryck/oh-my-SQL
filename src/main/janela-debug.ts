import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import type {
  PedidoJanelaDebug,
  Resposta,
  StatusJanelaDebug
} from '../shared/tipos'
import { encerrarTrace } from './db/debug'

interface OpcoesJanelaDebug {
  aoMudarBreakpoints?: (chave: string, breakpoints: unknown[]) => void
  aoStatus?: (status: StatusJanelaDebug | null) => void
  obterJanelaPrincipal?: () => BrowserWindow | null
  aoMostrada?: () => void
}

let janela: BrowserWindow | null = null
let opcoesAtuais: OpcoesJanelaDebug | null = null
let pedido: PedidoJanelaDebug | null = null
let sessao: string | null = null
let status: StatusJanelaDebug | null = null
let fechando = false

function responder<T>(dados: T): Resposta<T> {
  return { ok: true, dados }
}

function falha(erro: unknown): Resposta<null> {
  return {
    ok: false,
    erro: erro instanceof Error ? erro.message : String(erro)
  }
}

function abrirJanelaDebug(dados: PedidoJanelaDebug): void {
  if (janela && !janela.isDestroyed() && sessao) {
    throw new Error(
      'Já existe um debug ativo na janela de debug. Encerre-o antes de iniciar outro.'
    )
  }

  pedido = dados
  status = null
  opcoesAtuais?.aoStatus?.(null)

  if (janela && !janela.isDestroyed()) {
    janela.webContents.send('debug:janela-pedido', dados)
    if (janela.isMinimized()) janela.restore()
    janela.show()
    janela.focus()
    opcoesAtuais?.aoMostrada?.()
    return
  }

  const principal = opcoesAtuais?.obterJanelaPrincipal?.()
  const alturaPrincipal =
    principal && !principal.isDestroyed()
      ? principal.getContentBounds().height
      : 0
  const altura = alturaPrincipal > 0 ? alturaPrincipal : 950

  janela = new BrowserWindow({
    width: 1500,
    height: altura,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'oh-my-SQL — Debug',
    icon: join(app.getAppPath(), 'build', 'icon.png'),
    backgroundColor: dados.tema.paleta.fundo,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  const prazoExibir = setTimeout(() => {
    if (!janela || janela.isDestroyed() || janela.isVisible()) return
    janela.maximize()
    janela.show()
    opcoesAtuais?.aoMostrada?.()
  }, 2500)

  janela.once('ready-to-show', () => {
    clearTimeout(prazoExibir)
    if (!janela) return
    janela.maximize()
    janela.show()
    opcoesAtuais?.aoMostrada?.()
  })

  janela.on('closed', () => {
    clearTimeout(prazoExibir)
    janela = null
    pedido = null
    sessao = null
    status = null
    fechando = false
    opcoesAtuais?.aoStatus?.(null)
  })

  janela.on('close', (evento) => {
    if (fechando || !sessao || !janela) return
    evento.preventDefault()

    const escolha = dialog.showMessageBoxSync(janela, {
      type: 'warning',
      buttons: ['Cancelar', 'Encerrar e fechar'],
      defaultId: 0,
      cancelId: 0,
      title: 'Encerrar debug',
      message: 'Encerrar a sessão de debug?',
      detail:
        'A rotina original será restaurada antes de fechar a janela. ' +
        'A janela principal do oh-my-SQL continua aberta.'
    })
    if (escolha !== 1) return

    const alvo = sessao
    sessao = null
    fechando = true
    void encerrarTrace(alvo).finally(() => {
      fechando = false
      janela?.destroy()
    })
  })

  janela.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void janela.loadURL(`${process.env.ELECTRON_RENDERER_URL}/debug.html`)
  } else {
    void janela.loadFile(join(__dirname, '../renderer/debug.html'))
  }
}

/** Fecha/destrói a janela sem pedir confirmação (usado no quit). */
export function destruirJanelaDebug(): void {
  fechando = true
  janela?.destroy()
  janela = null
  pedido = null
  sessao = null
}

export function registrarJanelaDebug(opcoes: OpcoesJanelaDebug = {}): void {
  opcoesAtuais = opcoes
  ipcMain.handle('debug:abrirJanela', (_evento, dados: PedidoJanelaDebug) => {
    try {
      abrirJanelaDebug(dados)
      return responder(null)
    } catch (erro) {
      return falha(erro)
    }
  })

  ipcMain.handle('debug:pedidoJanela', (evento) => {
    if (!janela || evento.sender.id !== janela.webContents.id) {
      return responder(null)
    }
    return responder(pedido)
  })

  ipcMain.on('debug:janelaSessao', (evento, sessaoId: string | null) => {
    if (!janela || evento.sender.id !== janela.webContents.id) return
    sessao = sessaoId && sessaoId.trim() ? sessaoId : null
  })

  ipcMain.on('debug:focarJanela', () => {
    if (!janela || janela.isDestroyed()) return
    if (janela.isMinimized()) janela.restore()
    janela.show()
    janela.focus()
  })

  // O botão Monitor foca a principal; avisa o renderer qual conexão/rotina
  // reativar para o usuário não voltar em outra aba.
  ipcMain.on('debug:focarPrincipal', () => {
    const principal = opcoesAtuais?.obterJanelaPrincipal?.()
    if (!principal || principal.isDestroyed() || !status) return
    principal.webContents.send('debug:voltar-principal', status)
  })

  ipcMain.on(
    'debug:janelaStatus',
    (evento, novo: StatusJanelaDebug | null) => {
      if (!janela || evento.sender.id !== janela.webContents.id) return
      status = novo
      opcoesAtuais?.aoStatus?.(novo)
    }
  )

  ipcMain.handle('debug:statusJanela', () => responder(status))

  ipcMain.on('debug:fecharJanela', (evento) => {
    if (!janela || evento.sender.id !== janela.webContents.id) return
    fechando = true
    janela.destroy()
  })

  ipcMain.on(
    'debug:breakpointsJanela',
    (evento, chave: string, breakpoints: unknown[]) => {
      if (!janela || evento.sender.id !== janela.webContents.id) return
      if (typeof chave !== 'string' || !chave || !Array.isArray(breakpoints)) {
        return
      }
      opcoes.aoMudarBreakpoints?.(chave, breakpoints)
    }
  )
}
