/**
 * Lógica pura das abas salvas por conexão: monta o snapshot a partir das abas
 * abertas e saneia o que veio do disco/backup. Sem I/O — o arquivo é tratado
 * em `src/main/abas-conexao.ts`.
 */
import type { AbaSalva, AbasConexaoSalvas } from './tipos'

/** Forma mínima de uma aba aberta que entra no snapshot. */
export interface AbaParaSalvar {
  tipo: string
  titulo: string
  sql: string
  banco?: string
  bancoFixo?: boolean
  tabela?: string
  arquivo?: string
  favoritoId?: string
  id?: string
}

/**
 * Monta o snapshot das abas de uma conexão. A aba de histórico é de sessão e
 * nunca entra. Sem nenhuma aba aproveitável, devolve null (nada para guardar).
 */
export function montarAbasSalvas(
  abas: AbaParaSalvar[],
  bancoSelecionado: string | null,
  abaAtivaId: string | null | undefined
): Omit<AbasConexaoSalvas, 'salvoEm'> | null {
  const aproveitadas = abas.filter(
    (aba): aba is AbaParaSalvar & { tipo: 'consulta' | 'dados' } =>
      aba.tipo === 'consulta' || aba.tipo === 'dados'
  )
  if (aproveitadas.length === 0) return null

  const indiceAtiva = Math.max(
    0,
    abas.findIndex(
      (aba) => aba.id !== undefined && aba.id === abaAtivaId && aba.tipo !== 'historico'
    )
  )
  // O índice salvo conta só as abas aproveitadas.
  const ativasAntes = abas
    .slice(0, indiceAtiva)
    .filter((aba) => aba.tipo === 'consulta' || aba.tipo === 'dados').length

  return {
    bancoSelecionado,
    abaAtiva: Math.min(ativasAntes, aproveitadas.length - 1),
    abas: aproveitadas.map((aba) => ({
      tipo: aba.tipo,
      titulo: aba.titulo,
      sql: aba.sql,
      banco: aba.banco,
      bancoFixo: aba.bancoFixo,
      tabela: aba.tabela,
      arquivo: aba.arquivo,
      favoritoId: aba.favoritoId
    }))
  }
}

function texto(valor: unknown): string | undefined {
  return typeof valor === 'string' && valor.length > 0 ? valor : undefined
}

function sanearAba(valor: unknown): AbaSalva | null {
  if (!valor || typeof valor !== 'object') return null
  const aba = valor as Record<string, unknown>
  if (aba.tipo !== 'consulta' && aba.tipo !== 'dados') return null
  if (typeof aba.sql !== 'string') return null
  return {
    tipo: aba.tipo,
    titulo: typeof aba.titulo === 'string' && aba.titulo ? aba.titulo : 'Query 1',
    sql: aba.sql,
    banco: texto(aba.banco),
    bancoFixo: aba.bancoFixo === true ? true : undefined,
    tabela: texto(aba.tabela),
    arquivo: texto(aba.arquivo),
    favoritoId: texto(aba.favoritoId)
  }
}

function sanearEntrada(valor: unknown): AbasConexaoSalvas | null {
  if (!valor || typeof valor !== 'object') return null
  const entrada = valor as Record<string, unknown>
  if (!Array.isArray(entrada.abas)) return null
  const abas = entrada.abas
    .map(sanearAba)
    .filter((aba): aba is AbaSalva => aba !== null)
  if (abas.length === 0) return null
  const indice = typeof entrada.abaAtiva === 'number' ? Math.trunc(entrada.abaAtiva) : 0
  return {
    bancoSelecionado:
      typeof entrada.bancoSelecionado === 'string' ? entrada.bancoSelecionado : null,
    abaAtiva: Math.min(Math.max(0, indice), abas.length - 1),
    abas,
    salvoEm: typeof entrada.salvoEm === 'string' ? entrada.salvoEm : ''
  }
}

/**
 * Saneia o conteúdo bruto de `abas-conexao.json` (ou do backup): aceita o
 * arquivo inteiro ou só o mapa `porPerfil`. Entradas inválidas são puladas.
 */
export function sanearAbasConexao(
  valor: unknown
): Record<string, AbasConexaoSalvas> {
  if (!valor || typeof valor !== 'object') return {}
  const bruto = valor as Record<string, unknown>
  const mapa =
    bruto.porPerfil && typeof bruto.porPerfil === 'object'
      ? (bruto.porPerfil as Record<string, unknown>)
      : bruto.versao === 1
        ? {}
        : bruto

  const saida: Record<string, AbasConexaoSalvas> = {}
  for (const [perfilId, entrada] of Object.entries(mapa)) {
    if (!perfilId) continue
    const saneada = sanearEntrada(entrada)
    if (saneada) saida[perfilId] = saneada
  }
  return saida
}

/** Saneia um snapshot recebido do renderer antes de gravar. */
export function sanearSnapshot(
  valor: unknown
): Omit<AbasConexaoSalvas, 'salvoEm'> | null {
  const saneado = sanearEntrada(valor)
  if (!saneado) return null
  const { salvoEm: _salvoEm, ...resto } = saneado
  return resto
}
