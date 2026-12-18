// Driver de E2E carregado pelo main somente quando OH_MY_SQL_E2E_DRIVER aponta
// para este arquivo. Ele não entra no bundle de produção.
const { app, BrowserWindow, clipboard } = require('electron')
const mysql = require('mysql2/promise')

const userData = process.env.OH_MY_SQL_E2E_USERDATA
if (userData) app.setPath('userData', userData)

const ESPERA = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Folga para máquina carregada/CI lento: o teto global é LIMITE+10s e
// cada esperarJanela pode consumir LIMITE inteiro em cenário degradado.
const LIMITE = 300_000

function mainWindow() {
  return BrowserWindow.getAllWindows().find((w) => {
    const url = w.webContents.getURL()
    return !url.includes('/debug.html') && !url.includes('splash.html')
  })
}

async function binlogLigado() {
  const porta = Number(process.env.OHMY_DEBUG_TEST_PORT ?? '')
  if (!Number.isFinite(porta) || porta <= 0) return false
  const conexao = await mysql.createConnection({
    host: process.env.OHMY_DEBUG_TEST_HOST ?? '127.0.0.1',
    port: porta,
    user: process.env.OHMY_DEBUG_TEST_USER ?? 'root',
    password: process.env.OHMY_DEBUG_TEST_PASSWORD ?? ''
  })
  try {
    const [linhas] = await conexao.query(
      'SELECT @@global.log_bin AS ligado'
    )
    const valor = linhas?.[0]?.ligado
    return (
      valor === 1 ||
      valor === '1' ||
      String(valor ?? '').toUpperCase() === 'ON'
    )
  } finally {
    await conexao.end().catch(() => undefined)
  }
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
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )

  const debug = await esperarJanela(debugWindow, 'debug')
  if (debug.webContents.isLoading()) {
    await new Promise((resolve) =>
      debug.webContents.once('did-finish-load', resolve)
    )
  }
  const jsDebug = async (codigo) => {
    try {
      return await debug.webContents.executeJavaScript(codigo)
    } catch (erro) {
      console.error('JS_DEBUG_FAIL', String(codigo).slice(0, 240), erro)
      throw erro
    }
  }
  const esperarDebug = async (expr, limite = 30_000) => {
    const fim = Date.now() + limite
    while (Date.now() < fim) {
      if (await jsDebug(`Boolean(${expr})`)) return true
      await ESPERA(250)
    }
    return false
  }

  if (!(await esperarDebug(`[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`))) {
    falhar('botão Start não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (!(await esperarDebug(`document.body.innerText.toLowerCase().includes('paused')`))) {
    falhar('sessão não pausou no primeiro checkpoint')
  }

  // Faixa de debug no topo da janela principal: alvo óbvio para voltar ao
  // depurador (o chip da StatusBar era fácil de não notar).
  if (!(await esperarPor(`Boolean(document.querySelector('[data-barra-debug]'))`))) {
    falhar('faixa de debug não apareceu na janela principal')
  }
  const faixa = String(
    await js(`document.querySelector('[data-barra-debug]')?.innerText ?? ''`)
  )
  if (!/proc_e2e/.test(faixa) || !/paused/i.test(faixa)) {
    falhar(`faixa de debug sem rotina/estado: ${faixa.replace(/\n/g, ' | ')}`)
  }
  if (
    !(await js(
      `(() => { const b=document.querySelector('[data-barra-debug] button'); b?.click(); return Boolean(b) })()`
    ))
  ) {
    falhar('faixa de debug sem botão de voltar ao depurador')
  }
  const caixa = await js(
    `(() => { const r=document.querySelector('[data-barra-debug]')?.getBoundingClientRect(); return r ? { y: r.y, h: r.height, w: r.width } : null })()`
  )
  if (!caixa || caixa.h < 20 || caixa.y > 120) {
    falhar(`faixa de debug fora do layout esperado: ${JSON.stringify(caixa)}`)
  }
  if (process.env.OHMY_E2E_SHOTS) {
    const { writeFileSync } = require('node:fs')
    const { join } = require('node:path')
    // A janela principal fica atrás da janela de debug maximizada: sem
    // escondê-la o compositor devolve um frame antigo.
    const depurador = debugWindow()
    depurador?.hide()
    await ESPERA(700)
    const imagem = await principal.webContents.capturePage()
    writeFileSync(
      join(process.env.OHMY_E2E_SHOTS, 'barra-debug.png'),
      imagem.toPNG()
    )
    depurador?.show()
  }
  await ESPERA(500)

  // Edição de código no próprio painel (sem a antiga janela/modal extra):
  // Edit code troca o fonte por um editor inline; Cancelar volta ao código.
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /Edit code/i.test(x.textContent || '')); b?.click(); return Boolean(b) })()`
  )
  if (!(await esperarDebug(`Boolean(document.querySelector('[data-edit-inline]'))`))) {
    falhar('editor inline de código não abriu')
  }
  if (!(await jsDebug(`Boolean(document.querySelector('[data-edit-aplicar]'))`))) {
    falhar('botão de reiniciar com edições não apareceu')
  }
  if (await jsDebug(`Boolean(document.querySelector('[data-edit-restart]'))`)) {
    falhar('a janela/modal extra de edição ainda existe')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === 'Cancel'); b?.click(); return Boolean(b) })()`
  )
  if (!(await esperarDebug(`!document.querySelector('[data-edit-inline]')`))) {
    falhar('cancelar não voltou ao código')
  }

  // Monitor: encurta o caminho de volta — ativa a conexão, abre/foca a aba da
  // rotina no editor principal e acompanha a linha pausada.
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '') === 'Switch to editor'); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarPor(
      `[...document.querySelectorAll('[role="tab"], button')].some((x) => (x.textContent || '').includes('Editar · e2e_debug.proc_e2e') || (x.textContent || '').includes('Edit · e2e_debug.proc_e2e'))`,
      20_000
    ))
  ) {
    falhar('Monitor não abriu/ativou a aba da rotina no editor principal')
  }
  if (!(await esperarPor(`Boolean(document.querySelector('.cm-linha-debug'))`, 20_000))) {
    falhar('linha pausada não ficou destacada no editor principal')
  }

  // Continua uma vez: o SELECT 42 executa e a sessão pausa antes do SLEEP.
  // O result set precisa aparecer na aba Saída ainda durante a pausa.
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Continue')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.innerText || '').toLowerCase().includes('output') && /[0-9]/.test(x.innerText))`,
      5000
    ))
  ) {
    falhar('aba Output não apareceu com result set durante a pausa')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('output')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('result 1') && document.body.innerText.includes('42')`
    ))
  ) {
    falhar('result set incremental não apareceu durante a pausa')
  }

  // Cópia/exportação do result set (a cópia vai para o clipboard do sistema).
  if (
    !(await jsDebug(
      `Boolean(document.querySelector('[data-resultado="1"] button[title="Copy result (TSV)"]'))`
    ))
  ) {
    falhar('botão de copiar result set não apareceu')
  }
  await jsDebug(
    `(() => { const b=document.querySelector('[data-resultado="1"] button[title="Copy result (TSV)"]'); b?.click(); return Boolean(b) })()`
  )
  await ESPERA(400)
  const copiado = String(await clipboard.readText())
  if (!copiado.includes('antes') || !copiado.includes('42')) {
    falhar('cópia TSV do result set não chegou ao clipboard')
  }
  if (
    !(await jsDebug(
      `Boolean(document.querySelector('[data-resultado="1"] button[title="Export CSV"]') && document.querySelector('[data-resultado="1"] button[title="Export JSON"]'))`
    ))
  ) {
    falhar('botões de exportar CSV/JSON não apareceram')
  }

  // Coverage: pontos executados e um ponto ainda não executado (SELECT depois).
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('coverage')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-cobertura-ponto]'))`,
      10_000
    ))
  ) {
    falhar('aba Coverage não mostrou pontos instrumentados')
  }
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('not executed')`
    ))
  ) {
    falhar('coverage não mostrou ponto não executado')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('locals')); b?.click(); return Boolean(b) })()`
  )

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
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '') === 'Close connection'); b?.click(); return true })()`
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
      `Boolean([...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '') === 'Close connection'))`
    ))
  ) {
    falhar('conexão foi fechada apesar do debug ativo')
  }

  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Query 1')); b?.click(); return true })()`
  )
  await ESPERA(300)
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '') === 'Switch to editor'); b?.click(); return true })()`
  )
  if (
    !(await esperarPor(
      `document.querySelector('.cm-content')?.innerText.includes('DROP PROCEDURE')`
    ))
  ) {
    falhar('Monitor não voltou para a aba da rotina')
  }

  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Stop')); b?.click(); return true })()`
  )
  if (
    !(await esperarPor(
      `!document.body.innerText.includes('Database locked while debugging') && !document.querySelector('[data-arvore="banco:e2e_outro"]')?.disabled`,
      20_000
    ))
  ) {
    falhar('lock não foi liberado depois do Stop')
  }

  // Evento: o corpo é depurado como procedure temporária (events não podem ser
  // disparados na mesma sessão). Pausa, continua e conclui.
  await js(
    `(() => { const n=document.querySelector('[data-arvore="grupo:e2e_debug:evento"]'); if (n && n.getAttribute('data-arvore-aberto') !== 'true') n.click(); return true })()`
  )
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:evento:ev_e2e"]')`
    ))
  ) {
    falhar('evento ev_e2e não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:evento:ev_e2e"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)
  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )

  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start do evento não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('paused')`
    ))
  ) {
    falhar('evento não pausou no primeiro checkpoint')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Continue')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('done')`,
      60_000
    ))
  ) {
    falhar('evento não concluiu a depuração')
  }

  // Function: modo trace (sem pausa). Registra eventos e conclui sozinha.
  await js(
    `(() => { const n=document.querySelector('[data-arvore="grupo:e2e_debug:funcao"]'); if (n && n.getAttribute('data-arvore-aberto') !== 'true') n.click(); return true })()`
  )
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:funcao:fn_e2e"]')`
    ))
  ) {
    falhar('function fn_e2e não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:funcao:fn_e2e"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)
  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start da function não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('done')`,
      60_000
    ))
  ) {
    falhar('function não concluiu o trace')
  }

  // Trigger: modo trace com o DML de teste preenchido no painel.
  await js(
    `(() => { const n=document.querySelector('[data-arvore="grupo:e2e_debug:trigger"]'); if (n && n.getAttribute('data-arvore-aberto') !== 'true') n.click(); return true })()`
  )
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:trigger:trg_e2e"]')`
    ))
  ) {
    falhar('trigger trg_e2e não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:trigger:trg_e2e"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)
  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('textarea'))`,
      20_000
    ))
  ) {
    falhar('SQL de teste do trigger não apareceu')
  }
  await jsDebug(
    `(() => {
      const ta = document.querySelector('textarea');
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(ta, 'INSERT INTO e2e_debug.trg_t (id, v) VALUES (1, 1)');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start do trigger não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('done')`,
      60_000
    ))
  ) {
    falhar('trigger não concluiu o trace')
  }

  // Trigger convertida em procedure: NEW.v vira parâmetro e a sessão pausa.
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:trigger:trg_e2e_proc"]')`
    ))
  ) {
    falhar('trigger trg_e2e_proc não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:trigger:trg_e2e_proc"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)
  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('locals')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('label')].some((l) => l.innerText.includes('Debug as procedure'))`,
      20_000
    ))
  ) {
    falhar('opção de depurar trigger como procedure não apareceu')
  }
  await jsDebug(
    `(() => {
      const label = [...document.querySelectorAll('label')].find((l) => l.innerText.includes('Debug as procedure'))
      label?.querySelector('input[type="checkbox"]')?.click()
      return true
    })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('[data-parametro]')].some((el) => el.innerText.includes('NEW.v'))`,
      20_000
    ))
  ) {
    falhar('parâmetro NEW.v não apareceu')
  }
  // Preenche os parâmetros a partir de um INSERT; v não foi informado e usa o default 7.
  if (!(await esperarDebug(`document.querySelector('textarea')`, 20_000))) {
    falhar('campo de INSERT do mock não apareceu')
  }
  await jsDebug(
    `(() => {
      const ta = document.querySelector('textarea')
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
      set.call(ta, 'INSERT INTO e2e_debug.trg_proc_t (id) VALUES (1);')
      ta.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`
  )
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Fill'); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.querySelector('[data-parametro="__od_n_1"] input')?.value === '7'`,
      10_000
    ))
  ) {
    falhar('default de NEW.v não foi preenchido pelo INSERT')
  }
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start do trigger como procedure não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('paused')`
    ))
  ) {
    falhar('trigger como procedure não pausou')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Continue')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('done')`,
      60_000
    ))
  ) {
    falhar('trigger como procedure não concluiu')
  }

  // Trigger UPDATE: SET preenche NEW.*; a linha atual preenche OLD.*.
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:trigger:trg_e2e_update"]')`
    ))
  ) {
    falhar('trigger trg_e2e_update não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:trigger:trg_e2e_update"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)
  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('locals')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('label')].some((l) => l.innerText.includes('Debug as procedure'))`,
      20_000
    ))
  ) {
    falhar('opção de depurar UPDATE como procedure não apareceu')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('locals')); b?.click(); return Boolean(b) })()`
  )
  const updateMarcado = await jsDebug(
    `(() => {
      const label = [...document.querySelectorAll('label')].find((l) => l.innerText.includes('Debug as procedure'))
      return label?.querySelector('input[type="checkbox"]')?.checked === true
    })()`
  )
  if (!updateMarcado) {
    await jsDebug(
      `(() => { const label = [...document.querySelectorAll('label')].find((l) => l.innerText.includes('Debug as procedure')); label?.querySelector('input[type="checkbox"]')?.click(); return true })()`
    )
  }
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-parametro="__od_n_1"]'))`,
      20_000
    ))
  ) {
    falhar('parâmetros do UPDATE não apareceram')
  }
  await jsDebug(
    `(() => {
      const ta = document.querySelector('textarea')
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
      set.call(ta, 'UPDATE e2e_debug.e2e_update_t SET v = 10 WHERE id = 1;')
      ta.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`
  )
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Fill'); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.querySelector('[data-parametro="__od_n_1"] input')?.value === '0'`,
      10_000
    ))
  ) {
    falhar('NEW.w não foi preenchido com a linha atual')
  }
  if (
    !(await esperarDebug(
      `document.querySelector('[data-parametro="__od_n_2"] input')?.value === '10'`,
      10_000
    ))
  ) {
    falhar('NEW.v não foi preenchido pelo SET')
  }
  if (
    !(await esperarDebug(
      `document.querySelector('[data-parametro="__od_o_1"] input')?.value === '5'`,
      10_000
    ))
  ) {
    falhar('OLD.v não foi preenchido com a linha atual')
  }
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start do UPDATE como procedure não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('paused')`
    ))
  ) {
    falhar('UPDATE como procedure não pausou')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Continue')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('done')`,
      60_000
    ))
  ) {
    falhar('UPDATE como procedure não concluiu')
  }

  // SQL dinâmico: PREPARE/EXECUTE são caixa-preta; o restante é depurável.
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_dyn"]')`
    ))
  ) {
    falhar('procedure proc_dyn não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_dyn"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)
  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start do proc_dyn não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('paused')`
    ))
  ) {
    falhar('proc_dyn não pausou no primeiro checkpoint')
  }
  if (!(await jsDebug(`document.body.innerText.includes('black box')`))) {
    falhar('aviso de SQL dinâmico como caixa-preta não apareceu')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Continue')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('done')`,
      60_000
    ))
  ) {
    falhar('proc_dyn não concluiu')
  }

  // Edição de variável: aplica um valor no local antes do próximo statement.
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_edit"]')`
    ))
  ) {
    falhar('procedure proc_edit não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_edit"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)
  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start do proc_edit não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('paused')`
    ))
  ) {
    falhar('proc_edit não pausou no primeiro checkpoint')
  }

  // A linha pausada também aparece destacada no editor principal.
  if (!(await esperarPor(`document.querySelector('.cm-linha-debug')`))) {
    falhar('editor principal não destacou a linha pausada')
  }

  // Em servidor com binlog ligado, o debug deve suprimir só a sessão.
  if (await binlogLigado()) {
    if (
      !(await esperarDebug(
        `Boolean(document.querySelector('[data-binlog="off"]'))`
      ))
    ) {
      falhar('badge de binlog da sessão off não apareceu')
    }
  }

  // Time travel de inspeção: clicar num evento mostra o snapshot histórico.
  // No layout em abas (janela estreita, como sob xvfb) a timeline fica atrás
  // da aba Trace do dock; em colunas ela já está visível.
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || x.textContent || '').trim().startsWith('Trace')); b?.click(); return Boolean(b) })()`
  )
  if (!(await esperarDebug(`document.querySelector('[data-evento]')`))) {
    falhar('timeline sem eventos para o time travel')
  }
  await jsDebug(`document.querySelector('[data-evento]')?.click()`)
  if (
    !(await esperarDebug(
      `document.body.innerText.includes('Historical')`
    ))
  ) {
    falhar('snapshot histórico não apareceu no Locals')
  }
  // Clicar no evento força a aba Locais; no layout em abas a timeline (e o
  // botão de voltar) só remonta ao reabrir a aba Trace.
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || x.textContent || '').trim().startsWith('Trace')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-voltar-atual]'))`
    ))
  ) {
    falhar('botão de voltar ao atual não apareceu')
  }
  await jsDebug(
    `document.querySelector('[data-voltar-atual]')?.click()`
  )
  if (
    !(await esperarDebug(
      `!document.body.innerText.includes('Historical')`
    ))
  ) {
    falhar('snapshot histórico não foi fechado')
  }

  // Replay: selecionar um evento 'before' e voltar a ele reexecuta do início.
  await jsDebug(`document.querySelectorAll('[data-evento]')[1]?.click()`)
  await ESPERA(400)
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || x.textContent || '').trim().startsWith('Trace')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-rewind-evento]'))`
    ))
  ) {
    falhar('botão de replay não apareceu')
  }
  await jsDebug(`document.querySelector('[data-rewind-evento]')?.click()`)
  // O replay pede confirmação no diálogo temático do app.
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-mensagem-app]'))`,
      10_000
    ))
  ) {
    falhar('confirmação do replay não apareceu')
  }
  await jsDebug(
    `document.querySelector('[data-mensagem-app] [data-mensagem-padrao="true"]')?.click()`
  )
  if (
    !(await esperarDebug(
      `!document.querySelector('[data-mensagem-app]')`,
      10_000
    ))
  ) {
    falhar('confirmação do replay não fechou')
  }
  if (
    !(await esperarDebug(
      `document.querySelectorAll('[data-evento]').length <= 3`,
      30_000
    ))
  ) {
    falhar('replay não reiniciou a sessão')
  }
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('paused')`
    ))
  ) {
    falhar('replay não pausou no evento')
  }

  // Valores inline na linha pausada (v aparece no SET) e alternância.
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-inline-var="v"]'))`
    ))
  ) {
    falhar('valores inline não apareceram na linha pausada')
  }
  await jsDebug(
    `document.querySelector('[data-inline-toggle="true"]')?.click()`
  )
  if (
    !(await esperarDebug(
      `!document.querySelector('[data-inline-var="v"]')`
    ))
  ) {
    falhar('valores inline não foram ocultados')
  }
  await jsDebug(
    `document.querySelector('[data-inline-toggle="true"]')?.click()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-inline-var="v"]'))`
    ))
  ) {
    falhar('valores inline não voltaram')
  }

  // Inspetor de valor: abre o valor completo da variável e fecha com Esc.
  // No layout em abas, Locals é uma aba do dock (a seção só está montada nela).
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('locals')); b?.click(); return Boolean(b) })()`
  )
  await jsDebug(
    `document.querySelector('[data-inspecionar-variavel="v"]')?.click()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-inspecionar-valor]'))`
    ))
  ) {
    falhar('inspetor de valor não abriu')
  }
  if (
    !(await jsDebug(
      `(document.querySelector('[data-inspecionar-valor] [data-inspect-conteudo]')?.innerText || '').trim().length > 0`
    ))
  ) {
    falhar('inspetor de valor abriu vazio')
  }
  if (
    !(await jsDebug(
      `Boolean(document.querySelector('[data-inspecionar-valor] [data-inspect-tab="hex"]'))`
    ))
  ) {
    falhar('inspetor sem aba Hex')
  }
  await jsDebug(
    `window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`
  )
  if (
    !(await esperarDebug(
      `!document.querySelector('[data-inspecionar-valor]')`
    ))
  ) {
    falhar('inspetor de valor não fechou com Esc')
  }

  // Exportação da pilha: o botão copia o stack trace com a rotina atual.
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('stack')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('button[title="Copy stack"]'))`,
      10_000
    ))
  ) {
    falhar('painel da pilha não abriu')
  }
  await jsDebug(
    `document.querySelector('button[title="Copy stack"]')?.click()`
  )
  let pilhaCopiada = false
  for (let tentativa = 0; tentativa < 40 && !pilhaCopiada; tentativa += 1) {
    pilhaCopiada = String(await clipboard.readText()).includes('proc_edit')
    if (!pilhaCopiada) await ESPERA(250)
  }
  if (!pilhaCopiada) {
    falhar('copiar pilha não incluiu a rotina')
  }

  // Watch de expressão persistente: avalia `1 + 1` no frame pausado.
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x)=>(x.textContent||'').trim().startsWith('Watch')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('input[placeholder^="Pin a variable"]'))`
    ))
  ) {
    falhar('aba Watches não abriu')
  }
  await jsDebug(
    `(() => {
      const input = document.querySelector('input[placeholder^="Pin a variable"]');
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(input, '1 + 1');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const form = input.closest('form');
      form?.querySelector('button[type="submit"]')?.click();
      return true;
    })()`
  )
  if (
    !(await esperarDebug(
      `document.querySelector('[data-watch="1 + 1"]')?.textContent.includes('2')`,
      10_000
    ))
  ) {
    falhar('watch de expressão não foi avaliado')
  }

  // Console do Immediate: registra resultados, permite inspecionar e limpar.
  await jsDebug(
    `(() => {
      const input = document.querySelector('[data-avaliacao-input]');
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(input, '2 + 2');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.closest('form')?.querySelector('button[type="submit"]')?.click();
      return true;
    })()`
  )
  if (
    !(await esperarDebug(
      `document.querySelector('[data-console-entrada]')?.innerText.includes('4')`,
      10_000
    ))
  ) {
    falhar('console não registrou o resultado')
  }
  await jsDebug(
    `document.querySelector('[data-inspecionar-avaliacao="true"]')?.click()`
  )
  if (
    !(await esperarDebug(
      `document.querySelector('[data-inspecionar-valor]')?.innerText.includes('4')`
    ))
  ) {
    falhar('inspetor do console não abriu com o resultado')
  }
  await jsDebug(
    `window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`
  )
  if (
    !(await esperarDebug(
      `!document.querySelector('[data-inspecionar-valor]')`
    ))
  ) {
    falhar('inspetor do console não fechou')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('[data-console]')].map((c)=>[...c.parentElement.querySelectorAll('button')].find((x)=>x.innerText.trim()==='Clear'))[0]; b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `!document.querySelector('[data-console-entrada]')`
    ))
  ) {
    falhar('console não foi limpo')
  }

  // Várias expressões no mesmo envio: uma entrada por expressão.
  await jsDebug(
    `(() => {
      const input = document.querySelector('[data-avaliacao-input]');
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(input, '1 + 1; 2 + 2; 3 + 3');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.closest('form')?.querySelector('button[type="submit"]')?.click();
      return true;
    })()`
  )
  if (
    !(await esperarDebug(
      `document.querySelectorAll('[data-console-entrada]').length === 3`,
      10_000
    ))
  ) {
    falhar('console não registrou as três expressões')
  }
  if (
    !(await jsDebug(
      `['2','4','6'].every((valor) => document.querySelector('[data-console]')?.innerText.includes(valor))`
    ))
  ) {
    falhar('resultados das três expressões não apareceram')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('[data-console]')].map((c)=>[...c.parentElement.querySelectorAll('button')].find((x)=>x.innerText.trim()==='Clear'))[0]; b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `!document.querySelector('[data-console-entrada]')`
    ))
  ) {
    falhar('console não foi limpo depois das três expressões')
  }

  // Erro na segunda expressão interrompe o lote sem executar a terceira.
  await jsDebug(
    `(() => {
      const input = document.querySelector('[data-avaliacao-input]');
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(input, '1 + 1; 1 +; 3 + 3');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.closest('form')?.querySelector('button[type="submit"]')?.click();
      return true;
    })()`
  )
  if (
    !(await esperarDebug(
      `document.querySelectorAll('[data-console-entrada]').length === 2`,
      10_000
    ))
  ) {
    falhar('lote com erro não parou na segunda expressão')
  }
  if (
    !(await jsDebug(
      `Boolean(document.querySelectorAll('[data-console-entrada]')[1]?.querySelector('.text-erro'))`
    ))
  ) {
    falhar('erro da segunda expressão não apareceu no console')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('[data-console]')].map((c)=>[...c.parentElement.querySelectorAll('button')].find((x)=>x.innerText.trim()==='Clear'))[0]; b?.click(); return Boolean(b) })()`
  )
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x)=>(x.textContent||'').trim()==='Locals'); b?.click(); return Boolean(b) })()`
  )

  // Botão de watch na variável v: adiciona sem digitar o nome.
  await jsDebug(
    `(() => { const b=document.querySelector('[data-watch-variavel="v"]'); b?.click(); return Boolean(b) })()`
  )
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x)=>(x.textContent||'').trim().startsWith('Watch')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-watch="v"]'))`,
      10_000
    ))
  ) {
    falhar('botão de watch da variável v não adicionou o watch')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x)=>(x.textContent||'').trim()==='Locals'); b?.click(); return Boolean(b) })()`
  )

  await jsDebug(
    `(() => { const b=document.querySelector('[data-valor-variavel="v"]'); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-edicao-variavel="v"]'))`
    ))
  ) {
    falhar('editor da variável v não abriu')
  }
  await jsDebug(
    `(() => {
      const input = document.querySelector('[data-edicao-variavel="v"]');
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(input, '10');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`
  )
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '') === 'Apply value'); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `!document.querySelector('[data-edicao-variavel="v"]')`
    ))
  ) {
    falhar('edição da variável v não foi aplicada')
  }

  // Breakpoint de dados: v muda de NULL para 11 após a edição e a execução.
  await jsDebug(
    `(() => { const b=document.querySelector('[data-dado-variavel="v"]'); b?.click(); return Boolean(b) })()`
  )
  await ESPERA(500)
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Continue')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('paused') && document.body.innerText.includes('Current line: 4')`,
      15_000
    ))
  ) {
    falhar('data breakpoint não pausou depois da mudança de v')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Continue')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('done')`,
      60_000
    ))
  ) {
    falhar('proc_edit não concluiu depois da edição')
  }
  if (!(await esperarPor(`!document.querySelector('.cm-linha-debug')`))) {
    falhar('destaque do editor não sumiu ao concluir')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim().startsWith('Output')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.includes('resultado') && document.body.innerText.includes('11')`,
      10_000
    ))
  ) {
    falhar('edição de variável não refletiu no resultado')
  }

  // Just My Code: um CALL na lista de caixa-preta é executado inteiro no F7.
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_caller"]')`
    ))
  ) {
    falhar('procedure proc_caller não apareceu para o teste de caixa-preta')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_caller"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)
  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )
  // O editor de caixa-preta fica na seção Breakpoints: no layout em abas,
  // ativa a aba do dock antes de procurá-lo — mas só depois que a janela
  // monta o conteúdo (Start disponível), senão o clique se perde no loading.
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start do proc_caller (caixa-preta) não ficou disponível')
  }
  // A aba Breaks pode montar devagar no CI: tenta clicar de novo enquanto
  // espera o editor (um clique perdido no loading não se repete sozinho).
  let caixaPreta = false
  for (let tentativa = 0; tentativa < 30 && !caixaPreta; tentativa++) {
    await jsDebug(
      `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('breaks')); b?.click(); return Boolean(b) })()`
    )
    caixaPreta = await esperarDebug(
      `Boolean(document.querySelector('[data-blackbox]'))`,
      2_000
    )
  }
  if (!caixaPreta) {
    falhar('editor de caixa-preta não apareceu')
  }
  await jsDebug(
    `(() => {
      const ta = document.querySelector('[data-blackbox]');
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(ta, 'e2e_debug.proc_callee');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`
  )
  await ESPERA(400)
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start do proc_caller (caixa-preta) não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('paused')`
    ))
  ) {
    falhar('proc_caller (caixa-preta) não pausou')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Step in')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.includes('Current line: 4')`,
      15_000
    ))
  ) {
    falhar('step over da caixa-preta não parou na linha seguinte do caller')
  }
  if (await jsDebug(`document.body.innerText.includes('@e2e_callee')`)) {
    falhar('caixa-preta abriu o frame do callee')
  }
  await jsDebug(
    `(() => {
      const ta = document.querySelector('[data-blackbox]');
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(ta, '');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`
  )
  await ESPERA(400)
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Stop')); b?.click(); return true })()`
  )
  if (
    !(await esperarPor(
      `!document.body.innerText.includes('Database locked while debugging')`,
      20_000
    ))
  ) {
    falhar('lock não foi liberado depois do teste de caixa-preta')
  }

  // Step into sob demanda: o callee só é instrumentado quando o F7 é
  // pressionado sobre o CALL, com frame próprio.
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_caller"]')`
    ))
  ) {
    falhar('procedure proc_caller não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_caller"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)
  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start do proc_caller não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('paused')`
    ))
  ) {
    falhar('proc_caller não pausou no primeiro checkpoint')
  }
  if (await jsDebug(`document.body.innerText.includes('@e2e_callee')`)) {
    falhar('callee já estava instrumentado antes do step into')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Step in')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.includes('@e2e_callee')`,
      15_000
    ))
  ) {
    falhar('step into sob demanda não abriu o callee')
  }
  // A pilha é uma aba do dock no layout em abas; em colunas está sempre visível.
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('stack')); b?.click(); return Boolean(b) })()`
  )
  if (!(await jsDebug(`document.body.innerText.includes('depth 1')`))) {
    falhar('step into sob demanda não criou o frame do callee')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Stop')); b?.click(); return true })()`
  )
  if (
    !(await esperarPor(
      `!document.body.innerText.includes('Database locked while debugging')`,
      20_000
    ))
  ) {
    falhar('lock não foi liberado depois do stop do step into')
  }

  // Comparação de result sets: dois SELECTs, chave id, preco alterado.
  if (
    !(await esperarPor(
      `document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_compare"]')`
    ))
  ) {
    falhar('procedure proc_compare não apareceu')
  }
  await js(
    `(() => { const n=document.querySelector('[data-arvore="objeto:e2e_debug:procedimento:proc_compare"]'); n?.focus(); n?.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',bubbles:true,cancelable:true})); return true })()`
  )
  await ESPERA(1200)
  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => /^Debug routine/.test(x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start') && !x.disabled)`
    ))
  ) {
    falhar('Start do proc_compare não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Start')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('paused')`
    ))
  ) {
    falhar('proc_compare não pausou')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.getAttribute('title') || '').startsWith('Continue')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `document.body.innerText.toLowerCase().includes('done')`,
      60_000
    ))
  ) {
    falhar('proc_compare não concluiu')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.innerText || '').toLowerCase().includes('output')); b?.click(); return Boolean(b) })()`
  )
  if (
    !(await esperarDebug(
      `document.querySelector('[data-resultado="1"]') && document.querySelector('[data-resultado="2"]')`,
      10_000
    ))
  ) {
    falhar('result sets do proc_compare não apareceram')
  }
  await jsDebug(
    `(() => { document.querySelector('[data-resultado="1"] input[type="checkbox"]')?.click(); document.querySelector('[data-resultado="2"] input[type="checkbox"]')?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `[...document.querySelectorAll('button')].some((x) => x.innerText.includes('Compare results') && !x.disabled)`,
      10_000
    ))
  ) {
    falhar('botão Compare results não ficou disponível')
  }
  await jsDebug(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => x.innerText.includes('Compare results')); b?.click(); return true })()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-comparacao] [data-comparacao-linha="alterada"]'))`,
      10_000
    ))
  ) {
    falhar('comparação não mostrou a linha alterada')
  }
  if (
    !(await jsDebug(
      `document.querySelector('[data-comparacao]')?.innerText.includes('10') && document.querySelector('[data-comparacao]')?.innerText.includes('11')`
    ))
  ) {
    falhar('comparação não mostrou os valores antes/depois')
  }
  if (
    !(await jsDebug(
      `(document.querySelector('[data-comparacao] [data-seletor-pesquisavel-botao]')?.textContent || '').trim() === 'id'`
    ))
  ) {
    falhar('comparação não usou id como chave padrão')
  }
  await jsDebug(
    `window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`
  )
  if (!(await esperarDebug(`!document.querySelector('[data-comparacao]')`))) {
    falhar('comparação não fechou com Esc')
  }

  // Inspeção de célula do result set: o valor completo abre no inspetor.
  await jsDebug(
    `document.querySelector('[data-inspecionar-resultado="1:0:1"]')?.click()`
  )
  if (
    !(await esperarDebug(
      `Boolean(document.querySelector('[data-inspecionar-valor]'))`
    ))
  ) {
    falhar('inspetor de célula não abriu')
  }
  if (
    !(await jsDebug(
      `(document.querySelector('[data-inspecionar-valor]')?.innerText || '').includes('10.00')`
    ))
  ) {
    falhar('inspetor de célula não mostrou o valor')
  }
  await jsDebug(
    `window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`
  )
  if (
    !(await esperarDebug(
      `!document.querySelector('[data-inspecionar-valor]')`
    ))
  ) {
    falhar('inspetor de célula não fechou')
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
