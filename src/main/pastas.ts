import { app } from 'electron'
import { statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { definirPreferencias, preferencias } from './config'

/**
 * Última pasta usada por tipo de operação de arquivo. Sem isso o diálogo cai
 * no `app.getPath('documents')`, que em Linux sem `XDG_DOCUMENTS_DIR` resolve
 * para Downloads — e o usuário perde o contexto onde salvou da última vez.
 */
export type OperacaoArquivo =
  | 'dump'
  | 'backup'
  | 'grade'
  | 'insercoes'
  | 'importarCsv'
  | 'sql'
  | 'importarSql'
  | 'tema'
  | 'tls'
  | 'chaveSsh'

function ehPasta(caminho: string): boolean {
  try {
    return statSync(caminho).isDirectory()
  } catch {
    return false
  }
}

/** Pasta inicial (já existente) para o diálogo; cai em Documentos/Downloads. */
export function pastaInicial(operacao: OperacaoArquivo): string {
  const salva = preferencias().ultimasPastas?.[operacao]
  if (salva && ehPasta(salva)) return salva
  return app.getPath('documents')
}

/** Caminho completo para o `defaultPath` do diálogo de salvar. */
export function caminhoInicial(
  operacao: OperacaoArquivo,
  nomeArquivo: string
): string {
  return join(pastaInicial(operacao), nomeArquivo)
}

/** Guarda a pasta do arquivo escolhido (ou a própria pasta, se for diretório). */
export function lembrarPasta(
  operacao: OperacaoArquivo,
  caminho: string | undefined | null
): void {
  if (!caminho) return
  const pasta = ehPasta(caminho) ? caminho : dirname(caminho)
  if (!pasta || !ehPasta(pasta)) return
  const atuais = preferencias().ultimasPastas ?? {}
  if (atuais[operacao] === pasta) return
  definirPreferencias({ ultimasPastas: { ...atuais, [operacao]: pasta } })
}
