// Driver de captura dos prints do README. Carregado pelo main somente quando
// OH_MY_SQL_E2E_DRIVER aponta para este arquivo.
const { app, BrowserWindow } = require('electron')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')

const userData = process.env.OH_MY_SQL_E2E_USERDATA
if (userData) app.setPath('userData', userData)

const DIR = process.env.OH_MY_SQL_PRINTS_DIR || join(process.cwd(), 'docs', 'prints')
const ESPERA = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const LIMITE = 180_000

function mainWindow() {
  return BrowserWindow.getAllWindows().find((w) => {
    const url = w.webContents.getURL()
    return !url.includes('/debug.html') && !url.includes('splash.html')
  })
}

async function executar() {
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
      try {
        if (await js(`Boolean(${expr})`)) return true
      } catch {
        // A página pode estar recarregando; tenta de novo.
      }
      await ESPERA(200)
    }
    return false
  }
  const capturar = async (nome) => {
    await ESPERA(500)
    const imagem = await principal.webContents.capturePage()
    writeFileSync(join(DIR, nome), imagem.toPNG())
    console.log(`PRINT ${nome}`)
  }
  const teclar = async (tecla, modificadores = []) => {
    principal.webContents.sendInputEvent({
      type: 'keyDown',
      keyCode: tecla,
      modifiers: modificadores
    })
    principal.webContents.sendInputEvent({
      type: 'keyUp',
      keyCode: tecla,
      modifiers: modificadores
    })
  }

  // Conexão Local restaurada pelo workspace.
  if (!(await esperarPor(`document.querySelector('[data-arvore="banco:ohmy_demo"]')`, 20_000))) {
    await js(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`)
    await esperarPor(`document.body.innerText.includes('Local')`, 10_000)
    await js(`(() => {
      const linha=[...document.querySelectorAll('[data-selecionado]')].find((n)=>n.textContent.includes('Local'));
      linha?.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
      return Boolean(linha)
    })()`)
    await esperarPor(`document.querySelector('[data-arvore="banco:ohmy_demo"]')`, 20_000)
  }

  // A janela só é maximizada pelo app depois da restauração do workspace;
  // redimensiona agora, com a janela visível.
  await ESPERA(1200)
  if (principal.isMaximized()) principal.unmaximize()
  await ESPERA(800)
  principal.setBounds({ x: 200, y: 20, width: 1440, height: 930 })
  principal.setContentSize(1440, 898)
  await ESPERA(800)
  console.log(
    'PRINT_SIZE',
    JSON.stringify({
      size: principal.getSize(),
      content: principal.getContentSize(),
      max: principal.isMaximized()
    })
  )

  // Garante a aba Local Demo e executa a consulta.
  await js(`(() => {
    const aba=[...document.querySelectorAll('button')].find((b)=>b.textContent.includes('Local Demo'));
    aba?.click();
    return true
  })()`)
  await ESPERA(500)
  await js(`(() => {
    const executar=[...document.querySelectorAll('button')].find(
      (b)=>!(b.disabled) && (b.dataset.tip || b.getAttribute('aria-label') || b.title || '').includes('(F9)')
    );
    executar?.click();
    return Boolean(executar)
  })()`)
  if (!(await esperarPor(`document.querySelectorAll('[data-selecao]').length >= 3`, 20_000))) {
    console.log('AVISO: resultado da consulta não apareceu')
  }

  // Árvore: banco -> Tables -> demo_clientes -> Columns.
  await js(`document.querySelector('[data-arvore="banco:ohmy_demo"]')?.click()`)
  await esperarPor(`document.querySelector('[data-arvore="grupo:ohmy_demo:tabela"]')`, 10_000)
  await js(`(() => {
    const grupo=document.querySelector('[data-arvore="grupo:ohmy_demo:tabela"]');
    if (grupo && grupo.getAttribute('data-arvore-aberto') !== 'true') grupo.click();
    return true
  })()`)
  if (await esperarPor(`document.querySelector('[data-arvore="objeto:ohmy_demo:tabela:demo_clientes"]')`, 10_000)) {
    await js(`(() => {
      const tabela=document.querySelector('[data-arvore="objeto:ohmy_demo:tabela:demo_clientes"]');
      tabela?.focus();
      tabela?.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
      return true
    })()`)
    await esperarPor(`document.querySelector('[data-arvore="secao:ohmy_demo:demo_clientes:colunas"]')`, 10_000)
    await js(`(() => {
      const colunas=document.querySelector('[data-arvore="secao:ohmy_demo:demo_clientes:colunas"]');
      if (colunas && colunas.getAttribute('data-arvore-aberto') !== 'true') colunas.click();
      return Boolean(colunas)
    })()`)
  }

  // Três linhas marcadas e uma célula com foco.
  await js(`(() => {
    const caixas=[...document.querySelectorAll('[data-selecao]')].slice(0,3);
    for (const caixa of caixas) caixa.click();
    return caixas.length
  })()`)
  await js(`(() => {
    const celula=document.querySelector('[data-celula]');
    celula?.click();
    return Boolean(celula)
  })()`)
  await capturar('tela-principal-default.png')

  // Tema escuro.
  await js(`(() => {
    const botao=[...document.querySelectorAll('button')].find((b)=>(b.dataset.tip || b.getAttribute('aria-label') || b.title || '').startsWith('Theme:'));
    botao?.click();
    return Boolean(botao)
  })()`)
  await esperarPor(`document.body.innerText.includes('oh-my-SQL (Dark)')`, 10_000)
  await js(`(() => {
    const opcao=[...document.querySelectorAll('button')].find((b)=>b.textContent.includes('oh-my-SQL (Dark)'));
    opcao?.click();
    return Boolean(opcao)
  })()`)
  await ESPERA(800)
  await capturar('tela-principal-dark.png')

  // Comparação das 3 linhas selecionadas.
  await js(`(() => {
    const comparar=[...document.querySelectorAll('button')].find((b)=>b.textContent.trim().startsWith('Compare'));
    comparar?.click();
    return Boolean(comparar)
  })()`)
  if (await esperarPor(`document.body.innerText.includes('Compare selected rows')`, 10_000)) {
    await capturar('comparacao-linhas.png')
    await teclar('Escape')
    await ESPERA(400)
  } else {
    console.log('AVISO: diálogo de comparação não apareceu')
  }

  // Editor: consulta em minúsculas formatada (F12) para destacar as
  // palavras-chave em maiúsculas.
  await js(`(() => {
    const aba=[...document.querySelectorAll('button')].find((b)=>b.textContent.includes('Uppercase'));
    aba?.click();
    return Boolean(aba)
  })()`)
  await ESPERA(600)
  await js(`document.querySelector('.cm-content')?.focus()`)
  await teclar('End', ['control'])
  await ESPERA(200)
  await teclar('F12')
  await ESPERA(800)
  await capturar('tela-editor-maiusculas.png')

  // Diálogo de atualização, com notas reais do changelog.
  principal.webContents.send('atualizacoes:estado', {
    fase: 'disponivel',
    info: {
      versao: '0.79.0',
      data: '2026-12-13',
      // Markdown com títulos e bullets, como as notas reais da release (o
      // diálogo renderiza cada item em uma linha com marcador).
      notas: [
        '### Added',
        '- Saved tabs per connection: keep a profile tabs (including unsaved ones) outside the workspace and restore them when the connection is reopened.',
        '- Optional result pagination with LIMIT/OFFSET and previous/next controls; the grid can also expand to fullscreen.',
        '- CSV/TSV import into a new or existing table, with separator detection, header and inferred types.',
        '- Configurable MySQL TLS (modes, CA, client certificate and SNI) with a Test TLS button.',
        '- SSH host key verification against ~/.ssh/known_hosts (save, trust once or cancel).',
        '',
        '### Changed',
        '- Faster dumps: dedicated connection, immediate KILL QUERY on Cancel, zlib compression on remote hosts and remembered options.',
        '- Index designer with per-part prefix and expression support.',
        '- TextMate/Sublime .tmTheme themes now import both the interface and the syntax.',
        '',
        '### Fixed',
        '- Native dialogs are modal and never open twice.',
        '- The workspace is always written atomically; USE <db> updates the tree and the tab.'
      ].join('\n')
    }
  })
  if (await esperarPor(`document.body.innerText.includes('0.79.0')`, 10_000)) {
    await capturar('tela-atualizacao.png')
    await js(`(() => {
      const depois=[...document.querySelectorAll('button')].find((b)=>b.textContent.trim()==='Later');
      depois?.click();
      return true
    })()`)
    await ESPERA(400)
  } else {
    console.log('AVISO: diálogo de atualização não apareceu')
  }

  // Formulário SSH (perfil salvo com chave no cofre e jump host).
  await js(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`)
  if (await esperarPor(`document.body.innerText.includes('SSH Demo (jump)')`, 10_000)) {
    await js(`(() => {
      const linha=[...document.querySelectorAll('[data-selecionado]')].find((n)=>n.textContent.includes('SSH Demo (jump)'));
      linha?.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));
      const editar=linha?.querySelector('button[title="Edit connection"]');
      editar?.click();
      return Boolean(editar)
    })()`)
    if (await esperarPor(`document.querySelector('input[type="checkbox"]')`, 10_000)) {
      // O formulário virou sidebar Conexão/SSH/SSL-TLS: abre a seção SSH.
      await js(`(() => {
        const botao=[...document.querySelectorAll('aside button')].find(
          (b)=>(b.innerText||'').trim().startsWith('SSH')
        );
        botao?.click();
        return Boolean(botao)
      })()`)
      await ESPERA(600)
      console.log(
        'SSH_SCROLL',
        await js(`(() => {
          const caixa=[...document.querySelectorAll('div')].find(
            (el)=>typeof el.className==='string' &&
              el.className.includes('overflow-y-auto') &&
              el.scrollHeight > el.clientHeight + 20
          );
          if (!caixa) return 'sem-caixa';
          const alvo=[...document.querySelectorAll('*')].find(
            (el)=>el.children.length===0 &&
              el.textContent.trim().toLowerCase() === 'ssh server (target)'
          );
          if (!alvo) {
            return 'sem-alvo:' + JSON.stringify(
              [...document.querySelectorAll('*')]
                .filter((el)=>el.children.length===0 && /ssh/i.test(el.textContent||''))
                .map((el)=>(el.textContent||'').trim())
                .slice(0,20)
            );
          }
          const topo = alvo.getBoundingClientRect().top -
            caixa.getBoundingClientRect().top + caixa.scrollTop - 8;
          caixa.scrollTop = topo;
          return JSON.stringify({ topo, scrollTop: caixa.scrollTop,
            scrollHeight: caixa.scrollHeight, clientHeight: caixa.clientHeight });
        })()`)
      )
      await ESPERA(600)
      await capturar('tela-ssh-perfil.png')
      await teclar('Escape')
      await ESPERA(500)
    } else {
      console.log('AVISO: modal do perfil SSH não abriu')
    }
  } else {
    console.log('AVISO: perfil SSH não apareceu na lista')
  }

  // Conexão SSH com jump e dock de túneis ativos.
  if (!(await js(`Boolean(document.querySelector('[data-selecionado]'))`))) {
    await js(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`)
  }
  if (await esperarPor(`document.body.innerText.includes('SSH Demo (jump)')`, 10_000)) {
    await js(`(() => {
      const linha=[...document.querySelectorAll('[data-selecionado]')].find((n)=>n.textContent.includes('SSH Demo (jump)'));
      linha?.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
      return Boolean(linha)
    })()`)
    if (await esperarPor(`document.body.innerText.toLowerCase().includes('active tunnels')`, 30_000)) {
      await esperarPor(`document.body.innerText.includes('13310')`, 15_000)
      await js(`(() => {
        const aba=[...document.querySelectorAll('button')].find(
          (b)=>b.textContent.trim()==='Local'
        );
        aba?.click();
        return Boolean(aba)
      })()`)
      await ESPERA(500)
      await js(`(() => {
        const sub=[...document.querySelectorAll('button')].find(
          (b)=>b.textContent.includes('Local Demo')
        );
        sub?.click();
        return Boolean(sub)
      })()`)
      await esperarPor(`document.querySelectorAll('[data-selecao]').length >= 3`, 15_000)
      await ESPERA(600)
      await capturar('tela-ssh-tunel.png')
    } else {
      console.error(
        'TUNEL_BODY',
        (await js('document.body.innerText')).slice(0, 2500)
      )
      console.log('AVISO: túnel SSH não ficou ativo')
    }
  }

  console.log('PRINTS_OK')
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
  console.error('PRINTS_FAIL timeout global')
  app.exit(1)
}, LIMITE + 10_000)

app.whenReady().then(async () => {
  try {
    await executar()
  } catch (erro) {
    console.error(
      'PRINTS_FAIL',
      erro instanceof Error ? erro.stack : String(erro)
    )
    app.exit(1)
  } finally {
    clearTimeout(prazo)
  }
})
