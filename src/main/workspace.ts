import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { WorkspaceSalvo } from '../shared/tipos'

function arquivo(): string {
  return join(app.getPath('userData'), 'workspace.json')
}

export function salvarWorkspace(estado: WorkspaceSalvo): void {
  try {
    const caminho = arquivo()
    mkdirSync(dirname(caminho), { recursive: true })
    writeFileSync(caminho, JSON.stringify(estado, null, 2), 'utf8')
  } catch (erro) {
    console.error('Falha ao salvar o workspace:', erro)
  }
}

export function limparWorkspace(): void {
  rmSync(arquivo(), { force: true })
}

export function carregarWorkspace(): WorkspaceSalvo | null {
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
