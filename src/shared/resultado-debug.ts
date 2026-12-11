import type { ResultadoDebug } from './tipos'

function celulaCsv(valor: string): string {
  if (/[;"\r\n]/.test(valor)) {
    return `"${valor.replace(/"/g, '""')}"`
  }
  return valor
}

export function resultadoParaTsv(resultado: ResultadoDebug): string {
  return [
    resultado.colunas.join('\t'),
    ...resultado.linhas.map((linha) => linha.join('\t'))
  ].join('\r\n')
}

export function resultadoParaCsv(resultado: ResultadoDebug): string {
  return `\uFEFF${[
    resultado.colunas.map(celulaCsv).join(';'),
    ...resultado.linhas.map((linha) => linha.map(celulaCsv).join(';'))
  ].join('\r\n')}`
}

export function resultadoParaJson(resultado: ResultadoDebug): string {
  return JSON.stringify(resultado, null, 2)
}
