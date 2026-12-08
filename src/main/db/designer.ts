import { obterMeta } from './sessoes'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'
import type {
  AcaoReferencial,
  ChaveEstrangeiraDesign,
  ColunaDesign,
  EstruturaDesign,
  IndiceDesign
} from '../../shared/tipos'

function acao(valor: unknown): AcaoReferencial {
  const texto = String(valor ?? '').toUpperCase().replace(/_/g, ' ')
  if (texto === 'CASCADE') return 'CASCADE'
  if (texto === 'SET NULL') return 'SET NULL'
  if (texto === 'NO ACTION') return 'NO ACTION'
  return 'RESTRICT'
}

function identificador(nome: string): string {
  return `\`${nome.replace(/`/g, '``')}\``
}

/** Padrão de LIKE com `_`/`%` literais (nomes de tabela costumam ter `_`). */
function padraoLike(nome: string): string {
  return nome.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
}

/** O nome da collation tem o charset como prefixo (`utf8mb4_general_ci`). */
function charsetDaCollation(collation: string): string {
  const separador = collation.indexOf('_')
  return separador > 0 ? collation.slice(0, separador) : collation || 'utf8mb4'
}

/** Colunas de SHOW variam em maiúsculas/minúsculas entre versões. */
function campo(linha: Record<string, unknown>, ...nomes: string[]): unknown {
  for (const nome of nomes) {
    if (Object.prototype.hasOwnProperty.call(linha, nome)) return linha[nome]
  }
  return undefined
}

export async function estruturaTabela(
  perfilId: string,
  banco: string,
  tabela: string
): Promise<EstruturaDesign> {
  const meta = obterMeta(perfilId)
  const alvo = `${identificador(banco)}.${identificador(tabela)}`

  /*
   * SHOW FULL FIELDS/SHOW KEYS/SHOW TABLE STATUS são bem mais rápidos que as
   * consultas equivalentes em information_schema (que podem varrer metadados
   * do servidor inteiro). Rodam em paralelo no pool de metadados, sem ficar
   * atrás de uma consulta do usuário na sessão principal.
   */
  const [camposResposta, indicesResposta, statusResposta, chavesResposta] =
    await Promise.all([
      meta.query({ sql: `SHOW FULL FIELDS FROM ${alvo}` }),
      meta.query({ sql: `SHOW KEYS FROM ${alvo}` }),
      meta.query({
        sql: `SHOW TABLE STATUS FROM ${identificador(banco)} LIKE ?`,
        values: [padraoLike(tabela)]
      }),
      meta.query({
        sql: `SELECT k.CONSTRAINT_NAME AS nome, k.COLUMN_NAME AS coluna,
                     k.REFERENCED_TABLE_NAME AS tabelaRef,
                     k.REFERENCED_COLUMN_NAME AS colunaRef,
                     r.DELETE_RULE AS aoDeletar, r.UPDATE_RULE AS aoAtualizar
                FROM information_schema.KEY_COLUMN_USAGE k
                JOIN information_schema.REFERENTIAL_CONSTRAINTS r
                  ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
                 AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
               WHERE k.TABLE_SCHEMA = ? AND k.TABLE_NAME = ?
                 AND k.REFERENCED_TABLE_NAME IS NOT NULL
               ORDER BY k.CONSTRAINT_NAME, k.ORDINAL_POSITION`,
        values: [banco, tabela]
      })
    ])

  const colunas: ColunaDesign[] = (
    camposResposta[0] as Array<Record<string, unknown>>
  ).map((linha) => ({
    nome: String(campo(linha, 'Field', 'field') ?? ''),
    original: String(campo(linha, 'Field', 'field') ?? ''),
    tipo: String(campo(linha, 'Type', 'type') ?? ''),
    nulo: String(campo(linha, 'Null', 'null') ?? '').toUpperCase() === 'YES',
    padrao: (() => {
      const valor = campo(linha, 'Default', 'default')
      return valor === null || valor === undefined ? '' : String(valor)
    })(),
    autoIncremento: /auto_increment/i.test(String(campo(linha, 'Extra', 'extra') ?? '')),
    comentario: String(campo(linha, 'Comment', 'comment') ?? ''),
    chavePrimaria: String(campo(linha, 'Key', 'key') ?? '').toUpperCase() === 'PRI'
  }))

  if (colunas.length === 0) {
    throw new Error(
      traduzir(idiomaAtual(), 'designer.errTable', { name: `${banco}.${tabela}` })
    )
  }

  const mapaIndices = new Map<string, IndiceDesign>()

  for (const linha of indicesResposta[0] as Array<Record<string, unknown>>) {
    const nome = String(campo(linha, 'Key_name', 'key_name') ?? '')
    if (!nome || nome === 'PRIMARY') continue

    const coluna = campo(linha, 'Column_name', 'column_name')
    if (coluna === null || coluna === undefined) continue

    const atual =
      mapaIndices.get(nome) ??
      ({
        nome,
        colunas: [],
        unico: Number(campo(linha, 'Non_unique', 'non_unique') ?? 1) === 0
      } as IndiceDesign)

    atual.colunas.push(String(coluna))
    mapaIndices.set(nome, atual)
  }

  const mapaChaves = new Map<string, ChaveEstrangeiraDesign>()

  for (const linha of chavesResposta[0] as Array<Record<string, unknown>>) {
    const nome = String(linha.nome)
    const atual =
      mapaChaves.get(nome) ??
      ({
        nome,
        colunas: [],
        tabelaRef: String(linha.tabelaRef),
        colunasRef: [],
        aoDeletar: acao(linha.aoDeletar),
        aoAtualizar: acao(linha.aoAtualizar)
      } as ChaveEstrangeiraDesign)

    atual.colunas.push(String(linha.coluna))
    atual.colunasRef.push(String(linha.colunaRef))
    mapaChaves.set(nome, atual)
  }

  const status = (statusResposta[0] as Array<Record<string, unknown>>)[0]
  const collation = String(campo(status ?? {}, 'Collation', 'collation') ?? '') ||
    'utf8mb4_general_ci'

  return {
    banco,
    tabela,
    colunas,
    indices: [...mapaIndices.values()],
    chaves: [...mapaChaves.values()],
    opcoes: {
      motor: String(campo(status ?? {}, 'Engine', 'engine') ?? '') || 'InnoDB',
      charset: charsetDaCollation(collation),
      collation,
      comentario: String(campo(status ?? {}, 'Comment', 'comment') ?? '')
    }
  }
}
