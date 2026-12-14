/**
 * Erro conhecido do ssh2 com compressão zlib: ao fechar a conexão, o canal
 * tenta finalizar o pacote de close depois que o zlib já foi encerrado e
 * lança `Invalid Zlib instance` de dentro da maquinaria de streams (não é
 * capturável no chamador). O processo principal filtra só este erro.
 */
export function ehErroZlibSsh2(erro: unknown): boolean {
  if (!(erro instanceof Error)) return false
  return (
    erro.message === 'Invalid Zlib instance' &&
    (erro.stack ?? '').includes('ssh2')
  )
}
