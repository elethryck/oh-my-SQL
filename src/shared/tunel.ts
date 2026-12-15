/** Padrões da porta exposta pelo túnel SSH (o "cabo" para outros programas). */
export const TUNEL_HOST_PADRAO = '0.0.0.0'
export const TUNEL_PORTA_PADRAO = 13306

export interface OpcoesTunel {
  host: string
  porta: number
}

/**
 * Normaliza o endereço/porta salvos no perfil. Ausente ou inválido cai nos
 * padrões `0.0.0.0:13306`; a validação de bind em si fica com o processo
 * principal, que devolve o erro do sistema (porta ocupada, IP inexistente).
 */
export function opcoesTunel(ssh?: {
  exposicaoHost?: string
  exposicaoPorta?: number
}): OpcoesTunel {
  const host = (ssh?.exposicaoHost ?? '').trim() || TUNEL_HOST_PADRAO
  const numero = Number(ssh?.exposicaoPorta)
  const porta =
    Number.isInteger(numero) && numero >= 1 && numero <= 65535
      ? numero
      : TUNEL_PORTA_PADRAO

  return { host, porta }
}

import type { EncaminhamentoSsh } from './tipos'

function portaValida(valor: unknown, permitirZero = false): number | null {
  const numero = Number(valor)
  const minimo = permitirZero ? 0 : 1
  return Number.isInteger(numero) && numero >= minimo && numero <= 65535 ? numero : null
}

/**
 * Saneia a lista vinda do disco/formulário: descarta entrada sem destino ou
 * com porta fora do possível e completa hosts/portas com os padrões do tipo
 * (`-L` escuta em 127.0.0.1 na porta padrão de exposição; `-R` aceita 0).
 */
export function normalizarEncaminhamentos(
  lista: unknown
): EncaminhamentoSsh[] {
  if (!Array.isArray(lista)) return []
  const itens: EncaminhamentoSsh[] = []
  lista.forEach((bruto, indice) => {
    if (!bruto || typeof bruto !== 'object') return
    const item = bruto as Partial<EncaminhamentoSsh>
    const tipo = item.tipo === 'R' ? 'R' : 'L'
    const destinoPorta = portaValida(item.destinoPorta)
    const escutaPorta = portaValida(item.escutaPorta, tipo === 'R')
    const destinoHost = typeof item.destinoHost === 'string' ? item.destinoHost.trim() : ''
    if (destinoPorta === null || escutaPorta === null || !destinoHost) return
    itens.push({
      id: typeof item.id === 'string' && item.id ? item.id : `enc-${indice + 1}`,
      tipo,
      escutaHost:
        typeof item.escutaHost === 'string' && item.escutaHost.trim()
          ? item.escutaHost.trim()
          : tipo === 'L'
            ? '127.0.0.1'
            : '127.0.0.1',
      escutaPorta,
      destinoHost,
      destinoPorta
    })
  })
  return itens
}

/**
 * Encaminhamentos efetivos do perfil: a lista pré-cadastrada quando existe
 * (mesmo vazia — o usuário limpou tudo); sem lista, sintetiza o `-L` legado
 * do `exporAoConectar` único apontando para o banco.
 */
export function resolverEncaminhamentos(
  ssh:
    | {
        exporAoConectar?: boolean
        exposicaoHost?: string
        exposicaoPorta?: number
        encaminhamentos?: EncaminhamentoSsh[]
      }
    | undefined,
  destinoBanco: { host: string; porta: number }
): EncaminhamentoSsh[] {
  if (ssh?.encaminhamentos !== undefined) {
    return normalizarEncaminhamentos(ssh.encaminhamentos)
  }
  if (!ssh?.exporAoConectar) return []
  const exposto = opcoesTunel(ssh)
  return [
    {
      id: '__exposicao__',
      tipo: 'L',
      escutaHost: exposto.host,
      escutaPorta: exposto.porta,
      destinoHost: destinoBanco.host,
      destinoPorta: destinoBanco.porta
    }
  ]
}
