import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Verificação de chave de host SSH no formato do `known_hosts` do OpenSSH.
 * Funções puras: a leitura/gravação do arquivo e o diálogo ficam no main.
 */

export type ResultadoChaveHost = 'match' | 'mismatch' | 'unknown'

export interface EntradaKnownHosts {
  /** `@revoked`/`@cert-authority` ou `null`. */
  marcador: 'revoked' | 'cert-authority' | null
  padroes: string[]
  tipo: string
  chave: Buffer
  linha: string
}

/** Tipo da chave a partir do blob SSH (`uint32` + string). */
export function tipoDaChave(blob: Buffer): string {
  if (blob.length < 4) return ''
  const tamanho = blob.readUInt32BE(0)
  if (tamanho <= 0 || 4 + tamanho > blob.length) return ''
  return blob.subarray(4, 4 + tamanho).toString('ascii')
}

/** Fingerprint no formato do OpenSSH: `SHA256:...` (base64 sem padding). */
export function fingerprintSha256(blob: Buffer): string {
  return `SHA256:${createHash('sha256')
    .update(blob)
    .digest('base64')
    .replace(/=+$/, '')}`
}

/** `host` para a porta 22, `[host]:porta` nas demais (formato do known_hosts). */
export function alvoKnownHosts(host: string, porta: number): string {
  const nome = host.trim().toLowerCase()
  return Number(porta) === 22 ? nome : `[${nome}]:${Number(porta)}`
}

function globParaRegex(padrao: string): RegExp {
  const escapado = padrao
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.')
  return new RegExp(`^${escapado}$`, 'i')
}

function decodificarHash(padrao: string): { salt: Buffer; hash: Buffer } | null {
  const partes = padrao.split('|')
  // |1|salt-base64|hash-base64
  if (partes.length !== 4 || partes[0] !== '' || partes[1] !== '1') return null
  try {
    const salt = Buffer.from(partes[2], 'base64')
    const hash = Buffer.from(partes[3], 'base64')
    if (salt.length === 0 || hash.length === 0) return null
    return { salt, hash }
  } catch {
    return null
  }
}

/** `true` quando o padrão (já sem `!`) casa com o host/porta. */
export function padraoCombina(
  padrao: string,
  host: string,
  porta: number
): boolean {
  const alvo = alvoKnownHosts(host, porta)
  const hash = decodificarHash(padrao)
  if (hash) {
    const calculado = createHmac('sha1', hash.salt).update(alvo).digest()
    return (
      calculado.length === hash.hash.length &&
      timingSafeEqual(calculado, hash.hash)
    )
  }
  return globParaRegex(padrao).test(alvo)
}

export function parsearKnownHosts(texto: string): EntradaKnownHosts[] {
  const entradas: EntradaKnownHosts[] = []

  for (const linha of texto.split(/\r?\n/)) {
    const limpa = linha.trim()
    if (!limpa || limpa.startsWith('#')) continue

    const partes = limpa.split(/\s+/)
    let indice = 0
    let marcador: EntradaKnownHosts['marcador'] = null
    if (partes[0]?.startsWith('@')) {
      if (partes[0] === '@revoked') marcador = 'revoked'
      else if (partes[0] === '@cert-authority') marcador = 'cert-authority'
      else continue
      indice = 1
    }

    const padroes = (partes[indice] ?? '').split(',').filter(Boolean)
    const tipo = partes[indice + 1] ?? ''
    const chaveBase64 = partes[indice + 2] ?? ''
    if (padroes.length === 0 || !tipo || !chaveBase64) continue

    let chave: Buffer
    try {
      chave = Buffer.from(chaveBase64, 'base64')
    } catch {
      continue
    }
    if (chave.length === 0) continue

    entradas.push({ marcador, padroes, tipo, chave, linha: limpa })
  }

  return entradas
}

/** A entrada se aplica ao host/porta (respeitando `!` de negação). */
export function entradaAplica(
  entrada: EntradaKnownHosts,
  host: string,
  porta: number
): boolean {
  let positivo = false
  for (const padrao of entrada.padroes) {
    if (padrao.startsWith('!')) {
      if (padraoCombina(padrao.slice(1), host, porta)) return false
      continue
    }
    if (padraoCombina(padrao, host, porta)) positivo = true
  }
  return positivo
}

/**
 * Compara a chave apresentada pelo servidor com as entradas conhecidas:
 * - `match`: mesma chave já registrada;
 * - `mismatch`: o host já tem outra chave (possível troca/MITM) ou a chave
 *   está marcada como `@revoked`;
 * - `unknown`: host sem registro (cabe ao usuário decidir).
 */
export function verificarChaveHost(
  entradas: EntradaKnownHosts[],
  host: string,
  porta: number,
  blob: Buffer
): ResultadoChaveHost {
  let conhecido = false

  for (const entrada of entradas) {
    // Certificados de host (`@cert-authority`) não são comparados: a chave
    // apresentada não é a do CA. Ficam fora da decisão.
    if (entrada.marcador === 'cert-authority') continue
    if (!entradaAplica(entrada, host, porta)) continue

    const igual =
      entrada.chave.length === blob.length &&
      timingSafeEqual(entrada.chave, blob)

    if (entrada.marcador === 'revoked') {
      if (igual) return 'mismatch'
      continue
    }

    if (igual) return 'match'
    conhecido = true
  }

  return conhecido ? 'mismatch' : 'unknown'
}

/** Linha para acrescentar ao `known_hosts` quando o usuário confia no host. */
export function linhaKnownHosts(
  host: string,
  porta: number,
  blob: Buffer
): string {
  return `${alvoKnownHosts(host, porta)} ${tipoDaChave(blob)} ${blob.toString(
    'base64'
  )}`
}
