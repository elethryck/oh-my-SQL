import type { Connection } from 'mysql2/promise'

export const INTERVALO_KEEPALIVE_MAX_MS = 60_000
export const INTERVALO_KEEPALIVE_MIN_MS = 250

/**
 * Intervalo de ping para uma sessão MySQL não ser fechada por inatividade
 * (`wait_timeout`). Fica na metade do timeout informado pelo servidor,
 * limitado entre 250 ms e 60 s; sem timeout conhecido usa 60 s.
 */
export function intervaloKeepAliveMs(
  esperaSegundos: number | null | undefined
): number {
  const segundos = Number(esperaSegundos)
  if (!Number.isFinite(segundos) || segundos <= 0) {
    return INTERVALO_KEEPALIVE_MAX_MS
  }
  return Math.max(
    INTERVALO_KEEPALIVE_MIN_MS,
    Math.min(INTERVALO_KEEPALIVE_MAX_MS, Math.floor(segundos * 500))
  )
}

type ConexaoKeepAlive = Pick<Connection, 'ping' | 'once' | 'removeListener'>

/**
 * Envia COM_PING periodicamente na conexão para mantê-la viva (inclusive
 * através de túnel SSH). Não envia outro ping enquanto um ainda está em fila.
 */
export function iniciarKeepAlive(
  conexao: ConexaoKeepAlive,
  esperaSegundos?: number | null,
  aoParar?: () => void
): () => void {
  let parado = false
  let pingando = false
  let temporizador: ReturnType<typeof setInterval> | null = null

  const parar = (): void => {
    if (parado) return
    parado = true
    if (temporizador) clearInterval(temporizador)
    temporizador = null
    conexao.removeListener('end', parar)
    conexao.removeListener('error', parar)
    aoParar?.()
  }

  temporizador = setInterval(() => {
    if (parado || pingando) return
    pingando = true
    conexao.ping().then(
      () => {
        pingando = false
      },
      () => {
        pingando = false
        parar()
      }
    )
  }, intervaloKeepAliveMs(esperaSegundos))
  temporizador.unref?.()

  conexao.once('end', parar)
  conexao.once('error', parar)
  return parar
}

/** Lê o `wait_timeout` efetivo da sessão para dimensionar o keepalive. */
export async function lerWaitTimeoutSegundos(
  conexao: Pick<Connection, 'query'>
): Promise<number | null> {
  try {
    const resultado = (await conexao.query(
      'SELECT @@session.wait_timeout AS espera'
    )) as unknown as [Array<{ espera?: unknown }>, unknown]
    const valor = Number(resultado[0]?.[0]?.espera)
    return Number.isFinite(valor) ? valor : null
  } catch {
    return null
  }
}
