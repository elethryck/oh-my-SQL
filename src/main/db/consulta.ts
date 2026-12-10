import { conexaoDaAba, ehFalhaDeConexao, marcarPerdida, obter } from './sessoes'
import {
  adicionarLimite,
  dividirDeclaracoes,
  limiteDaConsulta,
  temCodigo
} from '../../shared/sql'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'
import type {
  ColunaResultado,
  ResultadoConsulta,
  SegurancaEdicao,
  ValorCelula
} from '../../shared/tipos'

/** Códigos de tipo do protocolo MySQL (mysql_com.h). */
const NOMES_TIPO: Record<number, string> = {
  0: 'DECIMAL',
  1: 'TINYINT',
  2: 'SMALLINT',
  3: 'INT',
  4: 'FLOAT',
  5: 'DOUBLE',
  6: 'NULL',
  7: 'TIMESTAMP',
  8: 'BIGINT',
  9: 'MEDIUMINT',
  10: 'DATE',
  11: 'TIME',
  12: 'DATETIME',
  13: 'YEAR',
  14: 'NEWDATE',
  15: 'VARCHAR',
  16: 'BIT',
  245: 'JSON',
  246: 'DECIMAL',
  247: 'ENUM',
  248: 'SET',
  249: 'TINYBLOB',
  250: 'MEDIUMBLOB',
  251: 'LONGBLOB',
  252: 'BLOB',
  253: 'VAR_STRING',
  254: 'CHAR',
  255: 'GEOMETRY'
}

interface Campo {
  name: string
  type: number
  /** Banco e tabela reais de origem da coluna (vazios em expressões). */
  db?: string
  orgTable?: string
  orgName?: string
}

interface CabecalhoMysql {
  affectedRows: number
}

interface Conjunto {
  linhas: unknown[][]
  campos: Campo[]
}

function ehCabecalho(valor: unknown): valor is CabecalhoMysql {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    !Array.isArray(valor) &&
    'affectedRows' in valor
  )
}

function normalizar(valor: unknown): ValorCelula {
  if (valor === null || valor === undefined) return null
  if (typeof valor === 'string' || typeof valor === 'number') return valor
  if (typeof valor === 'boolean') return valor ? 1 : 0
  if (typeof valor === 'bigint') return valor.toString()

  if (Buffer.isBuffer(valor)) {
    const texto = valor.toString('utf8')
    if (texto.includes('\uFFFD')) {
      return `0x${valor.subarray(0, 24).toString('hex')}${valor.length > 24 ? '…' : ''}`
    }
    return texto
  }

  if (valor instanceof Date) return valor.toISOString().slice(0, 23).replace('T', ' ')
  if (typeof valor === 'object') return JSON.stringify(valor)

  return String(valor)
}

function colunasDe(campos: Campo[] | undefined): ColunaResultado[] {
  if (!campos) return []
  return campos.map((campo) => ({
    nome: campo.name,
    tipo: NOMES_TIPO[campo.type] ?? `TIPO_${campo.type}`,
    banco: campo.db || undefined,
    tabela: campo.orgTable || undefined,
    nomeOriginal: campo.orgName || undefined
  }))
}

/** Monta as colunas quando o driver devolve objetos em vez de arrays. */
function colunasPorNome(campos: Campo[]): string[] {
  return campos.map((campo) => campo.name)
}

export interface OpcoesConsulta {
  limite?: number
  banco?: string
  /** Aba de script; quando presente, a execução usa a conexão da aba. */
  abaId?: string
}

export async function executar(
  perfilId: string,
  sql: string,
  opcoes: OpcoesConsulta = {}
): Promise<ResultadoConsulta> {
  // Sem LIMIT na instrução, o resultado é truncado no limite padrão; com
  // LIMIT, vale o que o usuário declarou (mesmo que seja muito maior).
  const declarado = limiteDaConsulta(sql)
  const preferido = opcoes.limite ?? 500
  // `0` no limite preferido desativa o truncamento (responsabilidade do
  // usuário); um LIMIT declarado sempre prevalece.
  const ilimitado = declarado === null && preferido <= 0
  const limite = declarado ?? preferido

  // Quando não há LIMIT declarado, tenta limitar no próprio servidor para não
  // transferir uma tabela inteira só para exibir o número escolhido. O +1
  // permite detectar que a consulta foi truncada.
  const sqlEfetivo =
    declarado === null && !ilimitado
      ? (adicionarLimite(sql, limite + 1) ?? sql)
      : sql
  const conexao = opcoes.abaId
    ? await conexaoDaAba(perfilId, opcoes.abaId, opcoes.banco)
    : obter(perfilId).conexao

  // Sem conexão própria da aba, o USE prepara a sessão principal.
  if (!opcoes.abaId && opcoes.banco) {
    const identificador = `\`${opcoes.banco.replace(/`/g, '``')}\``
    await conexao.query(`USE ${identificador}`)
  }

  const inicio = performance.now()
  let resultado: unknown
  let campos: unknown

  try {
    ;[resultado, campos] = await conexao.query({ sql: sqlEfetivo, rowsAsArray: true })
  } catch (erro) {
    // Túnel/rede caiu: a sessão inteira (não só a conexão da aba) morreu.
    if (ehFalhaDeConexao(erro)) marcarPerdida(perfilId, erro)
    throw erro
  }

  const tempoMs = Math.round(performance.now() - inicio)

  /*
   * Com várias instruções, o mysql2 devolve um array por instrução e, em
   * `campos`, um array de arrays de descritores. Com uma instrução só, devolve
   * o conjunto de linhas direto. A presença de array/undefined em `campos[0]`
   * é o sinal confiável para distinguir os dois formatos.
   */
  const listaCampos = Array.isArray(campos) ? (campos as unknown[]) : undefined
  const multiInstrucao =
    listaCampos !== undefined &&
    listaCampos.length > 0 &&
    (Array.isArray(listaCampos[0]) || listaCampos[0] === undefined)

  const partes: unknown[] = multiInstrucao
    ? (resultado as unknown[])
    : [resultado]

  const conjuntos: Conjunto[] = []
  let linhasAfetadas: number | null = null

  partes.forEach((parte, indice) => {
    if (Array.isArray(parte)) {
      const camposDaParte = multiInstrucao
        ? (listaCampos?.[indice] as Campo[] | undefined)
        : (campos as unknown as Campo[] | undefined)

      conjuntos.push({ linhas: parte, campos: camposDaParte ?? [] })
    } else if (ehCabecalho(parte)) {
      linhasAfetadas = Number(parte.affectedRows)
    }
  })

  // Várias instruções: exibe o último conjunto que devolveu linhas.
  const conjunto = conjuntos.at(-1)

  if (!conjunto) {
    return {
      colunas: [],
      linhas: [],
      linhasAfetadas,
      aviso:
        partes.length > 1
          ? traduzir(idiomaAtual(), 'query.commandsNoRows', { n: partes.length })
          : undefined,
      tempoMs,
      comandos: partes.length,
      truncado: false
    }
  }

  const nomes = colunasPorNome(conjunto.campos)
  const truncado = !ilimitado && conjunto.linhas.length > limite

  const linhas = (ilimitado ? conjunto.linhas : conjunto.linhas.slice(0, limite)).map((linha) => {
    if (Array.isArray(linha)) return linha.map(normalizar)
    const registro = linha as Record<string, unknown>
    return nomes.map((nome) => normalizar(registro[nome]))
  })

  return {
    colunas: colunasDe(conjunto.campos),
    linhas,
    linhasAfetadas,
    aviso: truncado
      ? traduzir(idiomaAtual(), 'query.truncated', { n: limite.toLocaleString() })
      : undefined,
    tempoMs,
    comandos: partes.length,
    truncado
  }
}

const VERBO_DDL: Record<SegurancaEdicao['tipo'], string> = {
  tabela: 'TABLE',
  view: 'VIEW',
  procedimento: 'PROCEDURE',
  funcao: 'FUNCTION',
  trigger: 'TRIGGER',
  evento: 'EVENT'
}

function alvoDdl(seguranca: SegurancaEdicao): string {
  const banco = seguranca.banco.replace(/`/g, '``')
  const nome = seguranca.nome.replace(/`/g, '``')
  return `\`${banco}\`.\`${nome}\``
}

/**
 * Executa uma edição de objeto instrução por instrução e usa a definição
 * original como rede de segurança. DDL tem commit implícito, então não há
 * transação abrangendo DROP + CREATE; a recuperação é compensatória.
 */
export async function executarEdicaoSegura(
  perfilId: string,
  sql: string,
  opcoes: OpcoesConsulta,
  seguranca: SegurancaEdicao
): Promise<ResultadoConsulta> {
  const conexao = opcoes.abaId
    ? await conexaoDaAba(perfilId, opcoes.abaId, opcoes.banco)
    : obter(perfilId).conexao

  if (!opcoes.abaId && opcoes.banco) {
    const identificador = `\`${opcoes.banco.replace(/`/g, '``')}\``
    await conexao.query(`USE ${identificador}`)
  }

  const inicio = performance.now()
  const declaracoes = dividirDeclaracoes(sql)
  let dropExecutado = false
  let createExecutado = false
  let comandos = 0

  try {
    for (const declaracao of declaracoes) {
      const trecho = sql.slice(declaracao.inicio, declaracao.fim).trim()
      if (!temCodigo(trecho)) continue

      const semComentario = trecho.replace(
        /^\s*(?:(?:--[^\n]*|#[^\n]*)\s*)*/,
        ''
      )
      const tipo = /^drop\b/i.test(semComentario)
        ? 'drop'
        : /^create\b/i.test(semComentario)
          ? 'create'
          : null

      await conexao.query({ sql: trecho, rowsAsArray: true })
      comandos++

      if (tipo === 'drop') dropExecutado = true
      if (tipo === 'create') createExecutado = true
    }
  } catch (falha) {
    if (ehFalhaDeConexao(falha)) marcarPerdida(perfilId, falha)

    // Nada foi removido/criado: a definição original continua intacta e o
    // erro original basta.
    if (!dropExecutado && !createExecutado) throw falha

    let restaurado = false
    let erroRestauracao = ''

    try {
      // Se o CREATE novo chegou a ser aplicado, remove antes de recolocar o
      // original. Para views, o CREATE OR REPLACE pode ter sobrescrito.
      if (createExecutado) {
        await conexao.query(
          `DROP ${VERBO_DDL[seguranca.tipo]} IF EXISTS ${alvoDdl(seguranca)}`
        )
      }

      await conexao.query(`${seguranca.definicao};`)
      restaurado = true
    } catch (erro) {
      erroRestauracao = erro instanceof Error ? erro.message : String(erro)
    }

    const detalhe = falha instanceof Error ? falha.message : String(falha)
    const cabecalho = restaurado
      ? traduzir(idiomaAtual(), 'edition.safeRestored')
      : traduzir(idiomaAtual(), 'edition.safeRestoreFailed')
    const restauracao = erroRestauracao
      ? `\n\n${traduzir(idiomaAtual(), 'edition.safeRestoreError')}: ${erroRestauracao}`
      : ''

    throw new Error(
      `${cabecalho}\n\n${detalhe}${restauracao}\n\n` +
        `${traduzir(idiomaAtual(), 'edition.safeBackup')}\n${seguranca.definicao};`
    )
  }

  return {
    colunas: [],
    linhas: [],
    linhasAfetadas: null,
    aviso:
      comandos > 1
        ? traduzir(idiomaAtual(), 'query.commandsNoRows', { n: comandos })
        : undefined,
    tempoMs: Math.round(performance.now() - inicio),
    comandos,
    truncado: false
  }
}
