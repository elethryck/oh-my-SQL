import { obterMeta } from './sessoes'
import { traduzir } from '../../shared/i18n'
import { separarInfoColuna, separarTipo } from '../../shared/designer-tipo'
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
  const [
    camposResposta,
    indicesResposta,
    statusResposta,
    chavesResposta,
    infoResposta,
    regrasResposta
  ] = await Promise.all([
    meta.query({ sql: `SHOW FULL FIELDS FROM ${alvo}` }),
    meta.query({ sql: `SHOW KEYS FROM ${alvo}` }),
    meta.query({
      sql: `SHOW TABLE STATUS FROM ${identificador(banco)} LIKE ?`,
      values: [padraoLike(tabela)]
    }),
    meta.query({
      sql: `SELECT CONSTRAINT_NAME AS nome, COLUMN_NAME AS coluna,
                   REFERENCED_TABLE_NAME AS tabelaRef,
                   REFERENCED_COLUMN_NAME AS colunaRef
              FROM information_schema.KEY_COLUMN_USAGE
             WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
               AND REFERENCED_TABLE_NAME IS NOT NULL
             ORDER BY CONSTRAINT_NAME, ORDINAL_POSITION`,
      values: [banco, tabela]
    }),
    meta.query({
      // Tipo estruturado da coluna: DATA_TYPE já é o base e o tamanho/precisão
      // vêm em colunas próprias (o designer não precisa parsear Type).
      sql: `SELECT COLUMN_NAME AS nome, DATA_TYPE AS tipo,
                   COLUMN_TYPE AS tipoCompleto,
                   CHARACTER_MAXIMUM_LENGTH AS tamanho,
                   NUMERIC_PRECISION AS precisao, NUMERIC_SCALE AS escala
              FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
      values: [banco, tabela]
    }),
    meta.query({
      sql: `SELECT CONSTRAINT_NAME AS nome, DELETE_RULE AS aoDeletar,
                   UPDATE_RULE AS aoAtualizar
              FROM information_schema.REFERENTIAL_CONSTRAINTS
             WHERE CONSTRAINT_SCHEMA = ? AND TABLE_NAME = ?`,
      values: [banco, tabela]
    })
  ])

  const regras = new Map<string, { aoDeletar: AcaoReferencial; aoAtualizar: AcaoReferencial }>()
  for (const linha of regrasResposta[0] as Array<Record<string, unknown>>) {
    regras.set(String(linha.nome), {
      aoDeletar: acao(linha.aoDeletar),
      aoAtualizar: acao(linha.aoAtualizar)
    })
  }

  // information_schema.COLUMNS por nome: fonte estruturada do tipo.
  const infoPorColuna = new Map<
    string,
    { dataType: unknown; columnType: unknown; tamanho: unknown; precisao: unknown; escala: unknown }
  >()
  for (const linha of infoResposta[0] as Array<Record<string, unknown>>) {
    infoPorColuna.set(String(linha.nome ?? '').toLowerCase(), {
      dataType: linha.tipo,
      columnType: linha.tipoCompleto,
      tamanho: linha.tamanho,
      precisao: linha.precisao,
      escala: linha.escala
    })
  }

  const colunas: ColunaDesign[] = (
    camposResposta[0] as Array<Record<string, unknown>>
  ).map((linha) => {
    const nome = String(campo(linha, 'Field', 'field') ?? '')
    const tipo = String(campo(linha, 'Type', 'type') ?? '')
    const info = infoPorColuna.get(nome.toLowerCase())
    const separado = info
      ? separarInfoColuna({
          dataType: info.dataType as string,
          columnType: info.columnType as string,
          tamanho: info.tamanho as number,
          precisao: info.precisao as number,
          escala: info.escala as number
        })
      : separarTipo(tipo)
    return {
      nome,
      original: nome,
      tipo,
      tipoBase: separado.base,
      tipoParametro: separado.parametro,
      tipoModificador: separado.modificador,
    nulo: String(campo(linha, 'Null', 'null') ?? '').toUpperCase() === 'YES',
    padrao: (() => {
      const valor = campo(linha, 'Default', 'default')
      return valor === null || valor === undefined ? '' : String(valor)
    })(),
    autoIncremento: /auto_increment/i.test(String(campo(linha, 'Extra', 'extra') ?? '')),
    comentario: String(campo(linha, 'Comment', 'comment') ?? ''),
      chavePrimaria: String(campo(linha, 'Key', 'key') ?? '').toUpperCase() === 'PRI'
    }
  })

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
    // MySQL 8.0.13+ devolve `Expression` para índices funcionais (MariaDB
    // esconde a expressão numa coluna virtual, então fica sem ela).
    const expressao = campo(linha, 'Expression', 'expression')
    const subParte = campo(linha, 'Sub_part', 'sub_part')

    if (
      (coluna === null || coluna === undefined) &&
      (expressao === null || expressao === undefined)
    ) {
      continue
    }

    const atual =
      mapaIndices.get(nome) ??
      ({
        nome,
        partes: [],
        unico: Number(campo(linha, 'Non_unique', 'non_unique') ?? 1) === 0
      } as IndiceDesign)

    if (expressao !== null && expressao !== undefined && String(expressao)) {
      const texto = String(expressao).trim()
      atual.partes.push({
        expressao: texto.replace(/^\((.*)\)$/s, '$1').trim()
      })
    } else {
      const prefixo = Number(subParte)
      atual.partes.push({
        coluna: String(coluna),
        prefixo: Number.isFinite(prefixo) && prefixo > 0 ? prefixo : undefined
      })
    }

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
        aoDeletar: regras.get(nome)?.aoDeletar ?? 'RESTRICT',
        aoAtualizar: regras.get(nome)?.aoAtualizar ?? 'RESTRICT'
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
