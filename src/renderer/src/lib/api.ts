import type { Resposta } from '@shared/tipos'

/** Desembrulha a resposta do processo principal, transformando erro em exceção. */
export async function desembrulhar<T>(promessa: Promise<Resposta<T>>): Promise<T> {
  let resposta: Resposta<T>

  try {
    resposta = await promessa
  } catch (erro) {
    throw new Error(mensagemDe(erro))
  }

  if (!resposta.ok) throw new Error(resposta.erro)
  return resposta.dados
}

export function mensagemDe(erro: unknown): string {
  if (erro instanceof Error) return erro.message
  return String(erro)
}

export function formatarNumero(valor: number): string {
  return valor.toLocaleString('pt-BR')
}

export function formatarTempo(ms: number): string {
  if (ms < 1000) return `${ms} ms`
  return `${(ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} s`
}
