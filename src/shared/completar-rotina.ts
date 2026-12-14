/**
 * Monta o texto inserido ao aceitar a completação de uma rotina: nome com a
 * assinatura esperada (`sp_ola(p_nome)`) e a seleção sobre o primeiro
 * parâmetro, para digitar o valor substituindo o nome dele. Puro e testável;
 * quem aplica na view é o EditorSQL.
 */

export interface InsercaoRotina {
  texto: string
  /** Deslocamentos relativos ao início da inserção. */
  selecaoInicio: number
  selecaoFim: number
}

export function insercaoRotina(
  nome: string,
  parametros: string[] | undefined,
  /** Já há um `(` digitado logo depois da palavra completada. */
  temParenteses: boolean
): InsercaoRotina {
  if (temParenteses || !parametros || parametros.length === 0) {
    // Sem parâmetros conhecidos (ou com parênteses já abertos), completa só
    // o nome — inventar `()` duplicaria os parênteses do usuário.
    return { texto: nome, selecaoInicio: nome.length, selecaoFim: nome.length }
  }

  const nomes = parametros.map((parametro, indice) =>
    parametro && parametro.trim() ? parametro : `param${indice + 1}`
  )
  const texto = `${nome}(${nomes.join(', ')})`
  const selecaoInicio = nome.length + 1
  return {
    texto,
    selecaoInicio,
    selecaoFim: selecaoInicio + nomes[0].length
  }
}

/** Assinatura exibida como detalhe na lista de completação. */
export function assinaturaRotina(
  nome: string,
  parametros: string[] | undefined
): string {
  if (!parametros || parametros.length === 0) return nome
  return `${nome}(${parametros.join(', ')})`
}
