import { useEffect, useRef } from 'react'
import type {
  EstadoDebug,
  EventoTrace,
  ModuloDebugAdicionado
} from '@shared/tipos'
import { desembrulhar, mensagemDe } from './lib/api'

function finalizado(status: string | undefined): boolean {
  return status === 'done' || status === 'error' || status === 'cancelled'
}

/**
 * Igualdade do estado vindo do poll: pausado e parado, nada muda entre
 * ciclos — sem isto, cada poll de 150 ms re-renderizava a janela inteira.
 * Eventos novos e módulos novos sempre contam como mudança (tratados à
 * parte pelo chamador); resultados/avisos são append-only no servidor, então
 * comparar comprimentos basta.
 */
function estadoDebugIgual(anterior: EstadoDebug | null, novo: EstadoDebug): boolean {
  if (!anterior || anterior.sessaoId !== novo.sessaoId) return false
  if (
    anterior.status !== novo.status ||
    anterior.linhaAtual !== novo.linhaAtual ||
    anterior.instrucaoAtual !== novo.instrucaoAtual ||
    anterior.moduloAtual !== novo.moduloAtual ||
    anterior.frameAtual !== novo.frameAtual ||
    anterior.erro !== novo.erro ||
    anterior.erroCodigo !== novo.erroCodigo ||
    anterior.erroSqlState !== novo.erroSqlState ||
    anterior.erroRestauracao !== novo.erroRestauracao ||
    anterior.restaurada !== novo.restaurada
  ) {
    return false
  }
  if (
    anterior.frames.length !== novo.frames.length ||
    anterior.frames.some((frame, indice) => frame.id !== novo.frames[indice].id) ||
    anterior.resultados.length !== novo.resultados.length ||
    anterior.avisos.length !== novo.avisos.length ||
    anterior.dados.length !== novo.dados.length ||
    anterior.dados.some(
      (dado, indice) =>
        dado.hits !== novo.dados[indice].hits ||
        dado.habilitado !== novo.dados[indice].habilitado
    )
  ) {
    return false
  }
  const av = anterior.avaliacao
  const bv = novo.avaliacao
  if (
    (av?.id ?? null) !== (bv?.id ?? null) ||
    (av?.status ?? null) !== (bv?.status ?? null) ||
    (av?.resultado ?? null) !== (bv?.resultado ?? null) ||
    (av?.erro ?? null) !== (bv?.erro ?? null)
  ) {
    return false
  }
  return (
    JSON.stringify(anterior.parametrosFinais) ===
      JSON.stringify(novo.parametrosFinais) &&
    JSON.stringify(anterior.variaveis) === JSON.stringify(novo.variaveis)
  )
}

export interface CallbacksPollDebug {
  aoEventos: (eventos: EventoTrace[]) => void
  aoModulosNovos: (modulos: ModuloDebugAdicionado[]) => void
  aoEstado: (dados: EstadoDebug) => void
  aoFinalizado: (sessaoId: string) => void
  aoErro: (mensagem: string) => void
}

/**
 * Loop de estado da sessão de debug (150 ms, sem sobreposição). Mantém os
 * cursores de eventos/estado; `reiniciar` zera ambos ao iniciar uma sessão.
 * Os callbacks são lidos pela ref mais recente, então o chamador pode
 * passá-los como funções comuns sem recriar o loop.
 */
export function usePollDebug(
  sessaoId: string | null,
  callbacks: CallbacksPollDebug
): { reiniciar: () => void } {
  const callbacksRef = useRef(callbacks)
  callbacksRef.current = callbacks
  const ultimoEventoRef = useRef(0)
  const ultimoEstadoRef = useRef<EstadoDebug | null>(null)

  useEffect(() => {
    if (!sessaoId) return

    let ativo = true
    let timer = 0
    // Uma falha persistente (ex.: engine apagado) não vira uma mensagem por
    // poll: só avisa quando o texto muda.
    let ultimoErro = ''

    async function poll(): Promise<void> {
      try {
        const dados = await desembrulhar(
          window.ohMySql.debug.estado(sessaoId!, ultimoEventoRef.current)
        )
        if (!ativo) return
        const cb = callbacksRef.current

        if (dados.eventos.length > 0) {
          ultimoEventoRef.current = dados.eventos[dados.eventos.length - 1].id
          cb.aoEventos(dados.eventos)
        }
        if (dados.modulosNovos?.length) {
          cb.aoModulosNovos(dados.modulosNovos)
        }
        // Pausado e parado, o estado se repete a cada poll: sem mudança,
        // não re-renderiza a janela inteira. Eventos/módulos novos já
        // alimentaram seus próprios estados acima.
        if (
          dados.eventos.length > 0 ||
          (dados.modulosNovos?.length ?? 0) > 0 ||
          !estadoDebugIgual(ultimoEstadoRef.current, dados)
        ) {
          ultimoEstadoRef.current = dados
          cb.aoEstado(dados)
        }
        ultimoErro = ''
        if (finalizado(dados.status)) {
          cb.aoFinalizado(sessaoId!)
          return
        }
      } catch (falha) {
        const mensagem = mensagemDe(falha)
        if (ativo && mensagem !== ultimoErro) {
          ultimoErro = mensagem
          callbacksRef.current.aoErro(mensagem)
        }
      }
      if (ativo) timer = window.setTimeout(() => void poll(), 150)
    }

    void poll()
    return () => {
      ativo = false
      window.clearTimeout(timer)
    }
  }, [sessaoId])

  return {
    reiniciar: () => {
      ultimoEventoRef.current = 0
      ultimoEstadoRef.current = null
    }
  }
}
