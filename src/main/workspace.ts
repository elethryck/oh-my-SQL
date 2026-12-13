import { app } from 'electron'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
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
// Coalescência: salvar em sequência rápida (várias execuções) mantém só o
// snapshot mais recente pendente, em vez de enfileirar uma escrita completa
// por chamada. `naFila` evita agendar drenagens duplicadas.
let pendente: string | null = null
let ultimoGravado: string | null = null
let naFila = false

async function escrever(conteudo: string): Promise<void> {
  const caminho = arquivo()
  const temporario = `${caminho}.${process.pid}.tmp`

  await mkdir(dirname(caminho), { recursive: true })
  await writeFile(temporario, conteudo, 'utf8')
  await rename(temporario, caminho)
}

function agendarGravacao(): void {
  if (naFila) return
  naFila = true

  fila = fila
    .catch(() => undefined)
    .then(async () => {
      naFila = false
      while (pendente !== null) {
        const conteudo = pendente
        pendente = null
        if (conteudo === ultimoGravado) continue
        await escrever(conteudo)
        ultimoGravado = conteudo
      }
    })
    .catch((erro) => {
      console.error('Falha ao salvar o workspace:', erro)
    })
}

/**
 * Um snapshot vazio pode ser legítimo (usuário fechou tudo) ou acidente
 * (reload/crash antes de restaurar). Neste segundo caso o arquivo em disco
 * tem conexões e precisa ser preservado — senão o workspace é perdido.
 */
function vazioSobrescreveriaConteudo(estado: WorkspaceSalvo): boolean {
  if ((estado?.conexoes?.length ?? 0) > 0) return false
  try {
    const atual = JSON.parse(readFileSync(arquivo(), 'utf8')) as
      | WorkspaceSalvo
      | null
    return (atual?.conexoes?.length ?? 0) > 0
  } catch {
    return false
  }
}

export function salvarWorkspace(estado: WorkspaceSalvo): void {
  try {
    if (vazioSobrescreveriaConteudo(estado)) return
    // Compacto: é o arquivo inteiro (todas as abas) a cada gravação.
    ultimoConteudo = JSON.stringify(estado)
    pendente = ultimoConteudo
    agendarGravacao()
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
    const temporario = `${caminho}.${process.pid}.tmp`
    mkdirSync(dirname(caminho), { recursive: true })
    // Atômico: um kill no meio da escrita deixava o JSON truncado e o app
    // "perdia" o workspace na abertura seguinte.
    writeFileSync(temporario, ultimoConteudo, 'utf8')
    renameSync(temporario, caminho)
    ultimoGravado = ultimoConteudo
    pendente = null
  } catch (erro) {
    console.error('Falha ao gravar o workspace no encerramento:', erro)
  }
}

/** Grava o snapshot recebido na hora, sem passar pela fila assíncrona. */
export function gravarWorkspaceAgora(estado: WorkspaceSalvo): void {
  try {
    const conteudo = JSON.stringify(estado)
    ultimoConteudo = conteudo
    ultimoGravado = conteudo
    pendente = null

    const caminho = arquivo()
    mkdirSync(dirname(caminho), { recursive: true })
    writeFileSync(caminho, conteudo, 'utf8')
  } catch (erro) {
    console.error('Falha ao gravar o workspace imediatamente:', erro)
  }
}

/**
 * Descarta o workspace: remove o arquivo e o marcador de sessão. A remoção é
 * enfileirada depois das gravações pendentes para uma escrita antiga não
 * recriar o arquivo depois do descarte. Depois disso, eventuais gravações da
 * sessão já limpa produzem um workspace vazio.
 */
export function limparWorkspace(): Promise<void> {
  ultimoConteudo = null
  pendente = null
  ultimoGravado = null
  fechamentoAbrupto = false

  try {
    rmSync(marcador(), { force: true })
  } catch {
    // O marcador pode não existir.
  }

  fila = fila
    .catch(() => undefined)
    .then(() => rm(arquivo(), { force: true }))
    .catch((erro) => {
      console.error('Falha ao descartar o workspace:', erro)
    })

  return fila
}

/**
 * JSON inválido (escrita interrompida em versão antiga) não pode simplesmente
 * virar "sem workspace": tenta o `.tmp` válido mais recente e, achando,
 * restaura o arquivo principal com ele.
 */
function recuperarDeTemporarios(): WorkspaceSalvo | null {
  let candidatos: Array<{ caminho: string; mtime: number }> = []
  try {
    const pasta = dirname(arquivo())
    candidatos = readdirSync(pasta)
      .filter((nome) => /^workspace\.json\.\d+\.tmp$/.test(nome))
      .map((nome) => {
        const caminho = join(pasta, nome)
        return { caminho, mtime: statSync(caminho).mtimeMs }
      })
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, 5)
  } catch {
    return null
  }

  for (const candidato of candidatos) {
    try {
      const conteudo = readFileSync(candidato.caminho, 'utf8')
      const dados = JSON.parse(conteudo) as WorkspaceSalvo
      if (!Array.isArray(dados?.conexoes)) continue
      if (dados.conexoes.length === 0) continue
      try {
        const temporario = `${arquivo()}.${process.pid}.tmp`
        writeFileSync(temporario, conteudo, 'utf8')
        renameSync(temporario, arquivo())
      } catch {
        // Recuperação em memória já basta para esta sessão.
      }
      console.warn(
        `Workspace recuperado de ${candidato.caminho} (arquivo principal estava inválido).`
      )
      return dados
    } catch {
      continue
    }
  }
  return null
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
    return recuperarDeTemporarios()
  }
}

/** Remove `.tmp` de gravações interrompidas (crash/queda de energia). */
function limparTemporarios(): void {
  try {
    const pasta = dirname(arquivo())
    const limite = Date.now() - 60 * 60 * 1000
    for (const nome of readdirSync(pasta)) {
      if (!/^workspace\.json\.\d+\.tmp$/.test(nome)) continue
      const caminho = join(pasta, nome)
      try {
        if (statSync(caminho).mtimeMs > limite) continue
        rmSync(caminho, { force: true })
      } catch {
        // Arquivo sumiu ou está em uso: ignora.
      }
    }
  } catch {
    // Pasta indisponível: a limpeza é apenas cosmética.
  }
}

export function carregarWorkspace(): WorkspaceCarregado {
  // Lê (e tenta recuperar) antes de limpar: a limpeza apaga `.tmp` antigos,
  // que são justamente os candidatos de recuperação.
  const workspace = ler()
  limparTemporarios()
  return { workspace, fechamentoAbrupto }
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
