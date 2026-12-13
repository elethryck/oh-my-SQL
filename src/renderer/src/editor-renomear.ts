// Caminho relativo com extensão: os testes rodam com o strip-types do
// Node, que não resolve o alias `@shared`.
import { mascararSql } from '../../shared/sql.ts'

/**
 * Renomear variável/parâmetro no editor.
 *
 * Escopo deliberadamente conservador: só identificadores **declarados na
 * própria aba** (`DECLARE` ou lista de parâmetros da rotina). Strings e
 * comentários são mascarados, então `'mValor'` literal e `-- mValor` não são
 * tocados. Renomear tabela/coluna/rotina exigiria varrer o esquema inteiro e
 * não é suportado aqui.
 */

export interface Identificador {
  nome: string
  inicio: number
  fim: number
}

export interface Renomeacao {
  nome: string
  ocorrencias: Array<{ inicio: number; fim: number }>
}

const IDENTIFICADOR = /^[A-Za-z_][A-Za-z0-9_$]*$/

export function nomeValido(nome: string): boolean {
  return IDENTIFICADOR.test(nome)
}

/** Identificador (sem crases) sob a posição; `null` fora de um. */
export function identificadorEm(
  texto: string,
  posicao: number
): Identificador | null {
  const mascarado = mascararSql(texto)
  const ehParte = (caractere: string | undefined): boolean =>
    caractere !== undefined && /[A-Za-z0-9_$]/.test(caractere)

  // Fora de código (string/comentário) a máscara tem espaço: não renomeia.
  if (mascarado[posicao] === ' ' && texto[posicao] !== ' ') return null

  let inicio = posicao
  while (inicio > 0 && ehParte(texto[inicio - 1])) inicio--
  let fim = posicao
  while (fim < texto.length && ehParte(texto[fim])) fim++
  if (inicio === fim) return null

  const nome = texto.slice(inicio, fim)
  if (!/^[A-Za-z_]/.test(nome)) return null
  // Garante que o trecho inteiro está em código (não é pedaço de string).
  if (mascarado.slice(inicio, fim).trim() !== nome) return null
  return { nome, inicio, fim }
}

/**
 * Nomes declarados na aba: variáveis de `DECLARE` (inclusive várias por
 * linha) e parâmetros da rotina. Usa o texto mascarado para não pegar
 * `DECLARE` dentro de comentário/string.
 */
export function declaracoes(texto: string): Set<string> {
  const mascarado = mascararSql(texto)
  const nomes = new Set<string>()

  const semCrases = (valor: string): string => valor.replace(/`/g, '')

  for (const achado of mascarado.matchAll(
    /\bDECLARE\s+((?:`[^`]+`|[A-Za-z_][A-Za-z0-9_$]*)(?:\s*,\s*(?:`[^`]+`|[A-Za-z_][A-Za-z0-9_$]*))*)/gi
  )) {
    for (const parte of achado[1].split(',')) {
      const nome = semCrases(parte.trim())
      if (nome) nomes.add(nome.toLowerCase())
    }
  }

  // Parâmetros: CREATE PROCEDURE/FUNCTION nome ( ... ) — só os nomes que vêm
  // antes do tipo, no primeiro grupo parentético.
  const cabecalho = mascarado.match(
    /\bCREATE\s+(?:DEFINER\s*=\s*\S+\s+)?(?:PROCEDURE|FUNCTION)\s+(?:`[^`]+`|[A-Za-z0-9_$.]+)\s*\(([^)]*)\)/i
  )
  if (cabecalho) {
    for (const parte of cabecalho[1].split(',')) {
      const primeiro = parte.trim().match(/^(?:IN|OUT|INOUT)\s+(.+)$/i)?.[1] ?? parte.trim()
      const nome = semCrases((primeiro.match(/^`[^`]+`|^[A-Za-z_][A-Za-z0-9_$]*/) ?? [''])[0])
      if (nome) nomes.add(nome.toLowerCase())
    }
  }

  return nomes
}

/** Todas as ocorrências do identificador em código (fora de string/comentário). */
export function ocorrencias(texto: string, nome: string): Renomeacao['ocorrencias'] {
  const mascarado = mascararSql(texto)
  const lista: Renomeacao['ocorrencias'] = []
  const alvo = nome.toLowerCase()

  for (let i = 0; i < mascarado.length; i++) {
    if (!/[A-Za-z_]/.test(mascarado[i])) continue
    let fim = i
    while (fim < mascarado.length && /[A-Za-z0-9_$]/.test(mascarado[fim])) fim++
    if (mascarado.slice(i, fim).toLowerCase() === alvo) {
      lista.push({ inicio: i, fim })
    }
    i = fim - 1
  }

  return lista
}
