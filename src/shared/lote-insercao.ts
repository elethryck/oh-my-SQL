/**
 * Dimensionamento de lotes de `INSERT` para cópia/transferência de dados.
 *
 * O lote precisa crescer o suficiente para não pagar um RTT por linha, mas
 * nunca ultrapassar o `max_allowed_packet` do servidor: quando o pacote passa
 * do limite, o MySQL/MariaDB **encerra a conexão** com
 * "Packets larger than max_allowed_packet are not allowed" — no meio de uma
 * cópia isso derrubava a sessão usada como destino.
 */

/**
 * Aproxima quantos bytes o valor ocupa no pacote do `INSERT` **depois** da
 * serialização do driver — o que importa para o `max_allowed_packet`:
 * Buffer vai como hex (`_binary'...'`, ~2× o tamanho), texto vai em utf8mb4
 * (até 3 bytes por caractere) e pode dobrar com escapes.
 */
export function tamanhoAproximado(valor: unknown): number {
  if (valor === null || valor === undefined) return 4 // "NULL"
  if (Buffer.isBuffer(valor)) return valor.length * 2 + 24
  if (typeof valor === 'string') return valor.length * 4 + 16
  if (typeof valor === 'number') return 12
  if (typeof valor === 'bigint') return 20
  if (typeof valor === 'boolean') return 5
  if (valor instanceof Date) return 28
  if (typeof valor === 'object') {
    try {
      return JSON.stringify(valor).length + 16
    } catch {
      return 64
    }
  }
  return 16
}

/** Soma o tamanho aproximado de uma linha (array de valores). */
export function tamanhoLinha(valores: readonly unknown[]): number {
  let total = 2 // parênteses
  for (const valor of valores) total += tamanhoAproximado(valor) + 2 // vírgula
  return total
}

/**
 * Limite de bytes por lote a partir do `max_allowed_packet` do servidor.
 * Fica bem abaixo do teto (o protocolo ainda soma o comando e o cabeçalho) e
 * não cresce sem controle em servidores configurados com 1 GB.
 */
export function limiteDoLote(maxAllowedPacket: number): number {
  const teto = 16 * 1024 * 1024
  const piso = 64 * 1024
  const setenta = Math.floor(Number(maxAllowedPacket) * 0.7)
  if (!Number.isFinite(setenta) || setenta <= 0) return 4 * 1024 * 1024
  return Math.max(piso, Math.min(teto, setenta))
}

/** `true` quando acrescentar mais uma linha estouraria o lote. */
export function loteEstourou(
  bytesAtuais: number,
  bytesNovos: number,
  limite: number
): boolean {
  return bytesAtuais > 0 && bytesAtuais + bytesNovos > limite
}
