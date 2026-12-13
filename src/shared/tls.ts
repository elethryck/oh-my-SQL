import type { Perfil } from './tipos'

/**
 * Objeto `ssl` do mysql2 a partir do perfil (parte pura, testável).
 *
 * - `exigir`: criptografa sem validar o certificado (comportamento antigo do
 *   checkbox `ssl`). `preferir` também não valida, mas tenta cair para conexão
 *   sem TLS quando o servidor não oferece.
 * - `verificar_ca`: valida a cadeia (usa as CAs do sistema quando não há PEM).
 * - `verificar_identidade`: valida a cadeia e o nome; o mysql2 fixa o
 *   `servername` no host, então a checagem de nome é feita em `sessoes.ts`
 *   (necessário quando o host é IP/túnel).
 */
export function opcoesTlsPerfil(
  perfil: Pick<Perfil, 'ssl' | 'host' | 'tls'>
): Record<string, unknown> | undefined {
  const tls = perfil.tls
  const modo = tls?.modo ?? (perfil.ssl ? 'exigir' : 'desligado')
  if (modo === 'desligado') return undefined

  const opcoes: Record<string, unknown> = {}
  if (tls?.certificado?.trim()) opcoes.cert = tls.certificado
  if (tls?.chave?.trim()) opcoes.key = tls.chave
  if (tls?.senhaChave) opcoes.passphrase = tls.senhaChave

  if (modo === 'exigir' || modo === 'preferir') {
    opcoes.rejectUnauthorized = false
    return opcoes
  }

  if (tls?.ca?.trim()) opcoes.ca = tls.ca
  opcoes.rejectUnauthorized = true
  return opcoes
}
