import { app } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gravarAtomico } from './fs-atomico'
import { sanearAbasConexao, sanearSnapshot } from '../shared/abas-conexao'
import type { AbasConexaoSalvas, ArquivoAbasConexao } from '../shared/tipos'

/*
 * Abas salvas por conexão (`abas-conexao.json`), separadas do workspace: o
 * usuário pede explicitamente (menu da aba de conexão ou ao fechar com
 * alterações) e elas voltam quando o perfil é aberto de novo — mesmo com o
 * workspace descartado/desativado. Escrita atômica e serializada.
 */

function arquivo(): string {
  return join(app.getPath('userData'), 'abas-conexao.json')
}

let cache: Record<string, AbasConexaoSalvas> | null = null
let fila: Promise<void> = Promise.resolve()

function lerTodas(): Record<string, AbasConexaoSalvas> {
  if (cache) return cache
  try {
    cache = existsSync(arquivo())
      ? sanearAbasConexao(JSON.parse(readFileSync(arquivo(), 'utf8')))
      : {}
  } catch (erro) {
    console.error('Falha ao ler as abas da conexão:', erro)
    cache = {}
  }
  return cache
}

async function gravar(): Promise<void> {
  const dados: ArquivoAbasConexao = { versao: 1, porPerfil: lerTodas() }
  await gravarAtomico(arquivo(), JSON.stringify(dados))
}

/** Serializa as escritas: salvar/limpar em sequência não se atropelam. */
function enfileirar(acao: () => void): Promise<void> {
  fila = fila
    .catch(() => undefined)
    .then(async () => {
      acao()
      await gravar()
    })
    .catch((erro) => {
      console.error('Falha ao gravar as abas da conexão:', erro)
    })
  return fila
}

export function obterAbasConexao(perfilId: string): AbasConexaoSalvas | null {
  return lerTodas()[perfilId] ?? null
}

export async function salvarAbasConexao(
  perfilId: string,
  dados: Omit<AbasConexaoSalvas, 'salvoEm'>
): Promise<AbasConexaoSalvas> {
  const saneado = sanearSnapshot(dados)
  if (!saneado) throw new Error('Não há abas para salvar nesta conexão.')

  const entrada: AbasConexaoSalvas = { ...saneado, salvoEm: new Date().toISOString() }
  await enfileirar(() => {
    if (saneado.abas.length === 0) {
      delete lerTodas()[perfilId]
    } else {
      lerTodas()[perfilId] = entrada
    }
  })
  return entrada
}

/** Esquece o snapshot do perfil; as abas abertas não são afetadas. */
export async function limparAbasConexao(perfilId: string): Promise<void> {
  if (!(perfilId in lerTodas())) return
  await enfileirar(() => {
    delete lerTodas()[perfilId]
  })
}

/** Mapa perfilId → data da gravação, para a UI marcar as abas com snapshot. */
export function resumoAbasConexao(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(lerTodas()).map(([perfilId, entrada]) => [perfilId, entrada.salvoEm])
  )
}

/** Substitui o arquivo inteiro (importação de backup). */
export async function substituirAbasConexao(
  porPerfil: Record<string, AbasConexaoSalvas>
): Promise<void> {
  const saneado = sanearAbasConexao(porPerfil)
  await enfileirar(() => {
    cache = saneado
  })
}

export function lerAbasConexaoParaBackup(): ArquivoAbasConexao {
  return { versao: 1, porPerfil: lerTodas() }
}
