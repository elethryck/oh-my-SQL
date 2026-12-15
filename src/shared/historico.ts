import type { HistoricoOperacao } from './tipos'

/**
 * Lógica pura do histórico persistente: saneamento do arquivo em disco e
 * limites (quantidade por perfil e tamanho por texto). O I/O fica em
 * `main/historico.ts`.
 */

export const LIMITE_HISTORICO = 500

/** Retenção máxima: entradas além disto são descartadas ao carregar/anexar. */
export const RETENCAO_HISTORICO_MS = 7 * 24 * 60 * 60 * 1000

function dentroDaRetecao(item: HistoricoOperacao, agora: number): boolean {
  return Date.parse(item.em) >= agora - RETENCAO_HISTORICO_MS
}

/** Teto por texto guardado (SQL, erro, comando); o resto vira marcação. */
const MAX_TEXTO = 20_000

function texto(valor: unknown, maximo = MAX_TEXTO): string | undefined {
  if (typeof valor !== 'string') return undefined
  return valor.length > maximo ? `${valor.slice(0, maximo)}…` : valor
}

function numero(valor: unknown): number | undefined {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : undefined
}

function textos(valor: unknown): string[] | undefined {
  if (!Array.isArray(valor)) return undefined
  const itens = valor
    .filter((item): item is string => typeof item === 'string')
    .map((item) => texto(item) ?? item)
  return itens.length > 0 ? itens : undefined
}

/** Uma entrada do disco vira operação válida ou é descartada. */
export function sanearHistoricoItem(bruto: unknown): HistoricoOperacao | null {
  if (!bruto || typeof bruto !== 'object') return null
  const item = bruto as Record<string, unknown>

  if (typeof item.id !== 'string' || item.id.length === 0) return null
  if (typeof item.em !== 'string' || Number.isNaN(Date.parse(item.em))) return null
  if (item.origem !== 'editor' && item.origem !== 'edicao') return null
  if (typeof item.sucesso !== 'boolean') return null

  const sql = texto(item.sql)
  if (sql === undefined) return null

  return {
    id: item.id,
    em: item.em,
    origem: item.origem,
    banco: texto(item.banco, 200),
    sql,
    sucesso: item.sucesso,
    tempoMs: numero(item.tempoMs),
    linhas: numero(item.linhas) ?? null,
    erro: texto(item.erro),
    aviso: texto(item.aviso),
    avisos: textos(item.avisos),
    comandos: textos(item.comandos)
  }
}

/** Mapa perfil → operações (mais recente primeiro), saneado e limitado. */
export function sanearHistorico(
  bruto: unknown
): Record<string, HistoricoOperacao[]> {
  const raiz = (bruto ?? {}) as { porPerfil?: unknown }
  const mapa = (raiz.porPerfil ?? {}) as Record<string, unknown>
  if (!mapa || typeof mapa !== 'object') return {}

  const saida: Record<string, HistoricoOperacao[]> = {}
  for (const [perfilId, lista] of Object.entries(mapa)) {
    if (!Array.isArray(lista)) continue
    const agora = Date.now()
    const itens = lista
      .map(sanearHistoricoItem)
      .filter((item): item is HistoricoOperacao => item !== null)
      .filter((item) => dentroDaRetecao(item, agora))
      .slice(0, LIMITE_HISTORICO)
    if (itens.length > 0) saida[perfilId] = itens
  }
  return saida
}

/** Insere no topo (mais recente primeiro) respeitando o teto por perfil. */
export function inserirHistorico(
  lista: HistoricoOperacao[],
  item: HistoricoOperacao,
  agora: number = Date.now()
): HistoricoOperacao[] {
  return [item, ...lista.filter((atual) => dentroDaRetecao(atual, agora))].slice(
    0,
    LIMITE_HISTORICO
  )
}
