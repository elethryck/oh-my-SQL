import type { ChaveI18n, ParametrosTraducao } from '@shared/i18n'
import type { ProgressoDump } from '@shared/tipos'

export type Traduzir = (
  chave: ChaveI18n,
  parametros?: ParametrosTraducao
) => string

/** Duração curta e legível: `45s`, `12 min`, `1 h 20 min`. */
export function formatarDuracao(segundos: number): string {
  const total = Math.max(0, Math.round(segundos))
  if (total < 60) return `${total}s`
  const minutos = Math.floor(total / 60)
  if (minutos < 60) return `${minutos} min`
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  return resto > 0 ? `${horas} h ${resto} min` : `${horas} h`
}

/**
 * Tempo restante de dump/cópia: por linhas quando há estimativa (modo com
 * dados) e por objetos no modo só estrutura. A taxa vem do tempo decorrido
 * real, então a primeira leitura chega cedo (0,6 s) — cópias rápidas também
 * mostram o ETA antes de terminar.
 */
export function tempoRestante(
  iniciadoEm: number | null,
  progresso: ProgressoDump | null,
  t: Traduzir
): string | null {
  if (!iniciadoEm || !progresso) return null
  const decorrido = (Date.now() - iniciadoEm) / 1000
  if (decorrido < 0.6) return null

  const totalLinhas = progresso.linhasTotal ?? 0
  const feitas = progresso.linhas ?? 0
  if (totalLinhas > 0 && feitas > 0) {
    if (feitas >= totalLinhas) return null
    const restante = ((totalLinhas - feitas) / feitas) * decorrido
    return restante < 60
      ? t('dump.etaLessThanMinute')
      : t('dump.eta', { tempo: formatarDuracao(restante) })
  }

  const totalObjetos = progresso.total ?? 0
  const indice = progresso.indice ?? 0
  if (totalObjetos > 0 && indice > 0 && indice < totalObjetos) {
    const restante = ((totalObjetos - indice) / indice) * decorrido
    return restante < 60
      ? t('dump.etaLessThanMinute')
      : t('dump.eta', { tempo: formatarDuracao(restante) })
  }
  return null
}

/** Linhas copiadas/exportadas no formato “N de ~total” (ou só “N linhas”). */
export function textoLinhas(
  feitas: number,
  total: number,
  t: Traduzir
): string | null {
  if (feitas <= 0) return null
  return total > feitas
    ? t('dump.rowsOf', {
        n: feitas.toLocaleString(),
        total: total.toLocaleString()
      })
    : t('dump.rowsProgress', { n: feitas.toLocaleString() })
}
