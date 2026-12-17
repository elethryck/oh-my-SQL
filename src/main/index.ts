import { app, BrowserWindow, ipcMain, screen, shell, type Display } from 'electron'
import { join } from 'node:path'
import { registrarIpc } from './ipc'
import { migrarSegredosLegados } from './perfis'
import { encerrarSessao, gravarAgora, iniciarSessao } from './workspace'
import {
  definirUltimoMonitor,
  gravarConfigAgora,
  idiomaAtual,
  invalidarCacheConfig,
  lerConfig,
  ultimoMonitor
} from './config'
import { invalidarCacheTemas } from './temas/repositorio'
import {
  marcarSupressaoSaveWorkspace,
  registrarReinicioJanela
} from './reinicio'
import { escolherMonitor, monitorSalvoDe } from '../shared/monitor'
import { montarMenu } from './menu'
import { aoPerderConexao, fecharTodas } from './db/sessoes'
import {
  encerrarTodasSessoesDebug,
  temSessoesDebugAtivas
} from './db/debug'
import { iniciarAtualizacoes } from './atualizacoes'
import { destruirJanelaDebug, registrarJanelaDebug } from './janela-debug'
import { ehErroZlibSsh2 } from '../shared/erros-ssh'
import { traduzir } from '../shared/i18n'
import { perguntarMensagem, registrarJanelaPrincipal } from './mensagem-app'
import {
  backupAutomaticoAtivo,
  executarBackupAoFechar
} from './backup-automatico'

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
/** Quit iniciado pelo app (menu, updater): dispensa a confirmação do X. */
let encerrandoPeloApp = false
/** Monitor escolhido para a janela (último usado ou principal). */
let monitorAlvo: Display | null = null
let timerLembreteMonitor: ReturnType<typeof setTimeout> | null = null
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

function lembrarMonitorDaJanela(): void {
  if (!janela || janela.isDestroyed() || janela.isMinimized()) return
  const monitor = screen.getDisplayMatching(janela.getBounds())
  definirUltimoMonitor(monitorSalvoDe(monitor))
}

function agendarLembreteMonitor(): void {
  if (timerLembreteMonitor) clearTimeout(timerLembreteMonitor)
  timerLembreteMonitor = setTimeout(() => {
    timerLembreteMonitor = null
    lembrarMonitorDaJanela()
  }, 350)
}

function criarSplash(): void {
  const area = (monitorAlvo ?? screen.getPrimaryDisplay()).workArea
  const largura = 720
  const altura = 480
  splash = new BrowserWindow({
    width: largura,
    height: altura,
    x: Math.round(area.x + (area.width - largura) / 2),
    y: Math.round(area.y + (area.height - altura) / 2),
    frame: false,
    resizable: false,
    movable: false,
    show: true,
    center: false,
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
  agendarLembreteMonitor()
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

/**
 * Restart soft (dev): recria splash+janela no mesmo processo, sem sair —
 * com o `electron-vite` vivo, o renderer novo monta normalmente. Os caches
 * de config/temas são invalidados porque a restauração grava os arquivos
 * direto, fora deles; os saves do renderer antigo são suprimidos até o
 * `app:pronto` para não sobrescrever o workspace restaurado.
 */
function reiniciarJanela(): void {
  invalidarCacheConfig()
  invalidarCacheTemas()
  const antiga = janela
  janelaExibida = false
  janelaPronta = false
  splashFechado = false
  inicioAbertura = Date.now()
  criarSplash()
  criarJanela()
  antiga?.destroy()
}

registrarReinicioJanela(reiniciarJanela)

/*
 * Ambientes sem aceleração 3D (máquinas virtuais, Wayland sem DMA-BUF) podem
 * não compor a primeira pintura, e aí `ready-to-show` nunca dispara. A flag
 * `--sem-gpu` força renderização por software, suficiente para esta interface.
 */
if (process.argv.includes('--sem-gpu') || process.env.OH_MY_SQL_SEM_GPU === '1') {
  app.disableHardwareAcceleration()
}

function criarJanela(): void {
  // Reabre no monitor em que a janela esteve por último; se ele sumiu
  // (desconectado, geometria mudou), cai na tela principal.
  const alvo = monitorAlvo ?? screen.getPrimaryDisplay()
  const area = alvo.workArea
  const largura = Math.min(1400, area.width)
  const altura = Math.min(900, area.height)
  janela = new BrowserWindow({
    width: largura,
    height: altura,
    x: Math.round(area.x + (area.width - largura) / 2),
    y: Math.round(area.y + (area.height - altura) / 2),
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

  registrarJanelaPrincipal(janela)
  const estaJanela = janela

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

  janela.on('move', agendarLembreteMonitor)
  janela.on('resize', agendarLembreteMonitor)
  janela.on('maximize', agendarLembreteMonitor)
  janela.on('unmaximize', agendarLembreteMonitor)
  janela.on('enter-full-screen', agendarLembreteMonitor)
  janela.on('leave-full-screen', agendarLembreteMonitor)
  let confirmandoSaida = false
  janela.on('close', (evento) => {
    lembrarMonitorDaJanela()
    const atual = janela
    if (!atual || encerrandoPeloApp || !lerConfig().confirmarSaida) return
    evento.preventDefault()
    if (confirmandoSaida) return

    confirmandoSaida = true
    const idioma = lerConfig().idioma
    void perguntarMensagem(atual, {
      tipo: 'question',
      titulo: 'oh-my-SQL',
      mensagem: traduzir(idioma, 'exit.message'),
      botoes: [
        { rotulo: traduzir(idioma, 'form.cancel') },
        { rotulo: traduzir(idioma, 'exit.confirm') }
      ],
      padrao: 0,
      cancelar: 0
    })
      .then((response) => {
        if (response !== 1) return
        encerrandoPeloApp = true
        janela?.close()
      })
      .finally(() => {
        confirmandoSaida = false
      })
  })

  janela.on('closed', () => {
    clearTimeout(prazo)
    if (timerLembreteMonitor) {
      clearTimeout(timerLembreteMonitor)
      timerLembreteMonitor = null
    }
    // No restart soft a janela nova já é a global quando a antiga fecha.
    if (janela === estaJanela) janela = null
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
  monitorAlvo = escolherMonitor(
    ultimoMonitor(),
    screen.getAllDisplays(),
    screen.getPrimaryDisplay()
  )
  criarSplash()
  criarJanela()
  iniciarAtualizacoes()

  // A splash fica até o renderer terminar de restaurar o workspace.
  ipcMain.on('app:pronto', () => {
    marcarSupressaoSaveWorkspace(false)
    fecharSplash()
  })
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

let backupAoFecharFeito = false

app.on('before-quit', (evento) => {
  encerrandoPeloApp = true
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

  // Backup automático ao fechar: segura o quit só para a escrita terminar.
  if (!backupAoFecharFeito && backupAutomaticoAtivo()) {
    evento.preventDefault()
    backupAoFecharFeito = true
    void executarBackupAoFechar().finally(() => {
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
