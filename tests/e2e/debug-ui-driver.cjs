// Driver de E2E carregado pelo main somente quando OH_MY_SQL_E2E_DRIVER aponta
// para este arquivo. Ele não entra no bundle de produção.
const { app, BrowserWindow } = require('electron')

const userData = process.env.OH_MY_SQL_E2E_USERDATA
if (userData) app.setPath('userData', userData)

const ESPERA = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const LIMITE = 90_000

function mainWindow() {
  return BrowserWindow.getAllWindows().find((w) => {
    const url = w.webContents.getURL()
    return !url.includes('/debug.html') && !url.includes('splash.html')
  })
}

function debugWindow() {
  return BrowserWindow.getAllWindows().find((w) =>
    w.webContents.getURL().includes('/debug.html')
  )
}

async function executar() {
  const inicio = Date.now()
  const principal = await esperarJanela(mainWindow, 'principal')
  if (principal.webContents.isLoading()) {
    await new Promise((resolve) =>
      principal.webContents.once('did-finish-load', resolve)
    )
  }

  const js = (codigo) => principal.webContents.executeJavaScript(codigo)
  const esperarPor = async (expr, limite = 30_000) => {
    const fim = Date.now() + limite
    while (Date.now() < fim) {
      if (await js(`Boolean(${expr})`)) return true
      await ESPERA(250)
    }
    return false
  }

  const falhar = (mensagem) => {
    throw new Error(mensagem)
  }

  if (!(await esperarPor(`document.querySelector('[data-arvore="banco:e2e_debug"]')`))) {
    falhar('banco e2e_debug não apareceu na árvore')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="banco:e2e_debug"]'); n?.click(); return true })()`
  )
  await ESPERA(1000)
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="grupo:e2e_debug:procedimento"]')`
    ))
  ) {
    falhar('grupo Procedures não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="grupo:e2e_debug:procedimento"]'); if (n && n.getAttribute('data-arvore-aberto') !== 'true') n.click(); return true })()`
  )
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_e2e"]')`
    ))
  ) {
    falhar('procedure proc_e2e não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_e2e"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)

  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug procedure/.test(x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )

  const debug = await esperarJanela(debugWindow, 'debug')
  if (debug.webContents.isLoading()) {
    await new Promise((resolve) =>
      debug.webContents.once('did-finish-load', resolve)
    )
  }
  const jsDebug = (codigo) => debug.webContents.executeJavaScript(codigo)
  const esperarDebug = async (expr, limite = 30_000) => {
    const fim = Date.now() + limite
    while (Date.now() < fim) {
      if (await jsDebug(`Boolean(${expr})`)) return true
      await ESPERA(250)
    }
    return false
  }

  if (!(await esperarDebug(`[...document.querySelectorAll('button')].some((x) => (x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`))) {
    falhar('botão Start não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (!(await esperarDebug(`[...document.querySelectorAll('button')].some((x) => (x.getAttribute('title') || '').startsWith('Continue'))`))) {
    falhar('sessão não pausou no primeiro checkpoint')
  }

  if (
    !(await esperarPor(
      `document.body.innerText.includes('Database locked while debugging')`
    ))
  ) {
    falhar('banner de banco travado não apareceu')
  }
  if (
    !(await js(
      `Boolean(document.querySelector('[data-arvore="banco:e2e_outro"]')?.disabled)`
    ))
  ) {
    falhar('banco e2e_outro não foi desabilitado')
  }

  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '') === 'Close connection'); b?.click(); return true })()`
  )
  await ESPERA(500)
  if (
    !(await js(
      `document.body.innerText.includes('Finish the debug session to close or reconnect this connection.')`
    ))
  ) {
    falhar('aviso ao fechar a conexão travada não apareceu')
  }
  if (
    !(await js(
      `Boolean([...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '') === 'Close connection'))`
    ))
  ) {
    falhar('conexão foi fechada apesar do debug ativo')
  }

  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('Query 1')); b?.click(); return true })()`
  )
  await ESPERA(300)
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '') === 'Switch to editor'); b?.click(); return true })()`
  )
  if (
    !(await esperarPor(
      `document.querySelector('.cm-content')?.innerText.includes('DROP PROCEDURE')`
    ))
  ) {
    falhar('Monitor não voltou para a aba da rotina')
  }

  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '') === 'Stop'); b?.click(); return true })()`
  )
  if (
    !(await esperarPor(
      `!document.body.innerText.includes('Database locked while debugging') && !document.querySelector('[data-arvore="banco:e2e_outro"]')?.disabled`,
      20_000
    ))
  ) {
    falhar('lock não foi liberado depois do Stop')
  }

  const decorrido = Date.now() - inicio
  console.log(`E2E_DEBUG_OK ${decorrido}ms`)
  app.exit(0)
}

async function esperarJanela(obter, rotulo) {
  const fim = Date.now() + LIMITE
  while (Date.now() < fim) {
    const janela = obter()
    if (janela) return janela
    await ESPERA(200)
  }
  throw new Error(`janela ${rotulo} não abriu`)
}

const prazo = setTimeout(() => {
  console.error('E2E_DEBUG_FAIL timeout global')
  app.exit(1)
}, LIMITE + 10_000)

app.whenReady().then(async () => {
  try {
    await executar()
  } catch (erro) {
    console.error(
      'E2E_DEBUG_FAIL',
      erro instanceof Error ? erro.stack : String(erro)
    )
    app.exit(1)
  } finally {
    clearTimeout(prazo)
  }
})
