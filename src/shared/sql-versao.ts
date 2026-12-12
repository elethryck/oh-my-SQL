/**
 * O mysql2 falha no ENFILEIRAMENTO (a consulta nunca sai do cliente) com
 * esta mensagem quando a conexão já está fechada — por isso é seguro
 * repetir a consulta numa conexão nova, mesmo DML.
 */
export function ehConexaoFechada(erro: unknown): boolean {
  if (!erro) return false
  const mensagem = erro instanceof Error ? erro.message : String(erro)
  return /connection is in closed state/i.test(mensagem)
}

/** SIGNAL/RESIGNAL e GET DIAGNOSTICS existem a partir do MySQL 5.6/MariaDB 10. */
export function suportaSignal(versao: string): boolean {
  const limpa = versao.replace(/^5\.5\.5-/, '')
  const encontrado = /(\d+)\.(\d+)\.(\d+)/.exec(limpa)
  if (!encontrado) return false

  const maior = Number(encontrado[1])
  const menor = Number(encontrado[2])
  return maior > 5 || (maior === 5 && menor >= 6)
}
