/** Hosts que não precisam do aviso de debug remoto. */
export function hostLocal(host: string | undefined): boolean {
  const valor = (host ?? '').trim().toLowerCase()
  return (
    valor === '' ||
    valor === 'localhost' ||
    valor === '127.0.0.1' ||
    valor === '::1' ||
    valor.startsWith('/')
  )
}

interface HostsDebug {
  id?: string
  producao?: boolean
  host?: string
  porta?: number
  ssh?: {
    host?: string
    porta?: number
    jump?: { host?: string; porta?: number }
  }
}

export interface AvaliacaoGuardaDebug {
  precisa: boolean
  chave: string
  remotos: string[]
  producao: boolean
}

/**
 * O aviso de debug dispara para servidor remoto **ou** conexão marcada como
 * produção (mesmo loopback): o debug roda em janela separada, sem a faixa
 * de alerta nem o gate de destrutivas do editor — é a rede de segurança
 * para produção não marcada e o reforço explícito na marcada. A decisão é
 * lembrada uma vez por servidor (ou por perfil, se local) na sessão.
 */
export function avaliarGuardaDebug(
  perfil: HostsDebug | null | undefined,
  confirmados: ReadonlySet<string>
): AvaliacaoGuardaDebug {
  if (!perfil) return { precisa: false, chave: '', remotos: [], producao: false }

  const remotos = hostsRemotosDebug(perfil)
  const producao = perfil.producao === true
  const chave =
    remotos.length > 0 ? remotos.join('|') : producao ? `producao:${perfil.id ?? ''}` : ''

  return {
    precisa: (remotos.length > 0 || producao) && !confirmados.has(chave),
    chave,
    remotos,
    producao
  }
}

/**
 * Endpoints remotos de uma conexão (banco, SSH e jump). O debug executa no
 * banco; qualquer salto remoto justifica o aviso de produção.
 */
export function hostsRemotosDebug(perfil: HostsDebug): string[] {
  const remotos: string[] = []

  const adicionar = (host?: string, porta?: number): void => {
    if (!host || hostLocal(host)) return
    const limpo = host.trim()
    remotos.push(porta ? `${limpo}:${porta}` : limpo)
  }

  adicionar(perfil.host, perfil.porta)
  adicionar(perfil.ssh?.host, perfil.ssh?.porta)
  adicionar(perfil.ssh?.jump?.host, perfil.ssh?.jump?.porta)

  return [...new Set(remotos)]
}
