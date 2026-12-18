import type { ProcessoLista, TipoKillProcesso } from './tipos.ts'

function campo(linha: Record<string, unknown>, ...nomes: string[]): unknown {
  for (const nome of nomes) {
    if (Object.prototype.hasOwnProperty.call(linha, nome)) return linha[nome]
  }
  const minusculas = new Map<string, unknown>()
  for (const [chave, valor] of Object.entries(linha)) {
    minusculas.set(chave.toLowerCase(), valor)
  }
  for (const nome of nomes) {
    const valor = minusculas.get(nome.toLowerCase())
    if (valor !== undefined) return valor
  }
  return undefined
}

function numero(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null
  const convertido = Number(valor)
  return Number.isFinite(convertido) ? convertido : null
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null
  const convertido = String(valor).trim()
  return convertido ? convertido : null
}

/** Normaliza as linhas de `SHOW FULL PROCESSLIST` (MySQL e MariaDB). */
export function lerProcessosLista(linhas: unknown): ProcessoLista[] {
  if (!Array.isArray(linhas)) return []
  const saida: ProcessoLista[] = []
  for (const item of linhas) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const linha = item as Record<string, unknown>
    const id = numero(campo(linha, 'Id', 'ID', 'id'))
    if (id === null) continue
    const progresso = numero(campo(linha, 'Progress', 'progress'))
    saida.push({
      id,
      usuario: texto(campo(linha, 'User', 'usuario')) ?? '',
      host: texto(campo(linha, 'Host', 'host')) ?? '',
      banco: texto(campo(linha, 'db', 'DB', 'Database', 'banco')),
      comando: texto(campo(linha, 'Command', 'comando')) ?? '',
      tempo: numero(campo(linha, 'Time', 'tempo')) ?? 0,
      estado: texto(campo(linha, 'State', 'estado')) ?? '',
      info: texto(campo(linha, 'Info', 'info')),
      progresso
    })
  }
  return saida
}

export function ehTipoKillProcesso(valor: unknown): valor is TipoKillProcesso {
  return valor === 'query' || valor === 'conexao'
}

/** Gera `KILL QUERY id` ou `KILL id`, validando o id numérico. */
export function sqlKillProcesso(
  tipo: TipoKillProcesso,
  id: number
): string {
  if (!ehTipoKillProcesso(tipo)) {
    throw new Error('processlist.errInvalidType')
  }
  const numeroId = Number(id)
  if (
    !Number.isSafeInteger(numeroId) ||
    numeroId <= 0 ||
    numeroId > 4294967295
  ) {
    throw new Error('processlist.errInvalidId')
  }
  return tipo === 'query' ? `KILL QUERY ${numeroId}` : `KILL ${numeroId}`
}

function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/** Filtro da lista por qualquer coluna, com opção de esconder conexões Sleep. */
export function filtrarProcessos(
  processos: ProcessoLista[],
  filtro: string,
  ocultarSleep: boolean
): ProcessoLista[] {
  const busca = normalizarBusca(filtro.trim())
  return processos.filter((processo) => {
    if (
      ocultarSleep &&
      processo.comando.toLowerCase() === 'sleep'
    ) {
      return false
    }
    if (!busca) return true
    const texto = [
      String(processo.id),
      processo.usuario,
      processo.host,
      processo.banco ?? '',
      processo.comando,
      String(processo.tempo),
      processo.estado,
      processo.info ?? ''
    ].join(' ')
    return normalizarBusca(texto).includes(busca)
  })
}
