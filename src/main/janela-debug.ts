import { app, BrowserWindow, ipcMain, screen, shell } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type {
  PedidoJanelaDebug,
  Resposta,
  StatusJanelaDebug
} from '../shared/tipos'
import { encerrarTrace } from './db/debug'
import { idiomaAtual } from './config'
import { traduzir } from '../shared/i18n'
import { perguntarMensagem } from './mensagem-app'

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
let timerBounds: NodeJS.Timeout | null = null

interface EstadoJanelaDebug {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

function arquivoJanela(): string {
  return join(app.getPath('userData'), 'debug-janela.json')
}

function lerJanelaSalva(): EstadoJanelaDebug | null {
  try {
    if (!existsSync(arquivoJanela())) return null
    const bruto = JSON.parse(readFileSync(arquivoJanela(), 'utf8')) as Partial<EstadoJanelaDebug>
    const width = Number(bruto.width)
    const height = Number(bruto.height)
    if (
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width < 600 ||
      height < 400
    ) {
      return null
    }

    return {
      x:
        bruto.x !== undefined && Number.isFinite(Number(bruto.x))
          ? Math.round(Number(bruto.x))
          : undefined,
      y:
        bruto.y !== undefined && Number.isFinite(Number(bruto.y))
          ? Math.round(Number(bruto.y))
          : undefined,
      width: Math.round(width),
      height: Math.round(height),
      maximized: bruto.maximized === true
    }
  } catch {
    return null
  }
}

/** Mantém a janela dentro de um monitor visível após mudanças de tela. */
function ajustarBounds(estado: EstadoJanelaDebug): EstadoJanelaDebug {
  const temPosicao = estado.x !== undefined && estado.y !== undefined
  const bounds = {
    x: estado.x ?? 0,
    y: estado.y ?? 0,
    width: estado.width,
    height: estado.height
  }
  const display = temPosicao
    ? screen.getDisplayMatching(bounds)
    : screen.getPrimaryDisplay()
  const area = display.workArea
  const largura = Math.min(Math.max(estado.width, 900), area.width)
  const altura = Math.min(Math.max(estado.height, 600), area.height)

  if (!temPosicao) {
    return {
      ...estado,
      x: area.x + Math.round((area.width - largura) / 2),
      y: area.y + Math.round((area.height - altura) / 2),
      width: largura,
      height: altura
    }
  }

  return {
    ...estado,
    x: Math.min(Math.max(estado.x as number, area.x), area.x + area.width - largura),
    y: Math.min(Math.max(estado.y as number, area.y), area.y + area.height - altura),
    width: largura,
    height: altura
  }
}

function salvarBounds(): void {
  if (!janela || janela.isDestroyed()) return

  try {
    const normal = janela.getNormalBounds()
    const estado: EstadoJanelaDebug = {
      x: normal.x,
      y: normal.y,
      width: normal.width,
      height: normal.height,
      maximized: janela.isMaximized()
    }
    writeFileSync(arquivoJanela(), JSON.stringify(estado, null, 2), 'utf8')
  } catch {
    // Se não der para gravar, a janela ainda abre com os padrões.
  }
}

function agendarSalvarBounds(): void {
  if (timerBounds) clearTimeout(timerBounds)
  timerBounds = setTimeout(() => {
    timerBounds = null
    salvarBounds()
  }, 400)
}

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
  const salva = lerJanelaSalva()
  const estado = salva ? ajustarBounds(salva) : null
  const largura = estado?.width ?? 1500
  const altura = estado?.height ?? (alturaPrincipal > 0 ? alturaPrincipal : 950)
  const maximizar = estado?.maximized ?? true
  const posicao =
    estado?.x !== undefined && estado?.y !== undefined
      ? { x: estado.x, y: estado.y }
      : {}

  janela = new BrowserWindow({
    width: largura,
    height: altura,
    ...posicao,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'oh-my-SQL — Debug',
    icon: join(app.getAppPath(), 'build', 'icon.png'),
    backgroundColor: dados.tema.paleta.fundo,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  const mostrar = (): void => {
    if (!janela || janela.isDestroyed()) return
    if (maximizar) janela.maximize()
    janela.show()
    opcoesAtuais?.aoMostrada?.()
  }

  const prazoExibir = setTimeout(() => {
    if (!janela || janela.isDestroyed() || janela.isVisible()) return
    mostrar()
  }, 2500)

  janela.once('ready-to-show', () => {
    clearTimeout(prazoExibir)
    mostrar()
  })

  janela.on('move', agendarSalvarBounds)
  janela.on('resize', agendarSalvarBounds)

  janela.on('closed', () => {
    clearTimeout(prazoExibir)
    if (timerBounds) {
      clearTimeout(timerBounds)
      timerBounds = null
    }
    janela = null
    pedido = null
    sessao = null
    status = null
    fechando = false
    opcoesAtuais?.aoStatus?.(null)
  })

  let confirmandoFechamento = false
  janela.on('close', (evento) => {
    if (janela && !janela.isDestroyed()) salvarBounds()

    if (fechando || !sessao || !janela) return
    evento.preventDefault()
    if (confirmandoFechamento) return

    confirmandoFechamento = true
    const idioma = idiomaAtual()
    const alvoJanela = janela
    void perguntarMensagem(alvoJanela, {
      tipo: 'warning',
      titulo: traduzir(idioma, 'debug.closeTitle'),
      mensagem: traduzir(idioma, 'debug.confirmClose'),
      detalhe: traduzir(idioma, 'debug.closeDetail'),
      botoes: [
        { rotulo: traduzir(idioma, 'form.cancel') },
        { rotulo: traduzir(idioma, 'debug.closeConfirm'), perigo: true }
      ],
      padrao: 0,
      cancelar: 0
    })
      .then((escolha) => {
        if (escolha !== 1 || !sessao) return
        const alvo = sessao
        sessao = null
        fechando = true
        void encerrarTrace(alvo).finally(() => {
          fechando = false
          janela?.destroy()
        })
      })
      .finally(() => {
        confirmandoFechamento = false
      })
  })

  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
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
  salvarBounds()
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
