/** Teto para abrir um .sql no editor (acima disso o CodeMirror trava a UI). */
export const LIMITE_ARQUIVO_EDITOR_MB = 5
export const LIMITE_ARQUIVO_EDITOR_BYTES = LIMITE_ARQUIVO_EDITOR_MB * 1024 * 1024

export function formatarTamanhoArquivo(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
