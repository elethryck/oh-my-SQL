import { escape, escapeId } from 'mysql2'
import { mascararSql } from '../../shared/sql.ts'
import type { EstiloInsercao, TipoObjeto } from '../../shared/tipos'

export function identificador(nome: string): string {
  return escapeId(nome)
}

export function qualificado(banco: string, objeto?: string): string {
  const base = identificador(banco)
  return objeto ? `${base}.${identificador(objeto)}` : base
}

const VERBO_DROP: Record<TipoObjeto, string> = {
  tabela: 'TABLE',
  view: 'VIEW',
  procedimento: 'PROCEDURE',
  funcao: 'FUNCTION',
  trigger: 'TRIGGER',
  evento: 'EVENT'
}

export function dropIfExists(
  tipo: TipoObjeto,
  banco: string | null,
  nome: string
): string {
  const alvo = banco ? qualificado(banco, nome) : identificador(nome)
  return `DROP ${VERBO_DROP[tipo]} IF EXISTS ${alvo};\n`
}

export function semPontoFinal(sql: string): string {
  return sql.trim().replace(/;+\s*$/, '')
}

/**
 * Remove `DEFINER = usuario@host` (e `SQL SECURITY DEFINER`) do cabeçalho de
 * CREATEs de view/rotina/trigger/evento. Aceita backticks, aspas, CURRENT_USER
 * e o formato sem aspas. Só mexe no cabeçalho para não tocar no corpo.
 */
export function removerDefiner(sql: string): string {
  // Mascara strings/comentários e identificadores entre crases só para achar
  // a palavra que fecha o cabeçalho (VIEW, PROCEDURE, FUNCTION, TRIGGER, EVENT).
  const mascarado = mascararSql(sql).replace(
    /`(?:[^`]|``)*`/g,
    (trecho) => ' '.repeat(trecho.length)
  )
  const palavra = /\b(?:VIEW|PROCEDURE|FUNCTION|TRIGGER|EVENT)\b/i.exec(mascarado)
  const fim = palavra ? palavra.index : sql.length
  const cabecalho = sql
    .slice(0, fim)
    .replace(
      /(?:DEFINER\s*=\s*CURRENT_USER(?:\s*\(\s*\))?|DEFINER\s*=\s*(?:`(?:[^`]|``)*`|'[^']*'|"[^"]*"|[^\s@]+)\s*@\s*(?:`(?:[^`]|``)*`|'[^']*'|"[^"]*"|[^\s;]+))\s*/gi,
      ''
    )
    .replace(/\bSQL\s+SECURITY\s+DEFINER\b\s*/gi, '')
  return cabecalho + sql.slice(fim)
}

/**
 * Remove o qualificador do próprio banco (`banco`.`tabela` → `tabela`) das
 * definições do dump, fora de strings e comentários. Necessário para que o
 * arquivo possa ser restaurado em qualquer banco.
 */
export function removerQualificadorBanco(texto: string, banco: string): string {
  const alvo = banco.toLowerCase()
  const mascarado = mascararSql(texto)
  const padrao =
    /(`(?:``|[^`])+`|[A-Za-z_][A-Za-z0-9_$]*)\s*\.\s*(`(?:``|[^`])+`|[A-Za-z_][A-Za-z0-9_$]*)/g

  let saida = ''
  let cursor = 0
  let achado: RegExpExecArray | null
  while ((achado = padrao.exec(mascarado)) !== null) {
    const anterior = achado.index > 0 ? mascarado[achado.index - 1] : ''
    if (anterior === '@' || /[A-Za-z0-9_$`.]/.test(anterior)) continue
    const bruto = (achado[1] ?? '').trim()
    const nome = bruto.startsWith('`')
      ? bruto.slice(1, -1).replace(/``/g, '`')
      : bruto
    if (nome.toLowerCase() !== alvo) continue
    saida += texto.slice(cursor, achado.index)
    saida += achado[2]
    cursor = achado.index + achado[0].length
  }
  return cursor > 0 ? saida + texto.slice(cursor) : texto
}

export function valorSql(valor: unknown, blobHex: boolean): string {
  if (valor === null || valor === undefined) return 'NULL'

  if (Buffer.isBuffer(valor)) {
    const hex = valor.toString('hex')
    return blobHex ? `0x${hex}` : `X'${hex}'`
  }

  if (typeof valor === 'boolean') return valor ? '1' : '0'
  if (typeof valor === 'bigint') return valor.toString()

  if (valor instanceof Date) {
    return `'${valor.toISOString().slice(0, 19).replace('T', ' ')}'`
  }

  // Caminho rápido: texto sem caracteres que exijam escape é só cercar de
  // aspas — o escape() do mysql2 roda regex por valor e domina o custo em
  // tabelas largas.
  if (typeof valor === 'string' && !/[\0\n\r\\'\u001a"]/.test(valor)) {
    return `'${valor}'`
  }

  return escape(valor as string | number)
}

export function cabecalhoInsert(tabela: string, colunas: string[]): string {
  return `INSERT INTO ${tabela} (${colunas.map(identificador).join(', ')}) VALUES`
}

export function insertLinha(tabela: string, colunas: string[], valores: string[]): string {
  return `${cabecalhoInsert(tabela, colunas)} (${valores.join(', ')});\n`
}

export function insertBulk(
  tabela: string,
  colunas: string[],
  linhas: string[],
  cabecalho = true
): string {
  if (linhas.length === 0) return ''
  const inicio = cabecalho ? `${cabecalhoInsert(tabela, colunas)}\n` : ''
  return `${inicio}(${linhas.join('),\n(')});\n`
}

/** Gera o script de INSERTs a partir de linhas já carregadas (export da grade). */
export function insertsDeLinhas(
  tabela: string,
  colunas: string[],
  linhas: unknown[][],
  estilo: EstiloInsercao,
  blobHex = false
): string {
  if (linhas.length === 0) return ''

  const formatadas = linhas.map((linha) =>
    linha.map((valor) => valorSql(valor, blobHex))
  )

  if (estilo === 'linha') {
    return formatadas
      .map((valores) => insertLinha(tabela, colunas, valores))
      .join('')
  }

  const partes: string[] = []
  for (let inicio = 0; inicio < formatadas.length; inicio += 500) {
    partes.push(insertBulk(tabela, colunas, formatadas.slice(inicio, inicio + 500).map((v) => v.join(', '))))
  }
  return partes.join('')
}

/** Bloco com DELIMITER para rotinas, triggers e eventos. */
export function comDelimiter(sql: string): string {
  const corpo = semPontoFinal(sql)
  return `DELIMITER $$\n${corpo}$$\nDELIMITER ;\n`
}
