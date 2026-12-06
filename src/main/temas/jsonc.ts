/**
 * Remove comentários e vírgulas finais de JSON, como os arquivos de tema do
 * VS Code permitem (JSONC).
 */
export function parseJsonc(texto: string): unknown {
  return JSON.parse(removerVirgulasFinais(removerComentarios(texto)))
}

function removerComentarios(texto: string): string {
  let saida = ''
  let emString = false
  let escapado = false
  let emLinha = false
  let emBloco = false

  for (let i = 0; i < texto.length; i++) {
    const atual = texto[i]
    const proximo = texto[i + 1]

    if (emLinha) {
      if (atual === '\n') {
        emLinha = false
        saida += atual
      }
      continue
    }

    if (emBloco) {
      if (atual === '*' && proximo === '/') {
        emBloco = false
        i++
      }
      continue
    }

    if (emString) {
      saida += atual
      if (escapado) escapado = false
      else if (atual === '\\') escapado = true
      else if (atual === '"') emString = false
      continue
    }

    if (atual === '"') {
      emString = true
      saida += atual
      continue
    }

    if (atual === '/' && proximo === '/') {
      emLinha = true
      i++
      continue
    }

    if (atual === '/' && proximo === '*') {
      emBloco = true
      i++
      continue
    }

    saida += atual
  }

  return saida
}

function removerVirgulasFinais(texto: string): string {
  let saida = ''
  let emString = false
  let escapado = false

  for (let i = 0; i < texto.length; i++) {
    const atual = texto[i]

    if (emString) {
      saida += atual
      if (escapado) escapado = false
      else if (atual === '\\') escapado = true
      else if (atual === '"') emString = false
      continue
    }

    if (atual === '"') {
      emString = true
      saida += atual
      continue
    }

    if (atual === ',') {
      let j = i + 1
      while (j < texto.length && /\s/.test(texto[j])) j++
      if (texto[j] === '}' || texto[j] === ']') continue
    }

    saida += atual
  }

  return saida
}
