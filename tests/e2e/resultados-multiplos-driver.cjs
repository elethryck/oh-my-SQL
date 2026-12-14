// Driver do E2E de múltiplos result sets. Carregado pelo main somente quando
// OH_MY_SQL_E2E_DRIVER aponta para este arquivo.
const { app, BrowserWindow } = require('electron')

const userData = process.env.OH_MY_SQL_E2E_USERDATA
if (userData) app.setPath('userData', userData)

const ESPERA = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function mainWindow() {
  return BrowserWindow.getAllWindows().find((w) => {
    const url = w.webContents.getURL()
    return !url.includes('/debug.html') && !url.includes('splash.html')
  })
}

async function executar() {
  const janela = await new Promise((resolve) => {
    const buscar = () => {
      const encontrada = mainWindow()
      if (encontrada) resolve(encontrada)
      else setTimeout(buscar, 200)
    }
    buscar()
  })

  if (janela.webContents.isLoading()) {
    await new Promise((resolve) =>
      janela.webContents.once('did-finish-load', resolve)
    )
  }

  const js = (codigo) => janela.webContents.executeJavaScript(codigo)
  const esperar = async (expr, limite = 20_000) => {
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

  if (!(await esperar(`document.querySelector('.cm-content')`))) {
    falhar('editor não apareceu')
  }

  // Seleciona as três instruções e executa a seleção.
  await js(`(() => {
    const conteudo = document.querySelector('.cm-content')
    conteudo.focus()
    conteudo.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'a', code: 'KeyA', ctrlKey: true, bubbles: true, cancelable: true
    }))
    return true
  })()`)

  if (
    !(await esperar(
      `[...document.querySelectorAll('button')].some((b) => (b.dataset.tip || b.getAttribute('aria-label') || b.title || '').startsWith('Run selection'))`
    ))
  ) {
    falhar('seleção não habilitou Run selection')
  }

  await js(
    `(() => { const b=[...document.querySelectorAll('button')].find((x) => (x.dataset.tip || x.getAttribute('aria-label') || x.title || '').startsWith('Run selection')); b?.click(); return true })()`
  )

  if (!(await esperar(`document.querySelector('[data-resultados="3"]')`))) {
    falhar('três result sets não apareceram')
  }
  if (
    !(await js(
      `document.querySelectorAll('[data-resultado-aba]').length === 3`
    ))
  ) {
    falhar('abas de resultado ausentes')
  }
  if (
    !(await js(
      `document.querySelector('[data-resultado-aba="1"]')?.getAttribute('aria-pressed') === 'true'`
    ))
  ) {
    falhar('primeiro resultado não ficou ativo por padrão')
  }
  if (
    !(await js(
      `(document.querySelector('[data-resultados="3"]')?.parentElement?.innerText || '').includes('Multiple result sets')`
    ))
  ) {
    falhar('aviso de somente leitura dos múltiplos resultados não apareceu')
  }

  const verificar = async (indice, linha, valor, coluna) => {
    await js(
      `document.querySelector('[data-resultado-aba="${indice}"]')?.click()`
    )
    if (
      !(await esperar(
        `document.querySelector('[data-resultado-aba="${indice}"]')?.getAttribute('aria-pressed') === 'true'`
      ))
    ) {
      falhar(`resultado ${indice} não ficou ativo`)
    }
    if (
      !(await esperar(
        `document.querySelector('[data-celula="0:0"]')?.innerText.trim() === '${valor}'`
      ))
    ) {
      falhar(`dados do resultado ${indice} não apareceram`)
    }
    if (
      !(await js(
        `(document.querySelector('[data-resultados="3"]')?.parentElement?.innerText || '').includes('L${linha}')`
      ))
    ) {
      falhar(`indicador L${linha} não apareceu no resultado ${indice}`)
    }
    if (
      !(await js(
        `(document.querySelector('[data-resultados="3"]')?.parentElement?.innerText || '').includes('SELECT ${valor} AS ${coluna}')`
      ))
    ) {
      falhar(`prévia do resultado ${indice} aponta para a instrução errada`)
    }
    if (
      !(await js(
        `Boolean(document.querySelector('[data-coluna="${coluna}"]'))`
      ))
    ) {
      falhar(`coluna ${coluna} não apareceu no resultado ${indice}`)
    }
  }

  await verificar(1, 1, 1, 'a')
  await verificar(2, 2, 2, 'b')
  await verificar(3, 3, 3, 'c')
  await verificar(1, 1, 1, 'a')

  // Duplo clique no rodapé do editor alterna a tela cheia.
  const duploRodape = () =>
    js(
      `(() => {
        const el = document.querySelector('[data-rodape-editor]');
        el?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        return Boolean(el);
      })()`
    )

  await duploRodape()
  if (
    !(await esperar(
      `document.querySelector('[data-editor-expandido="true"]')`
    ))
  ) {
    falhar('duplo clique no rodapé não expandiu o editor')
  }
  await duploRodape()
  if (
    !(await esperar(
      `document.querySelector('[data-editor-expandido="false"]')`
    ))
  ) {
    falhar('segundo duplo clique não recolheu o editor')
  }

  // Botão e duplo clique na barra de status da grade expandem os resultados.
  const expandirResultado = () =>
    js(
      `document.querySelector('[data-resultado-expandir]')?.click()`
    )
  await expandirResultado()
  if (
    !(await esperar(
      `document.querySelector('[data-resultado-expandido="true"]')`
    ))
  ) {
    falhar('botão não expandiu os resultados')
  }
  await js(
    `(() => {
      const el = document.querySelector('[data-barra-status-resultado]');
      el?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      return Boolean(el);
    })()`
  )
  if (
    !(await esperar(
      `document.querySelector('[data-resultado-expandido="false"]')`
    ))
  ) {
    falhar('duplo clique não recolheu os resultados')
  }

  // No modo texto o botão e o duplo clique devem continuar funcionando.
  await js(`document.querySelector('[data-modo-resultado="texto"]')?.click()`)
  if (
    !(await esperar(`document.querySelector('[data-resultado-texto="true"]')`))
  ) {
    falhar('modo texto não abriu')
  }
  if (
    !(await esperar(
      `Boolean(document.querySelector('[data-resultado-expandir]'))`
    ))
  ) {
    falhar('botão de expandir desapareceu no modo texto')
  }
  await js(`document.querySelector('[data-resultado-expandir]')?.click()`)
  if (
    !(await esperar(
      `document.querySelector('[data-resultado-expandido="true"]')`
    ))
  ) {
    falhar('botão do modo texto não expandiu')
  }
  await js(
    `(() => {
      const el = document.querySelector('[data-barra-status-resultado]');
      el?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      return Boolean(el);
    })()`
  )
  if (
    !(await esperar(
      `document.querySelector('[data-resultado-expandido="false"]')`
    ))
  ) {
    falhar('duplo clique no modo texto não recolheu')
  }
  await js(`document.querySelector('[data-modo-resultado="grade"]')?.click()`)
  if (
    !(await esperar(
      `!document.querySelector('[data-resultado-texto="true"]')`
    ))
  ) {
    falhar('não voltou para a grade')
  }

  console.log('E2E_RESULTADOS_OK')
  app.exit(0)
}

app.whenReady().then(() =>
  executar().catch((erro) => {
    console.error('E2E_RESULTADOS_FAIL', erro.stack || erro)
    app.exit(1)
  })
)
