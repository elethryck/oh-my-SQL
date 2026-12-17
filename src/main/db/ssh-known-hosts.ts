import { BrowserWindow } from 'electron'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { appendFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  alvoKnownHosts,
  entradaAplica,
  fingerprintSha256,
  linhaKnownHosts,
  parsearKnownHosts,
  tipoDaChave,
  verificarChaveHost,
  type EntradaKnownHosts
} from '../../shared/known-hosts'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'
import { janelaDoDialogo, perguntarMensagem } from '../mensagem-app'

function t(
  chave: Parameters<typeof traduzir>[1],
  parametros?: Parameters<typeof traduzir>[2]
): string {
  return traduzir(idiomaAtual(), chave, parametros)
}

/**
 * `~/.ssh/known_hosts` do usuário. O app não escreve em outro lugar: manter o
 * arquivo padrão significa que `ssh`, `git` e outros clientes veem a mesma
 * decisão de confiança.
 */
export function arquivoKnownHosts(): string {
  return join(homedir(), '.ssh', 'known_hosts')
}

let cache: { mtime: number; entradas: EntradaKnownHosts[] } | null = null

function lerEntradas(): EntradaKnownHosts[] {
  const caminho = arquivoKnownHosts()
  try {
    if (!existsSync(caminho)) {
      cache = { mtime: 0, entradas: [] }
      return []
    }
    const mtime = statSync(caminho).mtimeMs
    if (cache?.mtime === mtime) return cache.entradas
    const entradas = parsearKnownHosts(readFileSync(caminho, 'utf8'))
    cache = { mtime, entradas }
    return entradas
  } catch {
    return cache?.entradas ?? []
  }
}

/** Hosts aceitos apenas nesta execução (usuário escolheu "sem salvar"). */
const aceitosNaSessao = new Set<string>()

async function dialogar(opcoes: Electron.MessageBoxOptions): Promise<number> {
  return perguntarMensagem(janelaDoDialogo() ?? BrowserWindow.getFocusedWindow(), {
    tipo:
      opcoes.type === 'warning' || opcoes.type === 'error' || opcoes.type === 'info'
        ? opcoes.type
        : 'question',
    titulo: typeof opcoes.title === 'string' ? opcoes.title : undefined,
    mensagem: typeof opcoes.message === 'string' ? opcoes.message : '',
    detalhe: typeof opcoes.detail === 'string' ? opcoes.detail : undefined,
    botoes: (opcoes.buttons ?? []).map((rotulo) => ({
      rotulo: String(rotulo)
    })),
    padrao: opcoes.defaultId ?? opcoes.cancelId ?? 0,
    cancelar: opcoes.cancelId ?? opcoes.defaultId ?? 0
  })
}

/** Grava a chave no `known_hosts` (sem duplicar a mesma entrada). */
async function salvarNoKnownHosts(
  host: string,
  porta: number,
  blob: Buffer
): Promise<void> {
  const caminho = arquivoKnownHosts()
  await mkdir(join(homedir(), '.ssh'), { recursive: true, mode: 0o700 })
  const jaExiste = lerEntradas().some(
    (entrada) =>
      entrada.chave.equals(blob) && entradaAplica(entrada, host, porta)
  )
  if (jaExiste) return
  await appendFile(caminho, `${linhaKnownHosts(host, porta, blob)}\n`, 'utf8')
  cache = null
}

/**
 * Verifica a chave do host SSH. `true` libera a conexão; o diálogo decide nos
 * casos de host desconhecido e a troca de chave é sempre recusada.
 *
 * `OHMY_SSH_HOST_DECISION` (`accept-save`, `accept-session`, `reject`) pula os
 * diálogos — usado só pelos testes automatizados.
 */
export async function verificarChaveSsh(
  host: string,
  porta: number,
  blob: Buffer
): Promise<boolean> {
  const alvo = alvoKnownHosts(host, porta)
  const fingerprint = fingerprintSha256(blob)
  const marca = `${alvo} ${fingerprint}`
  if (aceitosNaSessao.has(marca)) return true

  const entradas = lerEntradas()
  const estado = verificarChaveHost(entradas, host, porta, blob)
  const decisao = process.env.OHMY_SSH_HOST_DECISION

  if (estado === 'match') return true

  if (estado === 'mismatch') {
    const conhecidas = entradas
      .filter(
        (entrada) =>
          entrada.marcador !== 'cert-authority' &&
          entradaAplica(entrada, host, porta)
      )
      .map((entrada) => fingerprintSha256(entrada.chave))
    const unicas = [...new Set(conhecidas)]

    if (decisao) return false

    await dialogar({
      type: 'error',
      title: t('ssh.hostChangedTitle'),
      message: t('ssh.hostChanged', { host: alvo }),
      detail: [
        `${t('ssh.fingerprintPresented')}: ${fingerprint}`,
        unicas.length > 0
          ? `${t('ssh.fingerprintKnown')}: ${unicas.join(', ')}`
          : '',
        '',
        t('ssh.hostChangedHint')
      ]
        .filter(Boolean)
        .join('\n'),
      buttons: [t('form.ok')],
      defaultId: 0,
      noLink: true
    })
    return false
  }

  // Desconhecido: no teste a decisão vem do ambiente; na interface, do diálogo.
  if (decisao === 'accept-save') {
    await salvarNoKnownHosts(host, porta, blob).catch(() => undefined)
    return true
  }
  if (decisao === 'accept-session') {
    aceitosNaSessao.add(marca)
    return true
  }
  if (decisao) return false

  const resposta = await dialogar({
    type: 'question',
    title: t('ssh.hostUnknownTitle'),
    message: t('ssh.hostUnknown', { host: alvo }),
    detail: [
      `${t('ssh.keyType')}: ${tipoDaChave(blob) || '—'}`,
      `${t('ssh.fingerprint')}: ${fingerprint}`,
      '',
      t('ssh.hostUnknownHint')
    ].join('\n'),
    buttons: [t('ssh.trustAndSave'), t('ssh.trustSession'), t('form.cancel')],
    defaultId: 2,
    cancelId: 2,
    noLink: true
  })

  if (resposta === 0) {
    try {
      await salvarNoKnownHosts(host, porta, blob)
      return true
    } catch {
      // Sem permissão para gravar: aceita só nesta sessão, sem perder a conexão.
      aceitosNaSessao.add(marca)
      return true
    }
  }

  if (resposta === 1) {
    aceitosNaSessao.add(marca)
    return true
  }

  return false
}
