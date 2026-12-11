/** SIGNAL/RESIGNAL e GET DIAGNOSTICS existem a partir do MySQL 5.6/MariaDB 10. */
export function suportaSignal(versao: string): boolean {
  const limpa = versao.replace(/^5\.5\.5-/, '')
  const encontrado = /(\d+)\.(\d+)\.(\d+)/.exec(limpa)
  if (!encontrado) return false

  const maior = Number(encontrado[1])
  const menor = Number(encontrado[2])
  return maior > 5 || (maior === 5 && menor >= 6)
}
