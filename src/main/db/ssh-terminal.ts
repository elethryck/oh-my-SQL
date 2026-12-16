import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import type { EncaminhamentoAtivo, SshConfig } from '../../shared/tipos'
import { montarComandoSshTerminal } from '../../shared/tunel'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'

interface CandidatoTerminal {
  comando: string
  modo: 'flag-e' | 'dashdash' | 'direto' | 'start'
}

function existeNoPath(nome: string): boolean {
  if (nome.includes('/')) return existsSync(nome)
  return (process.env.PATH ?? '')
    .split(delimiter)
    .some((dir) => dir && existsSync(join(dir, nome)))
}

function candidatosLinux(): CandidatoTerminal[] {
  const lista: CandidatoTerminal[] = []
  const envTerm = process.env.TERMINAL?.trim()
  if (envTerm) lista.push({ comando: envTerm, modo: 'flag-e' })
  lista.push(
    { comando: 'x-terminal-emulator', modo: 'flag-e' },
    { comando: 'gnome-terminal', modo: 'dashdash' },
    { comando: 'kgx', modo: 'dashdash' },
    { comando: 'ptyxis', modo: 'dashdash' },
    { comando: 'konsole', modo: 'flag-e' },
    { comando: 'xfce4-terminal', modo: 'flag-e' },
    { comando: 'kitty', modo: 'flag-e' },
    { comando: 'alacritty', modo: 'flag-e' },
    { comando: 'wezterm', modo: 'start' },
    { comando: 'foot', modo: 'direto' },
    { comando: 'xterm', modo: 'flag-e' },
    { comando: 'st', modo: 'direto' }
  )
  return lista.filter((candidato) => existeNoPath(candidato.comando))
}

function argsDoCandidato(candidato: CandidatoTerminal, argvSsh: string[]): string[] {
  switch (candidato.modo) {
    case 'flag-e':
      return ['-e', ...argvSsh]
    case 'dashdash':
      return ['--', ...argvSsh]
    case 'start':
      return ['start', '--', ...argvSsh]
    default:
      return argvSsh
  }
}

/** Spawna destacado; resolve o processo no evento `spawn`, null se falhar. */
function tentarAbrir(comando: string, args: string[]): Promise<ChildProcess | null> {
  return new Promise((resolve) => {
    let filho: ChildProcess
    try {
      filho = spawn(comando, args, { detached: true, stdio: 'ignore' })
    } catch {
      resolve(null)
      return
    }
    const falhar = (): void => resolve(null)
    filho.once('error', falhar)
    filho.once('spawn', () => {
      filho.removeListener('error', falhar)
      filho.on('error', () => undefined)
      filho.unref?.()
      resolve(filho)
    })
  })
}

function escreverChaveTemporaria(conteudo: string): string {
  const caminho = join(tmpdir(), `oh-my-sql-ssh-${randomUUID()}.key`)
  writeFileSync(caminho, conteudo, { mode: 0o600 })
  return caminho
}

/**
 * Abre o emulador de terminal do sistema já rodando o `ssh` da conexão
 * (salto via `-J` e chave temporária quando o perfil usa chave). Os
 * encaminhamentos NÃO vão para o terminal: eles já estão ativos no app —
 * aqui o terminal é para comandar no servidor. A senha nunca é embutida:
 * perfil por senha apenas conecta — o terminal pergunta interativamente.
 */
export async function abrirTerminalSsh(
  ssh: SshConfig,
  encaminhamentos: EncaminhamentoAtivo[]
): Promise<void> {
  const temporarios: string[] = []
  const principal =
    ssh.autenticacao === 'chave' && ssh.chave?.trim()
      ? escreverChaveTemporaria(ssh.chave)
      : undefined
  if (principal) temporarios.push(principal)
  const salto =
    ssh.jump?.autenticacao === 'chave' && ssh.jump.chave?.trim()
      ? escreverChaveTemporaria(ssh.jump.chave)
      : undefined
  if (salto) temporarios.push(salto)

  const limpar = (): void => {
    for (const caminho of temporarios) {
      try {
        unlinkSync(caminho)
      } catch {
        // Já removido ou tmpdir temporário.
      }
    }
  }

  const comandoMontado = montarComandoSshTerminal(ssh, encaminhamentos, {
    principal,
    salto
  })

  try {
    if (process.platform === 'linux') {
      for (const candidato of candidatosLinux()) {
        const filho = await tentarAbrir(
          candidato.comando,
          argsDoCandidato(candidato, comandoMontado.argv)
        )
        if (filho) {
          filho.once('close', limpar)
          return
        }
      }
    } else if (process.platform === 'win32') {
      const wt = await tentarAbrir('wt.exe', comandoMontado.argv)
      if (wt) {
        // O wt.exe sai rápido após delegar à janela: segura as chaves até
        // o ssh da nova aba conseguir lê-las.
        setTimeout(limpar, 30_000).unref?.()
        return
      }
      const ps = await tentarAbrir('powershell.exe', [
        '-NoExit',
        '-Command',
        comandoMontado.exibicao
      ])
      if (ps) {
        ps.once('close', limpar)
        return
      }
    } else if (process.platform === 'darwin') {
      const escapado = comandoMontado.exibicao
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
      const filho = await tentarAbrir('/usr/bin/osascript', [
        '-e',
        `tell application "Terminal" to do script "${escapado}"`
      ])
      if (filho) {
        // O Terminal.app lê a chave de forma assíncrona: não apaga já.
        setTimeout(limpar, 30_000).unref?.()
        return
      }
    }
  } catch {
    limpar()
    throw new Error(traduzir(idiomaAtual(), 'error.sshTerminalNotFound'))
  }

  limpar()
  throw new Error(traduzir(idiomaAtual(), 'error.sshTerminalNotFound'))
}

/** O comando `ssh` equivalente (sem arquivos temporários), para copiar. */
export function comandoSshParaCopiar(
  ssh: SshConfig,
  encaminhamentos: EncaminhamentoAtivo[]
): string {
  return montarComandoSshTerminal(ssh, encaminhamentos).exibicao
}
