import { app, BrowserWindow, ipcMain } from 'electron'
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import type {
  EntradaSeletorArquivo,
  ListagemSeletorArquivo,
  PedidoSeletorArquivo
} from '../shared/tipos'
import { traduzir } from '../shared/i18n'
import { idiomaAtual } from './config'

function tSeletor(chave: 'filePicker.folderExists' | 'filePicker.invalidFolderName'): string {
  return traduzir(idiomaAtual(), chave)
}

const LIMITE_ENTRADAS = 2000

function caminhoAbsoluto(caminho: string): string {
  return resolve((caminho ?? '').trim() || homedir())
}

/**
 * Separa o `defaultPath` do diálogo nativo em diretório inicial + nome
 * sugerido: caminho existente (pasta ou arquivo) vira o diretório; caminho
 * inexistente com extensão (salvar) vira diretório-pai + nome.
 */
export function resolverInicialSeletor(caminho: string): {
  diretorio: string
  nomeSugerido?: string
} {
  const absoluto = caminhoAbsoluto(caminho)
  try {
    if (statSync(absoluto).isDirectory()) return { diretorio: absoluto }
    return { diretorio: dirname(absoluto), nomeSugerido: basename(absoluto) }
  } catch {
    if (extname(absoluto)) {
      return { diretorio: dirname(absoluto), nomeSugerido: basename(absoluto) }
    }
    return { diretorio: absoluto }
  }
}

function raizes(): string[] {
  if (process.platform !== 'win32') return ['/']
  const achadas: string[] = []
  for (let codigo = 65; codigo <= 90; codigo += 1) {
    const letra = String.fromCharCode(codigo)
    if (existsSync(`${letra}:\\`)) achadas.push(`${letra}:\\`)
  }
  return achadas.length > 0 ? achadas : ['C:\\']
}

function pastaEspecial(nome: 'documents' | 'downloads' | 'desktop'): string {
  try {
    return app.getPath(nome)
  } catch {
    const rotulo =
      nome === 'documents' ? 'Documents' : nome === 'downloads' ? 'Downloads' : 'Desktop'
    return join(homedir(), rotulo)
  }
}

/**
 * Lista um diretório para o seletor próprio (só metadados; o renderer não
 * toca o disco). Lança em caminho inexistente/não-pasta — a UI mostra o erro
 * e mantém a pasta atual. Pastas primeiro; teto de entradas com sinalização.
 */
export function listarDiretorioSeletor(caminho: string): ListagemSeletorArquivo {
  let alvo = caminhoAbsoluto(caminho)
  try {
    if (!statSync(alvo).isDirectory()) alvo = dirname(alvo)
  } catch {
    throw new Error(`Pasta não encontrada: ${alvo}`)
  }

  const entradas: EntradaSeletorArquivo[] = []
  for (const item of readdirSync(alvo, { withFileTypes: true })) {
    const completo = join(alvo, item.name)
    let tipo: EntradaSeletorArquivo['tipo'] = 'arquivo'
    let tamanho: number | undefined
    let modificadoEm: string | undefined
    try {
      const info = statSync(completo)
      tipo = info.isDirectory() ? 'pasta' : 'arquivo'
      if (tipo === 'arquivo') tamanho = info.size
      modificadoEm = info.mtime.toISOString()
    } catch {
      // Symlink quebrado ou sem permissão: lista como arquivo, sem tamanho.
    }
    entradas.push({ nome: item.name, tipo, tamanho, modificadoEm })
  }

  entradas.sort((a, b) => {
    if (a.tipo !== b.tipo) return a.tipo === 'pasta' ? -1 : 1
    return a.nome.localeCompare(b.nome, undefined, { sensitivity: 'base' })
  })

  const pai = dirname(alvo)
  return {
    diretorio: alvo,
    pai: pai === alvo ? null : pai,
    entradas: entradas.slice(0, LIMITE_ENTRADAS),
    inicio: homedir(),
    documentos: pastaEspecial('documents'),
    downloads: pastaEspecial('downloads'),
    areaTrabalho: pastaEspecial('desktop'),
    raizes: raizes(),
    truncado: entradas.length > LIMITE_ENTRADAS ? true : undefined
  }
}

/** O caminho existe (arquivo ou pasta)? Usado no aviso de sobrescrever. */
export function caminhoExisteSeletor(caminho: string): boolean {
  return existsSync(caminhoAbsoluto(caminho))
}

/**
 * Cria uma pasta dentro do diretório atual do seletor (botão "Nova pasta" do
 * salvar). Nome é um único segmento; já existente é erro. Devolve o caminho
 * completo para a UI navegar para dentro dela.
 */
export function criarPastaSeletor(diretorio: string, nome: string): string {
  const limpo = (nome ?? '').trim()
  if (
    !limpo ||
    limpo === '.' ||
    limpo === '..' ||
    /[/\\:*?"<>|\u0000]/.test(limpo)
  ) {
    throw new Error(tSeletor('filePicker.invalidFolderName'))
  }
  const destino = join(caminhoAbsoluto(diretorio), limpo)
  if (existsSync(destino)) {
    throw new Error(tSeletor('filePicker.folderExists'))
  }
  mkdirSync(destino)
  return destino
}

const pendentes = new Map<string, (caminho: string | null) => void>()
let registrado = false
let contador = 0

/**
 * Pede o seletor próprio ao renderer da janela e devolve o caminho escolhido
 * (ou `null` ao cancelar/fechar). O renderer monta `ProvedorSeletorArquivo`.
 */
export function pedirSeletorArquivo(
  janela: BrowserWindow,
  pedido: Omit<PedidoSeletorArquivo, 'id'>
): Promise<string | null> {
  // Um pedido novo nunca fica preso atrás de um anterior sem resposta (a
  // trava dos wrappers liberaria só na resposta): cancela os pendentes.
  for (const resolver of [...pendentes.values()]) resolver(null)
  try {
    if (janela.isMinimized()) janela.restore()
    janela.show()
    janela.focus()
  } catch {
    // Janela destruída no meio: o send abaixo cai no concluir(null).
  }
  if (!registrado) {
    registrado = true
    ipcMain.handle(
      'seletorArquivo:responder',
      (_evento, id: string, caminho: string | null) => {
        const resolver = pendentes.get(id)
        if (!resolver) return
        pendentes.delete(id)
        resolver(caminho || null)
      }
    )
  }

  contador += 1
  const id = `seletor-${Date.now()}-${contador}`
  return new Promise<string | null>((resolver) => {
    const concluir = (caminho: string | null): void => {
      pendentes.delete(id)
      janela.removeListener('closed', aoFechar)
      resolver(caminho)
    }
    const aoFechar = (): void => concluir(null)
    pendentes.set(id, concluir)
    janela.once('closed', aoFechar)
    try {
      janela.webContents.send('seletorArquivo:pedir', { ...pedido, id })
    } catch {
      concluir(null)
    }
  })
}
