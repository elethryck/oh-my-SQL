import type { TipoObjeto } from './tipos'

/** Alvo de um objeto de metadados usado na recuperação de scripts. */
export interface AlvoRestauracao {
  tipo: TipoObjeto
  banco: string
  nome: string
}

export const VERBO_DDL: Record<TipoObjeto, string> = {
  tabela: 'TABLE',
  view: 'VIEW',
  procedimento: 'PROCEDURE',
  funcao: 'FUNCTION',
  trigger: 'TRIGGER',
  evento: 'EVENT'
}

export function citarIdentificador(nome: string): string {
  return `\`${nome.replace(/`/g, '``')}\``
}

export function identificadorDdl(banco: string, nome: string): string {
  return `${citarIdentificador(banco)}.${citarIdentificador(nome)}`
}

/**
 * Comandos para recolocar um objeto a partir do `SHOW CREATE`. O `USE` é
 * obrigatório porque o `SHOW CREATE` devolve o nome sem schema: sem ele, o
 * `CREATE` cairia no banco atual da conexão e poderia falhar ou restaurar no
 * lugar errado quando o `DROP` apontava para outro banco.
 */
export function comandosRestauracao(
  alvo: AlvoRestauracao,
  definicao?: string
): string[] {
  const comandos = [
    `DROP ${VERBO_DDL[alvo.tipo]} IF EXISTS ${identificadorDdl(alvo.banco, alvo.nome)}`
  ]

  if (definicao) {
    comandos.push(`USE ${citarIdentificador(alvo.banco)}`, `${definicao};`)
  }

  return comandos
}
