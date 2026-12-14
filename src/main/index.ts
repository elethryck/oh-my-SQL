import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { registrarIpc } from './ipc'
import { migrarSegredosLegados } from './perfis'
import { encerrarSessao, gravarAgora, iniciarSessao } from './workspace'
import { gravarConfigAgora, idiomaAtual, lerConfig } from './config'
import { montarMenu } from './menu'
import { aoPerderConexao, fecharTodas } from './db/sessoes'
import {
  encerrarTodasSessoesDebug,
  temSessoesDebugAtivas
} from './db/debug'
import { iniciarAtualizacoes } from './atualizacoes'
import { destruirJanelaDebug, registrarJanelaDebug } from './janela-debug'
import { ehErroZlibSsh2 } from '../shared/erros-ssh'

/**
 * O ssh2 lança `Invalid Zlib instance` sem captura ao fechar canais depois
 * do disconnect quando a compressão zlib está ativa (erro conhecido do
 * pacote). Filtramos só esse erro; qualquer outro segue o comportamento
 * padrão (log + encerramento).
 */
process.on('uncaughtException', (erro) => {
  if (ehErroZlibSsh2(erro)) {
    console.error('[ssh] fechamento de canal após disconnect ignorado:', erro.message)
    return
  }
  console.error(erro)
  app.exit(1)
})

let janela: BrowserWindow | null = null
let splash: BrowserWindow | null = null
let inicioAbertura = Date.now()
let janelaExibida = false
let janelaPronta = false
let encerrandoDebug = false

// Quando a rede/túnel cai, o renderer marca a aba como fechada e limpa a
// árvore; o evento é registrado uma vez e reutiliza a janela atual.
aoPerderConexao((conexaoId, erro) => {
  if (janela && !janela.isDestroyed()) {
    janela.webContents.send('conexao:perdida', { conexaoId, erro })
  }
})

const SPLASH_MINIMO = 300

function criarSplash(): void {
  splash = new BrowserWindow({
    width: 720,
    height: 480,
    frame: false,
    resizable: false,
    movable: false,
    show: true,
    center: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    transparent: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })

  splash.on('closed', () => {
    splash = null
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void splash.loadURL(`${process.env.ELECTRON_RENDERER_URL}/splash.html`)
  } else {
    void splash.loadFile(join(__dirname, '../renderer/splash.html'))
  }
}

let splashFechado = false

function aplicarZoomInterface(tamanho: number): void {
  if (!janela) return

  // 13 px é a base de desenho; o restante vira escala da interface.
  const fator = Math.min(1.8, Math.max(0.7, tamanho / 13))
  janela.webContents.setZoomFactor(fator)
}

function exibirJanela(): void {
  if (janelaExibida || !janela) return
  janelaExibida = true

  // Sempre abre maximizada; o maximize antes do show evita piscar no tamanho
  // padrão em gerenciadores de janela que só aplicam depois de visível.
  janela.maximize()
  janela.show()
  janela.maximize()
}

/**
 * Fecha a splash e só então mostra a janela. O renderer avisa quando terminou
 * de restaurar o workspace; há um limite de segurança em main.
 */
function fecharSplash(): void {
  if (splashFechado) return
  splashFechado = true

  const restante = Math.max(0, SPLASH_MINIMO - (Date.now() - inicioAbertura))

  setTimeout(() => {
    splash?.destroy()
    if (janelaPronta) exibirJanela()
    else setTimeout(exibirJanela, 500)
  }, restante)
}

/*
 * Ambientes sem aceleração 3D (máquinas virtuais, Wayland sem DMA-BUF) podem
 * não compor a primeira pintura, e aí `ready-to-show` nunca dispara. A flag
 * `--sem-gpu` força renderização por software, suficiente para esta interface.
 */
if (process.argv.includes('--sem-gpu') || process.env.OH_MY_SQL_SEM_GPU === '1') {
  app.disableHardwareAcceleration()
}

function criarJanela(): void {
  janela = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 620,
    show: false,
    title: `oh-my-SQL v${app.getVersion()}`,
    icon: join(app.getAppPath(), 'build', 'icon.png'),
    backgroundColor: '#0b0e14',
    autoHideMenuBar: process.platform !== 'darwin',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // O preload só usa `electron` (contextBridge/ipcRenderer), então o
      // sandbox do Chromium pode ficar ligado como na splash.
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  // A janela fica oculta até a splash fechar, para o app não aparecer atrás.
  const marcarPronta = (): void => {
    janelaPronta = true
  }

  aplicarZoomInterface(lerConfig().tamanhoInterface)

  // A página tem seu próprio <title>; aqui o caption é fixo com a versão.
  janela.on('page-title-updated', (evento) => evento.preventDefault())

  janela.once('ready-to-show', marcarPronta)

  // Rede de segurança: o renderer pode falhar em emitir `ready-to-show`.
  const prazo = setTimeout(marcarPronta, 2500)

  janela.webContents.on('did-fail-load', (_evento, codigo, descricao) => {
    console.error(`Falha ao carregar a interface (${codigo}): ${descricao}`)
    marcarPronta()
  })

  janela.on('closed', () => {
    clearTimeout(prazo)
    janela = null
  })

  janela.webContents.setWindowOpenHandler(({ url }) => {
    // Só http(s): um link no renderer (páginas da release/guia) nunca deve
    // virar abertura de arquivo local ou handler de protocolo do SO.
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void janela.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void janela.loadFile(join(__dirname, '../renderer/index.html'))
  }
}


app.whenReady().then(() => {
  inicioAbertura = Date.now()
  iniciarSessao()
  // Uma vez só: regrava segredos da API síncrona do safeStorage com a
  // assíncrona (em fundo; leituras simultâneas usam o fallback legado).
  void migrarSegredosLegados().catch((erro) => {
    console.error('Falha na migração de segredos legados:', erro)
  })
  registrarIpc()
  registrarJanelaDebug({
    aoMudarBreakpoints: (chave, breakpoints) => {
      if (janela && !janela.isDestroyed()) {
        janela.webContents.send('debug:breakpoints-atualizados', {
          chave,
          breakpoints
        })
      }
    },
    aoStatus: (status) => {
      if (janela && !janela.isDestroyed()) {
        janela.webContents.send('debug:janela-status', status)
      }
    },
    obterJanelaPrincipal: () => janela,
    aoMostrada: () => {
      if (janela && !janela.isDestroyed()) {
        janela.webContents.send('debug:janela-mostrada')
      }
    }
  })
  montarMenu(idiomaAtual())
  criarSplash()
  criarJanela()
  iniciarAtualizacoes()

  // A splash fica até o renderer terminar de restaurar o workspace.
  ipcMain.on('app:pronto', () => fecharSplash())
  ipcMain.on('ui:zoom', (_evento, tamanho: number) => aplicarZoomInterface(tamanho))
  ipcMain.on('debug:focarPrincipal', () => {
    if (!janela || janela.isDestroyed()) return
    if (janela.isMinimized()) janela.restore()
    janela.show()
    janela.focus()
  })
  setTimeout(fecharSplash, 25_000)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', (evento) => {
  gravarConfigAgora()
  gravarAgora()
  destruirJanelaDebug()

  if (!encerrandoDebug && temSessoesDebugAtivas()) {
    evento.preventDefault()
    encerrandoDebug = true
    void encerrarTodasSessoesDebug().finally(() => {
      void fecharTodas()
      app.quit()
    })
    return
  }

  void fecharTodas()
})

app.on('will-quit', () => {
  gravarConfigAgora()
  gravarAgora()
  destruirJanelaDebug()
  encerrarSessao()
})

// Driver externo de E2E (tests/e2e/debug-ui.mjs). Fora do bundle de produção.
if (process.env.OH_MY_SQL_E2E_DRIVER) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require(process.env.OH_MY_SQL_E2E_DRIVER)
}
