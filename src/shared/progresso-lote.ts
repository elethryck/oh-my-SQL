import type { ProgressoLoteAba, ProgressoLoteConsulta } from './tipos.ts'

/** Mantém só as últimas instruções concluídas no estado da UI. */
export const MAX_ITENS_PROGRESSO_LOTE = 200

/**
 * Aplica um evento de progresso do lote ao estado da aba. Inícios substituem a
 * instrução atual; fins guardam a duração (vinda do main ou medida localmente
 * como fallback) e atualizam as contagens. Um novo `execucaoId` (ou um novo
 * índice 0) reinicia o histórico.
 */
export function aplicarEventoProgressoLote(
  atual: ProgressoLoteAba | undefined,
  evento: ProgressoLoteConsulta,
  agora: number
): ProgressoLoteAba {
  const mesmoLote =
    atual !== undefined &&
    (evento.execucaoId === undefined ||
      atual.execucaoId === evento.execucaoId) &&
    !(evento.etapa === 'inicio' && evento.indice === 0)

  const base: ProgressoLoteAba = mesmoLote
    ? atual
    : {
        execucaoId: evento.execucaoId,
        total: evento.total,
        executadas: 0,
        sucessos: 0,
        falhas: 0,
        itens: [],
        itensOcultos: 0,
        tempoTotalBaseMs: evento.tempoTotalMs,
        tempoTotalMedidoEm: agora
      }

  const progresso: ProgressoLoteAba = {
    ...base,
    execucaoId: evento.execucaoId ?? base.execucaoId,
    total: evento.total,
    executadas: evento.executadas,
    sucessos: evento.sucessos,
    falhas: evento.falhas,
    tempoTotalBaseMs: evento.tempoTotalMs,
    tempoTotalMedidoEm: agora
  }

  if (evento.etapa === 'inicio') {
    return {
      ...progresso,
      atual: {
        indice: evento.indice,
        declaracao: evento.declaracao,
        iniciadoEm: agora
      }
    }
  }

  const duracaoMs =
    evento.duracaoMs ??
    (base.atual && base.atual.indice === evento.indice
      ? Math.max(0, Math.round(agora - base.atual.iniciadoEm))
      : 0)

  let itens = base.itens
  if (!itens.some((item) => item.indice === evento.indice)) {
    itens = [
      ...itens,
      {
        indice: evento.indice,
        declaracao: evento.declaracao,
        sucesso: evento.sucesso === true,
        duracaoMs: Math.max(0, Math.round(duracaoMs))
      }
    ].slice(-MAX_ITENS_PROGRESSO_LOTE)
  }

  return {
    ...progresso,
    atual: undefined,
    itens,
    itensOcultos: Math.max(0, evento.executadas - itens.length)
  }
}

/** Tempo total decorrido desde o último evento do main (para o relógio ao vivo). */
export function tempoTotalAtualProgressoLote(
  progresso: ProgressoLoteAba,
  agora: number
): number {
  return Math.max(
    0,
    progresso.tempoTotalBaseMs + Math.max(0, agora - progresso.tempoTotalMedidoEm)
  )
}

/** Duração curta e legível para os tempos do lote (ms → s → m:ss → h:mm:ss). */
export function formatarDuracaoLote(ms: number): string {
  const valor = Number.isFinite(ms) ? Math.max(0, ms) : 0
  if (valor < 60_000) {
    return `${(valor / 1000).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    })} s`
  }
  const totalSegundos = Math.floor(valor / 1000)
  const minutos = Math.floor(totalSegundos / 60)
  const segundos = totalSegundos % 60
  if (minutos < 60) {
    return `${minutos}:${String(segundos).padStart(2, '0')}`
  }
  const horas = Math.floor(minutos / 60)
  return `${horas}:${String(minutos % 60).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`
}
