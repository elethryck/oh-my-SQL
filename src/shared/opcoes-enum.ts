import { separarValoresEnum } from './designer-tipo.ts'

export interface OpcoesEnumSet {
  tipo: 'enum' | 'set'
  opcoes: string[]
}

/**
 * Extrai os valores declarados de um `COLUMN_TYPE` ENUM/SET
 * (`enum('ativo','inativo')`). Respeita aspas (inclusive `''`), escapes com
 * barra e parênteses dentro dos valores — `separarTipo` pararia no primeiro
 * `)`. Retorna null para outros tipos ou tipos malformados.
 */
export function analisarTipoOpcoes(tipo: string): OpcoesEnumSet | null {
  const texto = (tipo ?? '').trim()
  const achado = /^(enum|set)\s*\(/i.exec(texto)
  if (!achado) return null

  const inicio = texto.indexOf('(') + 1
  let i = inicio
  let dentroDeAspas = false

  while (i < texto.length) {
    const caractere = texto[i]
    if (dentroDeAspas) {
      if (caractere === '\\' && i + 1 < texto.length) {
        i += 2
        continue
      }
      if (caractere === "'") {
        if (texto[i + 1] === "'") {
          i += 2
          continue
        }
        dentroDeAspas = false
      }
      i += 1
      continue
    }
    if (caractere === "'") {
      dentroDeAspas = true
      i += 1
      continue
    }
    if (caractere === ')') break
    i += 1
  }

  if (i >= texto.length) return null

  return {
    tipo: achado[1].toLowerCase() as 'enum' | 'set',
    opcoes: separarValoresEnum(texto.slice(inicio, i))
  }
}

/** Valores atuais de um SET (o MySQL devolve membros separados por vírgula). */
export function valorSetParaLista(
  valor: string | number | null | undefined
): string[] {
  if (valor === null || valor === undefined || valor === '') return []
  return String(valor)
    .split(',')
    .filter((item) => item !== '')
}

/**
 * Alterna um membro do SET mantendo a ordem de declaração da coluna. Membros
 * desconhecidos que já estivessem no valor são preservados no fim.
 */
export function alternarOpcaoSet(
  valorAtual: string,
  opcao: string,
  opcoes: string[]
): string {
  const atuais = valorSetParaLista(valorAtual)
  const selecionados = new Set(atuais)
  if (selecionados.has(opcao)) selecionados.delete(opcao)
  else selecionados.add(opcao)

  const resultado = opcoes.filter((item) => selecionados.has(item))
  for (const atual of atuais) {
    if (!opcoes.includes(atual) && selecionados.has(atual)) {
      resultado.push(atual)
    }
  }
  return resultado.join(',')
}
