import { obter } from './sessoes'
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

export async function estruturaTabela(
  perfilId: string,
  banco: string,
  tabela: string
): Promise<EstruturaDesign> {
  const { conexao } = obter(perfilId)

  const [colunasBrutas] = await conexao.query({
    sql: `SELECT COLUMN_NAME AS nome, COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo,
                 COLUMN_DEFAULT AS padrao, EXTRA AS extra, COLUMN_COMMENT AS comentario,
                 COLUMN_KEY AS chave
            FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
           ORDER BY ORDINAL_POSITION`,
    values: [banco, tabela]
  })

  const colunas: ColunaDesign[] = (
    colunasBrutas as Array<Record<string, unknown>>
  ).map((linha) => ({
    nome: String(linha.nome),
    original: String(linha.nome),
    tipo: String(linha.tipo),
    nulo: String(linha.nulo).toUpperCase() === 'YES',
    padrao: linha.padrao === null || linha.padrao === undefined ? '' : String(linha.padrao),
    autoIncremento: /auto_increment/i.test(String(linha.extra ?? '')),
    comentario: String(linha.comentario ?? ''),
    chavePrimaria: String(linha.chave) === 'PRI'
  }))

  if (colunas.length === 0) {
    throw new Error(
      traduzir(idiomaAtual(), 'designer.errTable', { name: `${banco}.${tabela}` })
    )
  }

  const [indicesBrutos] = await conexao.query({
    sql: `SELECT INDEX_NAME AS nome, NON_UNIQUE AS naoUnico, COLUMN_NAME AS coluna
            FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME <> 'PRIMARY'
           ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
    values: [banco, tabela]
  })

  const mapaIndices = new Map<string, IndiceDesign>()

  for (const linha of indicesBrutos as Array<Record<string, unknown>>) {
    const nome = String(linha.nome)
    const atual =
      mapaIndices.get(nome) ??
      ({ nome, colunas: [], unico: Number(linha.naoUnico) === 0 } as IndiceDesign)

    atual.colunas.push(String(linha.coluna))
    mapaIndices.set(nome, atual)
  }

  const [chavesBrutas] = await conexao.query({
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

  const mapaChaves = new Map<string, ChaveEstrangeiraDesign>()

  for (const linha of chavesBrutas as Array<Record<string, unknown>>) {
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

  const [tabelaBruta] = await conexao.query({
    sql: `SELECT ENGINE AS motor, TABLE_COLLATION AS collation, TABLE_COMMENT AS comentario
            FROM information_schema.TABLES
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
    values: [banco, tabela]
  })

  const info = (tabelaBruta as Array<Record<string, unknown>>)[0]
  const collation = String(info?.collation ?? 'utf8mb4_general_ci')
  const [collationBruta] = await conexao.query({
    sql: 'SELECT CHARACTER_SET_NAME AS charset FROM information_schema.COLLATIONS WHERE COLLATION_NAME = ?',
    values: [collation]
  })

  return {
    banco,
    tabela,
    colunas,
    indices: [...mapaIndices.values()],
    chaves: [...mapaChaves.values()],
    opcoes: {
      motor: String(info?.motor ?? 'InnoDB'),
      charset: String(
        (collationBruta as Array<Record<string, unknown>>)[0]?.charset ?? 'utf8mb4'
      ),
      collation,
      comentario: String(info?.comentario ?? '')
    }
  }
}
