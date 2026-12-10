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
