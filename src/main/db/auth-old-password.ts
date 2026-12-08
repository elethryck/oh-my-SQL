import type { ConnectionOptions } from 'mysql2/promise'

type Par = [number, number]
type AuthPlugin = NonNullable<ConnectionOptions['authPlugins']>[string]

/**
 * Hash do protocolo de senha anterior ao MySQL 4.1 (`mysql_old_password`).
 * Porta fiel de `sql/password.c:hash_password`, usada pelo mysql2 apenas
 * quando o servidor pede esse plugin no auth switch.
 */
function hashPassword(entrada: string | Buffer): Buffer {
  const senha = typeof entrada === 'string' ? Buffer.from(entrada) : entrada
  let nr: Par = [0x5030, 0x5735]
  let nr2: Par = [0x1234, 0x5671]
  let add = 7

  for (const byte of senha) {
    if (byte === 32 || byte === 9) continue

    nr = xor32(
      nr,
      add32(
        mul32(add32(and32(nr, [0, 63]), [0, add]), [0, byte]),
        shl32(nr, 8)
      )
    )
    nr2 = add32(nr2, xor32(shl32(nr2, 8), nr))
    add += byte
  }

  const resultado = Buffer.alloc(8)
  escreverInt31(resultado, nr, 0)
  escreverInt31(resultado, nr2, 4)
  return resultado
}

function xor32(a: Par, b: Par): Par {
  return [a[0] ^ b[0], a[1] ^ b[1]]
}

function add32(a: Par, b: Par): Par {
  const w1 = a[1] + b[1]
  const w2 = a[0] + b[0] + ((w1 & 0xffff0000) >> 16)
  return [w2 & 0xffff, w1 & 0xffff]
}

function mul32(a: Par, b: Par): Par {
  const w1 = a[1] * b[1]
  const w2 =
    (((a[1] * b[1]) >> 16) & 0xffff) +
    ((a[0] * b[1]) & 0xffff) +
    ((a[1] * b[0]) & 0xffff)
  return [w2 & 0xffff, w1 & 0xffff]
}

function and32(a: Par, b: Par): Par {
  return [a[0] & b[0], a[1] & b[1]]
}

function shl32(a: Par, b: number): Par {
  const w1 = a[1] << b
  const w2 = (a[0] << b) | ((w1 & 0xffff0000) >> 16)
  return [w2 & 0xffff, w1 & 0xffff]
}

function escreverInt31(buffer: Buffer, numero: Par, deslocamento: number): void {
  buffer[deslocamento] = (numero[0] >> 8) & 0x7f
  buffer[deslocamento + 1] = numero[0] & 0xff
  buffer[deslocamento + 2] = (numero[1] >> 8) & 0xff
  buffer[deslocamento + 3] = numero[1] & 0xff
}

function lerInt32(buffer: Buffer, deslocamento: number): number {
  return (
    (buffer[deslocamento] << 24) +
    (buffer[deslocamento + 1] << 16) +
    (buffer[deslocamento + 2] << 8) +
    buffer[deslocamento + 3]
  )
}

/** Resposta de 8 bytes para o desafio do `mysql_old_password`. */
export function scramble323(mensagem: Buffer, senha: string): Buffer {
  if (!senha) return Buffer.alloc(0)

  const hashSenha = hashPassword(senha)
  const hashMensagem = hashPassword(mensagem.subarray(0, 8))
  let seed1 = lerInt32(hashSenha, 0) ^ lerInt32(hashMensagem, 0)
  let seed2 = lerInt32(hashSenha, 4) ^ lerInt32(hashMensagem, 4)
  const maximo = 0x3fffffff

  seed1 %= maximo
  seed2 %= maximo

  const resultado = Buffer.allocUnsafe(8)

  function aleatorio(): number {
    seed1 = (seed1 * 3 + seed2) % maximo
    seed2 = (seed1 + seed2 + 33) % maximo
    return seed1 / maximo
  }

  for (let i = 0; i < 8; i++) {
    resultado[i] = Math.floor(aleatorio() * 31) + 64
  }

  const extra = Math.floor(aleatorio() * 31)

  for (let i = 0; i < 8; i++) {
    resultado[i] ^= extra
  }

  return resultado
}

export const authOldPassword: AuthPlugin = ({ connection, command }) => {
  const contexto = command as unknown as {
    password?: string
    handshake?: {
      authPluginData1?: Buffer
      authPluginData2?: Buffer
    }
  }
  const senha = contexto.password || connection.config.password || ''
  const desafioOriginal =
    contexto.handshake?.authPluginData1 && contexto.handshake.authPluginData2
      ? Buffer.concat([
          contexto.handshake.authPluginData1,
          contexto.handshake.authPluginData2
        ])
      : null

  return (dados: Buffer) => {
    // Servidores antigos enviam o marcador 0xfe sem plugin/data; nesse caso o
    // desafio é o scramble do handshake inicial.
    const desafio = dados.length > 0 ? dados : desafioOriginal
    if (!desafio) return Buffer.alloc(0)

    const resposta = scramble323(desafio, senha)

    // No switch legado (MySQL 5.0/5.1) o cliente precisa responder os 8 bytes
    // do scramble seguidos de um terminador nulo — o servidor exige
    // SCRAMBLE_LENGTH_323 + 1 bytes e devolve "Bad handshake" caso contrário.
    return dados.length > 0 ? resposta : Buffer.concat([resposta, Buffer.from([0])])
  }
}
