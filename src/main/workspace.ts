import { app } from 'electron'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { WorkspaceCarregado, WorkspaceSalvo } from '../shared/tipos'

function arquivo(): string {
  return join(app.getPath('userData'), 'workspace.json')
}

function marcador(): string {
  return join(app.getPath('userData'), 'sessao-ativa')
}

/*
 * A gravação do workspace é assíncrona e serializada. O renderer manda o
 * snapshot a cada execução de SQL; se o app travar/cair, o arquivo já está no
 * disco sem ter bloqueado a interface.
 */
let fila: Promise<void> = Promise.resolve()
let ultimoConteudo: string | null = null
let fechamentoAbrupto = false

async function escrever(conteudo: string): Promise<void> {
  const caminho = arquivo()
  const temporario = `${caminho}.${process.pid}.tmp`

  await mkdir(dirname(caminho), { recursive: true })
  await writeFile(temporario, conteudo, 'utf8')
  await rename(temporario, caminho)
}

export function salvarWorkspace(estado: WorkspaceSalvo): void {
  try {
    ultimoConteudo = JSON.stringify(estado, null, 2)
    const conteudo = ultimoConteudo

    fila = fila
      .catch(() => undefined)
      .then(() => escrever(conteudo))
      .catch((erro) => {
        console.error('Falha ao salvar o workspace:', erro)
      })
  } catch (erro) {
    console.error('Falha ao serializar o workspace:', erro)
  }
}

/**
 * Grava o último snapshot de forma síncrona, para o encerramento normal não
 * perder a última execução. É pequeno e roda uma única vez.
 */
export function gravarAgora(): void {
  if (!ultimoConteudo) return

  try {
    const caminho = arquivo()
    mkdirSync(dirname(caminho), { recursive: true })
    writeFileSync(caminho, ultimoConteudo, 'utf8')
  } catch (erro) {
    console.error('Falha ao gravar o workspace no encerramento:', erro)
  }
}

/** Grava o snapshot recebido na hora, sem passar pela fila assíncrona. */
export function gravarWorkspaceAgora(estado: WorkspaceSalvo): void {
  try {
    const conteudo = JSON.stringify(estado, null, 2)
    ultimoConteudo = conteudo

    const caminho = arquivo()
    mkdirSync(dirname(caminho), { recursive: true })
    writeFileSync(caminho, conteudo, 'utf8')
  } catch (erro) {
    console.error('Falha ao gravar o workspace imediatamente:', erro)
  }
}

export function limparWorkspace(): void {
  ultimoConteudo = null
  rmSync(arquivo(), { force: true })
}

function ler(): WorkspaceSalvo | null {
  try {
    const caminho = arquivo()
    if (!existsSync(caminho)) return null

    const bruto = JSON.parse(readFileSync(caminho, 'utf8')) as WorkspaceSalvo
    if (bruto?.versao !== 1 || !Array.isArray(bruto.conexoes)) return null

    return bruto
  } catch (erro) {
    console.error('Falha ao ler o workspace:', erro)
    return null
  }
}

export function carregarWorkspace(): WorkspaceCarregado {
  return { workspace: ler(), fechamentoAbrupto }
}

/**
 * Marca a sessão como aberta. Se o marcador da execução anterior ainda existir,
 * o app foi fechado abruptamente (queda de energia, travamento, kill).
 */
export function iniciarSessao(): void {
  try {
    fechamentoAbrupto = existsSync(marcador())

    if (fechamentoAbrupto) {
      console.warn('A sessão anterior não foi encerrada normalmente; restaurando.')
    }

    writeFileSync(marcador(), new Date().toISOString(), 'utf8')
  } catch (erro) {
    console.error('Falha ao marcar a sessão:', erro)
  }
}

export function encerrarSessao(): void {
  try {
    rmSync(marcador(), { force: true })
  } catch (erro) {
    console.error('Falha ao limpar o marcador da sessão:', erro)
  }
}
