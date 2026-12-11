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
  host?: string
  porta?: number
  ssh?: {
    host?: string
    porta?: number
    jump?: { host?: string; porta?: number }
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
