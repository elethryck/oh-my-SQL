import type { TipoObjeto } from './tipos'

/** Objeto da árvore que pode ser excluído com confirmação destrutiva. */
export type AlvoExclusao =
  | { tipo: 'banco'; banco: string; nome: string }
  | { tipo: TipoObjeto; banco: string; nome: string }
  | {
      tipo: 'indice'
      banco: string
      tabela: string
      nome: string
      primario: boolean
    }

const ESQUEMAS_SISTEMA = new Set([
  'information_schema',
  'performance_schema',
  'mysql',
  'sys'
])

/** Schemas do próprio servidor, protegidos contra exclusão pela árvore. */
export function schemaDoSistema(banco: string): boolean {
  return ESQUEMAS_SISTEMA.has(banco.toLowerCase())
}

const COMANDO: Record<TipoObjeto, string> = {
  tabela: 'DROP TABLE',
  view: 'DROP VIEW',
  procedimento: 'DROP PROCEDURE',
  funcao: 'DROP FUNCTION',
  trigger: 'DROP TRIGGER',
  evento: 'DROP EVENT'
}

function escapar(nome: string): string {
  return nome.replace(/`/g, '``')
}

/** SQL executado ao confirmar a exclusão de um nó da árvore. */
export function comandoExclusao(alvo: AlvoExclusao): string {
  if (alvo.tipo === 'banco') {
    return `DROP DATABASE \`${escapar(alvo.banco)}\`;`
  }

  if (alvo.tipo === 'indice') {
    const tabela = `\`${escapar(alvo.banco)}\`.\`${escapar(alvo.tabela)}\``
    return alvo.primario
      ? `ALTER TABLE ${tabela} DROP PRIMARY KEY;`
      : `ALTER TABLE ${tabela} DROP INDEX \`${escapar(alvo.nome)}\`;`
  }

  return `${COMANDO[alvo.tipo]} \`${escapar(alvo.banco)}\`.\`${escapar(alvo.nome)}\`;`
}
