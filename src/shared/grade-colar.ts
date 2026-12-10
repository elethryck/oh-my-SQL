/**
 * Converte o texto da área de transferência (TSV, como o Excel/LibreOffice e a
 * própria grade exportam) em linhas e colunas para colar na grade.
 */
export function dividirColar(texto: string): string[][] {
  const normalizado = texto.replace(/\r\n?/g, '\n')
  const semFinal = normalizado.replace(/\n+$/, '')

  if (!semFinal) return []

  return semFinal.split('\n').map((linha) => linha.split('\t'))
}
