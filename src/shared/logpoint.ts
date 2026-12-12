/**
 * Substitui `{variavel}` numa mensagem de logpoint pelo valor atual do
 * snapshot. Variáveis ausentes mantêm o placeholder para o usuário perceber o
 * erro de digitação; `NULL` vira o texto `NULL`.
 */
export function interpolarLogpoint(
  mensagem: string,
  variaveis: Record<string, string | null> | null
): string {
  if (!variaveis || !mensagem.includes('{')) return mensagem
  return mensagem.replace(/\{\s*([A-Za-z0-9_$]+)\s*\}/g, (original, nome: string) => {
    if (!Object.prototype.hasOwnProperty.call(variaveis, nome)) return original
    const valor = variaveis[nome]
    return valor === null ? 'NULL' : valor
  })
}
