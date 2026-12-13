import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * Gravação atômica: escreve num `.tmp` ao lado e renomeia por cima. Um kill
 * entre o `truncate` e o `write` de `writeFileSync` deixava o arquivo com 0
 * bytes — o workspace "desaparecia" na abertura seguinte.
 *
 * O nome do temporário segue `<arquivo>.<pid>.tmp` porque a recuperação do
 * workspace procura exatamente esse padrão.
 */
function temporario(caminho: string): string {
  return `${caminho}.${process.pid}.tmp`
}

export async function gravarAtomico(
  caminho: string,
  conteudo: string
): Promise<void> {
  const destino = temporario(caminho)
  await mkdir(dirname(caminho), { recursive: true })
  await writeFile(destino, conteudo, 'utf8')
  await rename(destino, caminho)
}

export function gravarAtomicoSync(caminho: string, conteudo: string): void {
  const destino = temporario(caminho)
  mkdirSync(dirname(caminho), { recursive: true })
  writeFileSync(destino, conteudo, 'utf8')
  renameSync(destino, caminho)
}
