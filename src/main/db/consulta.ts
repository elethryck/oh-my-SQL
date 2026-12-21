import {
  conexaoDaAba,
  descartarConexaoAba,
  ehFalhaDeConexao,
  marcarPerdida,
  obter
} from './sessoes'
import { ehConexaoFechada } from '../../shared/sql-versao'
import { DivisorSql } from '../importar/divisor'
import {
  adicionarLimite,
  dividirDeclaracoes,
  limiteDaConsulta,
  numeroDeCelula,
  temCodigo
} from '../../shared/sql'
import { traduzir } from '../../shared/i18n'
import {
  comandosRestauracao,
  identificadorDdl,
  VERBO_DDL
} from '../../shared/restauracao-script'
import { idiomaAtual } from '../config'
import type {
  ColunaResultado,
  ErroInstrucao,
  ProgressoLoteConsulta,
  ResultadoConsulta,
  TipoObjeto,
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
      // Prévia de 24 bytes + total entre colchetes: a grade exibe o tamanho
      // real (ex.: 64K) sem receber o BLOB inteiro no resultado.
      return `0x${valor.subarray(0, 24).toString('hex')}${valor.length > 24 ? `…[${valor.length}]` : ''}`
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
  /** Token da execução no renderer (correlaciona o progresso do lote). */
  execucaoId?: string
  /** Progresso ao vivo das instruções de um lote (somente total > 1). */
  aoProgressoLote?: (progresso: ProgressoLoteConsulta) => void
}

/** Prévia de uma instrução para a lista de falhas do lote. */

/**
 * Erros de ALTER TABLE em que o estado desejado já é o atual: adicionar
 * coluna que já existe (1060) ou dropar a que não existe (1091). Para
 * scripts reexecutáveis (o padrão de quem monta lotes de migração à mão)
 * deram certo ou não dá no mesmo — não são falhas nem disparam a
 * restauração. Tabela/coluna não têm backup de qualquer forma.
 */
function ehAlterIdempotente(textoLimpo: string, erro: unknown): boolean {
  const codigo = (erro as { code?: string })?.code
  const errno = (erro as { errno?: number })?.errno
  if (
    (codigo === 'ER_DUP_FIELDNAME' || errno === 1060) &&
    /^alter\s+table\b[^;]*\badd\s+(column\s+)?/i.test(textoLimpo)
  ) {
    return true
  }
  if (
    (codigo === 'ER_CANT_DROP_FIELD_OR_KEY' || errno === 1091) &&
    /^alter\s+table\b[^;]*\bdrop\s+(column\s+)?/i.test(textoLimpo)
  ) {
    return true
  }
  return false
}
function previaDeclaracao(declaracao: string): string {
  const limpa = declaracao.replace(/\s+/g, ' ').trim()
  return limpa.length > 80 ? `${limpa.slice(0, 80)}…` : limpa
}

/** Prévia mais longa para o painel de progresso do lote. */
function previaLote(declaracao: string): string {
  const limpa = declaracao.replace(/\s+/g, ' ').trim()
  return limpa.length > 280 ? `${limpa.slice(0, 280)}…` : limpa
}

function emitirProgressoLote(
  perfilId: string,
  opcoes: OpcoesConsulta,
  total: number,
  inicio: number,
  evento: {
    etapa: 'inicio' | 'fim'
    indice: number
    declaracao: string
    sucesso?: boolean
    duracaoMs?: number
    executadas: number
    sucessos: number
    falhas: number
  }
): void {
  if (!opcoes.aoProgressoLote || total <= 1) return
  opcoes.aoProgressoLote({
    perfilId,
    ...(opcoes.abaId ? { abaId: opcoes.abaId } : {}),
    ...(opcoes.execucaoId ? { execucaoId: opcoes.execucaoId } : {}),
    total,
    ...evento,
    tempoTotalMs: Math.max(0, Math.round(performance.now() - inicio))
  })
}

interface ExtrasResultado {
  erros?: ErroInstrucao[]
  /** Instruções não tentadas (cancelamento/queda de conexão no meio do lote). */
  restantes?: number
  totalComandos?: number
  limitesPorIndice?: Array<number | undefined>
}

function montarResultado(
  partes: unknown[],
  listaCampos: unknown[] | undefined,
  multiInstrucao: boolean,
  tempoMs: number,
  limite: number,
  ilimitado: boolean,
  extras: ExtrasResultado = {}
): ResultadoConsulta {
  const conjuntos: Array<Conjunto & { indiceComando: number }> = []
  let linhasAfetadas: number | null = null

  partes.forEach((parte, indice) => {
    if (parte === null || parte === undefined) return
    if (Array.isArray(parte)) {
      const camposDaParte = multiInstrucao
        ? (listaCampos?.[indice] as Campo[] | undefined)
        : (listaCampos as unknown as Campo[] | undefined)
      conjuntos.push({
        linhas: parte,
        campos: camposDaParte ?? [],
        indiceComando: indice
      })
    } else if (ehCabecalho(parte)) {
      linhasAfetadas = Number(parte.affectedRows)
    }
  })

  const cabecalho = (total: number): ResultadoConsulta => ({
    colunas: [],
    linhas: [],
    linhasAfetadas,
    aviso:
      extras.erros?.length
        ? undefined
        : total > 1
          ? traduzir(idiomaAtual(), 'query.commandsNoRows', { n: total })
          : undefined,
    tempoMs,
    comandos: extras.totalComandos ?? total,
    truncado: false,
    ...(extras.erros?.length ? { erros: extras.erros } : {}),
    ...(extras.restantes ? { restantes: extras.restantes } : {})
  })

  if (conjuntos.length === 0) return cabecalho(partes.length)

  const resultados: ResultadoConsulta[] = conjuntos.map((conjunto) => {
    const limConjunto = extras.limitesPorIndice?.[conjunto.indiceComando] ?? limite
    const ilimConjunto = ilimitado || limConjunto <= 0
    const nomes = colunasPorNome(conjunto.campos)
    const truncado = !ilimConjunto && conjunto.linhas.length > limConjunto

    const linhas = (ilimConjunto
      ? conjunto.linhas
      : conjunto.linhas.slice(0, limConjunto)
    ).map((linha) => {
      if (Array.isArray(linha)) {
        return linha.map((valor, indice) =>
          numeroDeCelula(normalizar(valor), conjunto.campos[indice]?.type ?? -1)
        )
      }
      const registro = linha as Record<string, unknown>
      return nomes.map((nome, indice) =>
        numeroDeCelula(normalizar(registro[nome]), conjunto.campos[indice]?.type ?? -1)
      )
    })

    return {
      colunas: colunasDe(conjunto.campos),
      linhas,
      linhasAfetadas: null,
      aviso: truncado
        ? traduzir(idiomaAtual(), 'query.truncated', {
            n: limConjunto.toLocaleString()
          })
        : undefined,
      tempoMs: 0,
      comandos: 1,
      truncado,
      indiceComando: conjunto.indiceComando
    }
  })

  resultados[resultados.length - 1].linhasAfetadas = linhasAfetadas

  const ultimo = resultados[resultados.length - 1]
  return {
    ...ultimo,
    linhasAfetadas,
    tempoMs,
    comandos: extras.totalComandos ?? partes.length,
    ...(resultados.length > 1 ? { resultados } : {}),
    ...(extras.erros?.length ? { erros: extras.erros } : {}),
    ...(extras.restantes ? { restantes: extras.restantes } : {})
  }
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
  const inicio = performance.now()

  // Lote com várias instruções: uma a uma na mesma conexão, continuando
  // após erros de instrução. Só para/tabagem em cancelamento (KILL) ou
  // queda de conexão — o resto é contabilizado em `erros`/`restantes`.
  const declaracoes = dividirDeclaracoes(sql).filter((declaracao) =>
    temCodigo(sql.slice(declaracao.inicio, declaracao.fim))
  )
  if (declaracoes.length > 1) {
    let conexao = opcoes.abaId
      ? await conexaoDaAba(perfilId, opcoes.abaId, opcoes.banco)
      : obter(perfilId).conexao
    if (!opcoes.abaId && opcoes.banco) {
      const identificador = `\`${opcoes.banco.replace(/`/g, '``')}\``
      await conexao.query(`USE ${identificador}`)
    }

    const partes: unknown[] = []
    const listaCampos: unknown[] = []
    const limitesPorIndice: Array<number | undefined> = []
    const erros: ErroInstrucao[] = []
    let restantes = 0
    let progressoExecutadas = 0
    let progressoSucessos = 0
    let progressoFalhas = 0

    for (let indice = 0; indice < declaracoes.length; indice++) {
      const trecho = sql
        .slice(declaracoes[indice].inicio, declaracoes[indice].fim)
        .trim()
      const declaradoStmt = limiteDaConsulta(trecho)
      limitesPorIndice[indice] = declaradoStmt ?? undefined
      const stmtEfetivo =
        declaradoStmt === null && !ilimitado
          ? (adicionarLimite(trecho, limite + 1) ?? trecho)
          : trecho
      const declaracaoPrevia = previaLote(trecho)
      const inicioStmt = performance.now()
      let sucessoStmt = false
      let canceladoStmt = false

      emitirProgressoLote(perfilId, opcoes, declaracoes.length, inicio, {
        etapa: 'inicio',
        indice,
        declaracao: declaracaoPrevia,
        executadas: progressoExecutadas,
        sucessos: progressoSucessos,
        falhas: progressoFalhas
      })

      let tentativas = 0
      for (;;) {
        try {
          const [resultadoStmt, camposStmt] = await conexao.query({
            sql: stmtEfetivo,
            rowsAsArray: true
          })
          partes.push(resultadoStmt)
          listaCampos.push(camposStmt)
          sucessoStmt = true
          break
        } catch (erro) {
          const codigo = (erro as { code?: string })?.code
          if (codigo === 'ER_QUERY_INTERRUPTED') {
            restantes = declaracoes.length - indice
            canceladoStmt = true
            partes.push(null)
            listaCampos.push(undefined)
            break
          }
          if (opcoes.abaId && tentativas === 0 && ehConexaoFechada(erro)) {
            tentativas++
            descartarConexaoAba(perfilId, opcoes.abaId)
            conexao = await conexaoDaAba(perfilId, opcoes.abaId, opcoes.banco)
            continue
          }
          erros.push({
            indice,
            declaracao: previaDeclaracao(trecho),
            mensagem: erro instanceof Error ? erro.message : String(erro)
          })
          partes.push(null)
          listaCampos.push(undefined)
          if (ehFalhaDeConexao(erro)) {
            marcarPerdida(perfilId, erro)
            restantes = declaracoes.length - indice - 1
          }
          break
        }
      }

      if (!canceladoStmt) {
        progressoExecutadas += 1
        if (sucessoStmt) progressoSucessos += 1
        else progressoFalhas += 1
        emitirProgressoLote(perfilId, opcoes, declaracoes.length, inicio, {
          etapa: 'fim',
          indice,
          declaracao: declaracaoPrevia,
          sucesso: sucessoStmt,
          duracaoMs: Math.max(0, Math.round(performance.now() - inicioStmt)),
          executadas: progressoExecutadas,
          sucessos: progressoSucessos,
          falhas: progressoFalhas
        })
      }
      if (restantes > 0) break
    }

    return montarResultado(partes, listaCampos, true, Math.round(performance.now() - inicio), limite, ilimitado, {
      erros,
      restantes,
      totalComandos: declaracoes.length,
      limitesPorIndice
    })
  }

  let resultado: unknown
  let campos: unknown

  // Conexão de aba morta em cache (servidor encerrou a ociosa): o mysql2
  // falha no enfileiramento, antes de enviar — repetir uma vez numa conexão
  // nova é seguro até para DML. O caminho da sessão principal não repete:
  // lá, conexão fechada cai no `marcarPerdida` como qualquer falha de rede.
  for (let tentativa = 0; ; tentativa++) {
    const conexao = opcoes.abaId
      ? await conexaoDaAba(perfilId, opcoes.abaId, opcoes.banco)
      : obter(perfilId).conexao

    // Sem conexão própria da aba, o USE prepara a sessão principal.
    if (!opcoes.abaId && opcoes.banco) {
      const identificador = `\`${opcoes.banco.replace(/`/g, '``')}\``
      await conexao.query(`USE ${identificador}`)
    }

    try {
      ;[resultado, campos] = await conexao.query({ sql: sqlEfetivo, rowsAsArray: true })
      break
    } catch (erro) {
      if (opcoes.abaId && tentativa === 0 && ehConexaoFechada(erro)) {
        descartarConexaoAba(perfilId, opcoes.abaId)
        continue
      }
      // Túnel/rede caiu: a sessão inteira (não só a conexão da aba) morreu.
      if (ehFalhaDeConexao(erro)) marcarPerdida(perfilId, erro)
      throw erro
    }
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

  return montarResultado(partes, listaCampos, multiInstrucao, tempoMs, limite, ilimitado)
}

interface AlvoDdl {
  tipo: TipoObjeto
  banco: string
  nome: string
}

/** Lê `nome` ou `banco.nome`, com identificadores entre crases. */
function lerIdentificador(texto: string): { banco?: string; nome: string } | null {
  const partes: string[] = []
  let i = 0

  while (i < texto.length) {
    while (i < texto.length && /\s/.test(texto[i])) i++
    if (i >= texto.length) break

    if (texto[i] === '`') {
      let nome = ''
      i++
      let fechou = false
      while (i < texto.length) {
        if (texto[i] === '`') {
          if (texto[i + 1] === '`') {
            nome += '`'
            i += 2
            continue
          }
          i++
          fechou = true
          break
        }
        nome += texto[i++]
      }
      if (!fechou) return null
      partes.push(nome)
    } else {
      const inicio = i
      while (i < texto.length && /[A-Za-z0-9_$]/.test(texto[i])) i++
      if (i === inicio) return null
      partes.push(texto.slice(inicio, i))
    }

    while (i < texto.length && /\s/.test(texto[i])) i++
    if (texto[i] === '.') {
      i++
      continue
    }
    break
  }

  if (partes.length === 0) return null
  if (partes.length === 1) return { nome: partes[0] }
  return { banco: partes[partes.length - 2], nome: partes[partes.length - 1] }
}

function limparComando(comando: string): string {
  let i = 0
  for (;;) {
    while (i < comando.length && /\s/.test(comando[i])) i++
    if (comando[i] === '-' && comando[i + 1] === '-') {
      const quebra = comando.indexOf('\n', i)
      i = quebra === -1 ? comando.length : quebra + 1
      continue
    }
    if (comando[i] === '#') {
      const quebra = comando.indexOf('\n', i)
      i = quebra === -1 ? comando.length : quebra + 1
      continue
    }
    if (comando[i] === '/' && comando[i + 1] === '*') {
      const fim = comando.indexOf('*/', i + 2)
      i = fim === -1 ? comando.length : fim + 2
      continue
    }
    break
  }
  return comando.slice(i).trim()
}

function alvoDoComando(comando: string, bancoPadrao: string | null): {
  alvo: AlvoDdl
  operacao: 'drop' | 'create'
} | null {
  const texto = limparComando(comando)
  const drop = /^drop\s+(trigger|procedure|function|event|view)\s+(?:if\s+exists\s+)?/i.exec(texto)
  if (drop) {
    const identificador = lerIdentificador(texto.slice(drop[0].length))
    if (!identificador) return null
    const banco = identificador.banco ?? bancoPadrao
    if (!banco) return null
    const tipos: Record<string, TipoObjeto> = {
      trigger: 'trigger',
      procedure: 'procedimento',
      function: 'funcao',
      event: 'evento',
      view: 'view'
    }
    const tipo = tipos[drop[1].toLowerCase()]
    if (!tipo) return null
    return { alvo: { tipo, banco, nome: identificador.nome }, operacao: 'drop' }
  }

  const create = /^create\b[\s\S]*?\b(trigger|procedure|function|event|view)\b\s+/i.exec(texto)
  if (!create) return null

  const identificador = lerIdentificador(texto.slice(create.index + create[0].length))
  if (!identificador) return null
  const banco = identificador.banco ?? bancoPadrao
  if (!banco) return null
  const tipos: Record<string, TipoObjeto> = {
    trigger: 'trigger', procedure: 'procedimento', function: 'funcao',
    event: 'evento', view: 'view'
  }
  const tipo = tipos[create[1].toLowerCase()]
  if (!tipo) return null
  return { alvo: { tipo, banco, nome: identificador.nome }, operacao: 'create' }
}

function chaveAlvo(alvo: AlvoDdl): string {
  return `${alvo.tipo}:${alvo.banco}:${alvo.nome}`
}

async function lerBancoAtual(conexao: { query: (sql: string) => Promise<unknown> }): Promise<string | null> {
  try {
    const [linhas] = (await conexao.query('SELECT DATABASE() AS banco')) as [
      Array<{ banco?: string | null }>
    ]
    return linhas[0]?.banco ?? null
  } catch {
    return null
  }
}

async function definicaoDoObjeto(
  conexao: { query: (sql: string) => Promise<unknown> },
  alvo: AlvoDdl
): Promise<string | null> {
  try {
    const [linhas] = (await conexao.query(
      `SHOW CREATE ${VERBO_DDL[alvo.tipo]} ${identificadorDdl(alvo.banco, alvo.nome)}`
    )) as [Array<Record<string, unknown>>]
    const linha = linhas[0]
    if (!linha) return null
    const definicao = Object.values(linha).find(
      (valor) => typeof valor === 'string' && /^CREATE\b/i.test(valor)
    )
    return definicao
      ? String(definicao).trim().replace(/;+$/, '')
      : null
  } catch {
    // O objeto pode não existir ou o usuário pode não ter SHOW CREATE.
    return null
  }
}

function comandosDoScript(sql: string): string[] {
  // Scripts que usam DELIMITER precisam do divisor incremental. Sem a
  // diretiva, o divisor de declarações já entende BEGIN...END e mantém os
  // pontos e vírgulas internos de rotinas/triggers dentro do comando.
  if (!/^\s*delimiter\b/im.test(sql)) {
    return dividirDeclaracoes(sql)
      .map((declaracao) => sql.slice(declaracao.inicio, declaracao.fim).trim())
      .filter((comando) => temCodigo(comando))
  }

  const divisor = new DivisorSql()
  const comandos = divisor.adicionar(sql)
  const restante = divisor.finalizar()
  if (restante) comandos.push({ tipo: 'sql', valor: restante })
  return comandos
    .filter((comando) => comando.tipo === 'sql')
    .map((comando) => comando.valor)
}

/**
 * Executa um script de arquivo dividindo comandos com DELIMITER e guardando
 * snapshots de rotinas/triggers/eventos/views antes de qualquer DROP. Se uma
 * instrução falhar, recria os objetos removidos a partir dos snapshots.
 */
export async function executarScriptSeguro(
  perfilId: string,
  sql: string,
  opcoes: OpcoesConsulta
): Promise<ResultadoConsulta> {
  const conexao = opcoes.abaId
    ? await conexaoDaAba(perfilId, opcoes.abaId, opcoes.banco)
    : obter(perfilId).conexao

  if (!opcoes.abaId && opcoes.banco) {
    await conexao.query(
      `USE \`${opcoes.banco.replace(/`/g, '``')}\``
    )
  }

  const comandos = comandosDoScript(sql)
  let bancoAtual = opcoes.banco ?? (await lerBancoAtual(conexao))
  const bancoInicial = bancoAtual
  const snapshots = new Map<string, { alvo: AlvoDdl; definicao: string }>()
  const alvos = new Map<string, AlvoDdl>()

  // Pré-voo: descobre alvos e captura a definição existente antes de executar.
  for (const comando of comandos) {
    const texto = limparComando(comando)
    const use = /^use\s+/i.exec(texto)
    if (use) {
      const identificador = lerIdentificador(texto.slice(use[0].length))
      if (identificador) bancoAtual = identificador.banco ?? bancoAtual
      continue
    }

    const alvo = alvoDoComando(texto, bancoAtual)
    if (!alvo) continue
    const chave = chaveAlvo(alvo.alvo)
    alvos.set(chave, alvo.alvo)

    if (!snapshots.has(chave)) {
      const definicao = await definicaoDoObjeto(conexao, alvo.alvo)
      if (definicao) snapshots.set(chave, { alvo: alvo.alvo, definicao })
    }
  }

  bancoAtual = opcoes.banco ?? (await lerBancoAtual(conexao))
  const tocados = new Set<string>()
  const inicio = performance.now()
  let comandosExecutados = 0
  let progressoExecutadas = 0
  let progressoSucessos = 0
  let progressoFalhas = 0
  const erros: ErroInstrucao[] = []
  let restantes = 0
  let falhaFatal: unknown = null
  // Erro idempotente de ALTER entra no painel, mas não pede restauração.
  let erroExigeRestauracao = false

  // Como no lote normal: erro de instrução não para o script — registra e
  // segue. Cancelamento (KILL) e queda de conexão interrompem (sem
  // registrar a instrução interrompida como falha).
  for (let indice = 0; indice < comandos.length; indice++) {
    const comando = comandos[indice]
    const texto = limparComando(comando)
    const previa = previaLote(texto || comando)
    const inicioComando = performance.now()
    const use = /^use\s+/i.exec(texto)
    if (use) {
      const identificador = lerIdentificador(texto.slice(use[0].length))
      if (identificador) bancoAtual = identificador.banco ?? bancoAtual
    }

    emitirProgressoLote(perfilId, opcoes, comandos.length, inicio, {
      etapa: 'inicio',
      indice,
      declaracao: previa,
      executadas: progressoExecutadas,
      sucessos: progressoSucessos,
      falhas: progressoFalhas
    })

    const alvo = alvoDoComando(texto, bancoAtual)
    let sucessoComando = false
    let canceladoComando = false
    let parar = false
    try {
      await conexao.query({ sql: comando, rowsAsArray: true })
      comandosExecutados++
      progressoSucessos += 1
      sucessoComando = true
      if (alvo) tocados.add(chaveAlvo(alvo.alvo))
    } catch (falha) {
      const benigno = ehAlterIdempotente(texto, falha)
      const codigo = (falha as { code?: string })?.code
      if (codigo === 'ER_QUERY_INTERRUPTED') {
        restantes = comandos.length - indice
        canceladoComando = true
        parar = true
      } else {
        erros.push({
          indice,
          declaracao: previaDeclaracao(comando),
          mensagem: falha instanceof Error ? falha.message : String(falha)
        })
        progressoFalhas += 1
        if (!benigno) erroExigeRestauracao = true
        if (ehFalhaDeConexao(falha)) {
          falhaFatal = falha
          restantes = comandos.length - indice - 1
          parar = true
        }
      }
    }

    if (!canceladoComando) {
      progressoExecutadas += 1
      emitirProgressoLote(perfilId, opcoes, comandos.length, inicio, {
        etapa: 'fim',
        indice,
        declaracao: previa,
        sucesso: sucessoComando,
        duracaoMs: Math.max(0, Math.round(performance.now() - inicioComando)),
        executadas: progressoExecutadas,
        sucessos: progressoSucessos,
        falhas: progressoFalhas
      })
    }
    if (parar) break
  }

  const restaurarTocados = async (): Promise<{
    restaurados: string[]
    falhas: string[]
  }> => {
    const restaurados: string[] = []
    const falhas: string[] = []

    for (const chave of [...tocados].reverse()) {
      const alvo = alvos.get(chave)
      if (!alvo) continue
      const snapshot = snapshots.get(chave)

      try {
        for (const comando of comandosRestauracao(alvo, snapshot?.definicao)) {
          await conexao.query(comando)
        }
        if (snapshot) {
          restaurados.push(`${alvo.tipo} ${alvo.banco}.${alvo.nome}`)
        }
      } catch (erro) {
        falhas.push(
          `${alvo.tipo} ${alvo.banco}.${alvo.nome}: ${
            erro instanceof Error ? erro.message : String(erro)
          }`
        )
      }
    }

    // Devolve a conexão ao banco de contexto da aba depois da recuperação.
    if (bancoInicial) {
      try {
        await conexao.query(`USE \`${bancoInicial.replace(/`/g, '``')}\``)
      } catch {
        // A conexão pode ter caído durante o erro; nada a restaurar.
      }
    }

    return { restaurados, falhas }
  }

  // Houve erro (ou interrupção) com objetos tocados: restaura antes de
  // responder. Se a restauração falhar, mantém o erro composto de antes.
  if ((erroExigeRestauracao || restantes > 0) && tocados.size > 0) {
    const { falhas } = await restaurarTocados()
    if (falhas.length > 0) {
      const detalhe =
        falhaFatal instanceof Error
          ? falhaFatal.message
          : erros[0]
            ? `${erros[0].mensagem}`
            : textoInterrompido(restantes)
      const cabecalho = traduzir(idiomaAtual(), 'script.safeRestoreFailed')
      const restauracao = `\n\n${falhas.join('\n')}`
      const backups = [...tocados]
        .map((chave) => snapshots.get(chave))
        .filter((item): item is { alvo: AlvoDdl; definicao: string } => Boolean(item))
        .map(
          (item) =>
            `-- ${item.alvo.tipo} ${item.alvo.banco}.${item.alvo.nome}\n${item.definicao};`
        )
        .join('\n\n')

      throw new Error(
        `${cabecalho}\n\n${detalhe}${restauracao}` +
          (backups ? `\n\n${traduzir(idiomaAtual(), 'script.safeBackup')}\n${backups}` : '')
      )
    }
  }

  if (falhaFatal) {
    if (ehFalhaDeConexao(falhaFatal)) marcarPerdida(perfilId, falhaFatal)
    throw falhaFatal
  }

  return {
    colunas: [],
    linhas: [],
    linhasAfetadas: null,
    aviso:
      erros.length === 0 && comandosExecutados > 1
        ? traduzir(idiomaAtual(), 'query.commandsNoRows', { n: comandosExecutados })
        : undefined,
    tempoMs: Math.round(performance.now() - inicio),
    comandos: comandos.length,
    truncado: false,
    ...(erros.length > 0 ? { erros } : {}),
    ...(restantes > 0 ? { restantes } : {})
  }
}

function textoInterrompido(restantes: number): string {
  return `${restantes} instrução(ões) não executada(s) (cancelado ou conexão perdida).`
}
