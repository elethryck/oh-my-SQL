import { randomUUID } from 'node:crypto'
import type { Connection } from 'mysql2/promise'
import { idiomaAtual } from '../config'
import {
  classificarResultadoCheck,
  lerLinhasManutencao,
  podeTentarReparo,
  severidadeLinhaManutencao,
  sqlCheckTabela,
  sqlManutencaoTabela,
  validarOpcaoReparo,
  validarProfundidade,
  type LinhaManutencaoTabela
} from '../../shared/diagnostico-banco'
import { schemaDoSistema } from '../../shared/exclusao-arvore'
import { traduzir } from '../../shared/i18n'
import { ehConexaoFechada } from '../../shared/sql-versao'
import type {
  MensagemManutencaoTabela,
  PedidoDiagnosticoBanco,
  PedidoManutencaoTabelas,
  ProgressoDiagnostico,
  ResultadoDiagnosticoBanco,
  ResultadoManutencaoTabelas,
  TabelaDiagnostico,
  VerificacaoTabelaDiagnostico
} from '../../shared/tipos'
import { cancelarAba, conexaoDaAba, fecharConexaoAba, obter } from './sessoes'

interface ExecucaoDiagnostico {
  cancelado: boolean
  conexaoId: string
  abaId: string
}

let execucaoAtiva: ExecucaoDiagnostico | null = null

function mensagemErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro ?? '')
}

/**
 * Cancela o diagnóstico/manutenção em andamento. O KILL QUERY usa a mesma
 * infraestrutura das abas; se o servidor não aceitar, só a conexão dedicada é
 * destruída — a sessão do usuário continua intacta.
 */
export async function cancelarDiagnostico(): Promise<void> {
  const ativa = execucaoAtiva
  if (!ativa) return
  ativa.cancelado = true
  try {
    await cancelarAba(ativa.conexaoId, ativa.abaId)
  } catch {
    // A conexão dedicada já pode ter sido fechada.
  }
}

async function comConexaoDiagnostico<T>(
  conexaoId: string,
  banco: string,
  executar: (
    conexao: Connection,
    estaCancelado: () => boolean
  ) => Promise<T>
): Promise<T> {
  if (execucaoAtiva) {
    throw new Error(traduzir(idiomaAtual(), 'diag.busy'))
  }

  const abaId = `diagnostico-${randomUUID()}`
  const ativa: ExecucaoDiagnostico = {
    cancelado: false,
    conexaoId,
    abaId
  }
  execucaoAtiva = ativa

  try {
    const conexao = await conexaoDaAba(conexaoId, abaId, banco)
    return await executar(conexao, () => ativa.cancelado)
  } finally {
    if (execucaoAtiva === ativa) execucaoAtiva = null
    await fecharConexaoAba(conexaoId, abaId).catch(() => undefined)
  }
}

function identificador(nome: string): string {
  return `\`${nome.replace(/`/g, '``')}\``
}

function lerCampo(
  linha: Record<string, unknown>,
  ...nomes: string[]
): unknown {
  for (const nome of nomes) {
    if (Object.prototype.hasOwnProperty.call(linha, nome)) return linha[nome]
  }
  const minusculas = new Map<string, unknown>()
  for (const [chave, valor] of Object.entries(linha)) {
    minusculas.set(chave.toLowerCase(), valor)
  }
  for (const nome of nomes) {
    const valor = minusculas.get(nome.toLowerCase())
    if (valor !== undefined) return valor
  }
  return undefined
}

function numero(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null
  const convertido = Number(valor)
  return Number.isFinite(convertido) ? convertido : null
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null
  const convertido = String(valor).trim()
  return convertido ? convertido : null
}

function textoData(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null
  if (valor instanceof Date) return valor.toISOString()
  const convertido = String(valor).trim()
  return convertido ? convertido : null
}

async function versaoDoServidor(conexao: Connection): Promise<string> {
  try {
    const [linhas] = await conexao.query('SELECT VERSION() AS versao')
    const registro = (linhas as Array<{ versao?: unknown }>)[0]
    return registro?.versao ? String(registro.versao) : ''
  } catch {
    return ''
  }
}

interface ColetaTabelas {
  tabelas: TabelaDiagnostico[]
  avisos: string[]
}

/**
 * Lê o estado de todas as tabelas base do banco: SHOW TABLE STATUS (engine,
 * tamanho, fragmentação, comentário de crash) + PK existente no
 * information_schema. Não executa CHECK TABLE (isso é ação explícita).
 */
async function coletarTabelas(
  conexao: Connection,
  banco: string
): Promise<ColetaTabelas> {
  const avisos: string[] = []

  const [respostaStatus] = await conexao.query(
    `SHOW TABLE STATUS FROM ${identificador(banco)}`
  )
  const linhasStatus = Array.isArray(respostaStatus)
    ? (respostaStatus as Array<Record<string, unknown>>)
    : []

  let nomesBase: Set<string> | null = null
  try {
    const [linhasBase] = await conexao.query({
      sql: `SELECT TABLE_NAME AS nome
              FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`,
      values: [banco],
      rowsAsArray: true
    })
    nomesBase = new Set(
      (linhasBase as unknown as Array<[string]>).map((linha) =>
        String(linha[0])
      )
    )
  } catch {
    avisos.push(traduzir(idiomaAtual(), 'diag.baseListFallback'))
  }

  let comChavePrimaria: Set<string> | null = null
  try {
    const [linhasPk] = await conexao.query({
      sql: `SELECT DISTINCT TABLE_NAME AS nome
              FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = ? AND INDEX_NAME = 'PRIMARY'`,
      values: [banco],
      rowsAsArray: true
    })
    comChavePrimaria = new Set(
      (linhasPk as unknown as Array<[string]>).map((linha) =>
        String(linha[0])
      )
    )
  } catch {
    avisos.push(traduzir(idiomaAtual(), 'diag.pkUnavailable'))
  }

  const tabelas: TabelaDiagnostico[] = []

  for (const linha of linhasStatus) {
    const nome = String(lerCampo(linha, 'Name') ?? '').trim()
    if (!nome) continue

    const engineBruto = texto(lerCampo(linha, 'Engine'))
    const engine = engineBruto
    const comentario = texto(lerCampo(linha, 'Comment'))

    if (nomesBase) {
      if (!nomesBase.has(nome)) continue
    } else if (engine === null && /^VIEW$/i.test(comentario ?? '')) {
      // Fallback sem information_schema: SHOW TABLE STATUS lista views com
      // Engine nulo e Comment 'VIEW' — não são tabelas para manutenção.
      continue
    }

    tabelas.push({
      nome,
      engine,
      linhas: numero(lerCampo(linha, 'Rows')),
      dataBytes: Math.max(0, numero(lerCampo(linha, 'Data_length')) ?? 0),
      indexBytes: Math.max(0, numero(lerCampo(linha, 'Index_length')) ?? 0),
      dataFree: Math.max(0, numero(lerCampo(linha, 'Data_free')) ?? 0),
      rowFormat: texto(lerCampo(linha, 'Row_format')),
      collation: texto(lerCampo(linha, 'Collation')),
      comentarioStatus: comentario,
      atualizadaEm:
        textoData(lerCampo(linha, 'Update_time')) ??
        textoData(lerCampo(linha, 'Create_time')),
      temChavePrimaria: comChavePrimaria
        ? comChavePrimaria.has(nome)
        : null,
      verificacao: null
    })
  }

  tabelas.sort((a, b) => a.nome.localeCompare(b.nome, undefined, { numeric: true }))
  return { tabelas, avisos }
}

export async function diagnosticarBanco(
  pedido: PedidoDiagnosticoBanco,
  aoProgresso: (progresso: ProgressoDiagnostico) => void
): Promise<ResultadoDiagnosticoBanco> {
  const banco = String(pedido.banco ?? '').trim()
  if (!banco) {
    throw new Error(traduzir(idiomaAtual(), 'diag.noDatabase'))
  }
  if (!pedido.conexaoId) {
    throw new Error(traduzir(idiomaAtual(), 'conn.closed'))
  }

  aoProgresso({ etapa: 'listando' })

  return comConexaoDiagnostico(
    pedido.conexaoId,
    banco,
    async (conexao, estaCancelado) => {
      try {
        const [versao, coleta] = await Promise.all([
          versaoDoServidor(conexao),
          coletarTabelas(conexao, banco)
        ])
        if (estaCancelado()) {
          aoProgresso({ etapa: 'cancelado' })
          return {
            banco,
            tabelas: [],
            versaoServidor: versao,
            avisos: [],
            cancelado: true
          }
        }
        return {
          banco,
          tabelas: coleta.tabelas,
          versaoServidor: versao,
          avisos: coleta.avisos,
          cancelado: false
        }
      } catch (erro) {
        if (estaCancelado()) {
          aoProgresso({ etapa: 'cancelado' })
          return {
            banco,
            tabelas: [],
            versaoServidor: '',
            avisos: [],
            cancelado: true
          }
        }
        throw erro
      }
    }
  )
}

async function rodarComando(
  conexao: Connection,
  sql: string
): Promise<LinhaManutencaoTabela[]> {
  const [resposta] = await conexao.query(sql)
  return lerLinhasManutencao(resposta)
}

export async function executarManutencaoTabelas(
  pedido: PedidoManutencaoTabelas,
  aoProgresso: (progresso: ProgressoDiagnostico) => void
): Promise<ResultadoManutencaoTabelas> {
  const banco = String(pedido.banco ?? '').trim()
  const acao = pedido.acao
  if (!banco) {
    throw new Error(traduzir(idiomaAtual(), 'diag.noDatabase'))
  }
  if (!pedido.conexaoId) {
    throw new Error(traduzir(idiomaAtual(), 'conn.closed'))
  }
  if (!['verificar', 'reparar', 'otimizar', 'analisar'].includes(acao)) {
    throw new Error(traduzir(idiomaAtual(), 'diag.invalidAction'))
  }

  const nomes = [
    ...new Set(
      (Array.isArray(pedido.tabelas) ? pedido.tabelas : [])
        .map((nome) => String(nome ?? '').trim())
        .filter(Boolean)
    )
  ]
  if (nomes.length === 0) {
    throw new Error(traduzir(idiomaAtual(), 'diag.noTablesSelected'))
  }

  const perfil = obter(pedido.conexaoId).perfil
  if (
    perfil.producao &&
    acao !== 'verificar' &&
    pedido.confirmadoProducao !== true
  ) {
    throw new Error(traduzir(idiomaAtual(), 'diag.productionConfirm'))
  }
  if (schemaDoSistema(banco) && acao !== 'verificar') {
    throw new Error(traduzir(idiomaAtual(), 'diag.systemProtected'))
  }

  const profundidade = validarProfundidade(pedido.profundidade)
  const opcaoReparo = validarOpcaoReparo(pedido.opcaoReparo)

  return comConexaoDiagnostico(
    pedido.conexaoId,
    banco,
    async (conexao, estaCancelado) => {
      const avisos: string[] = []
      const mensagens: MensagemManutencaoTabela[] = []
      const verificacoes = new Map<string, VerificacaoTabelaDiagnostico>()

      const cancelado = (): ResultadoManutencaoTabelas => {
        aoProgresso({ etapa: 'cancelado' })
        return {
          banco,
          acao,
          tabelas: [],
          mensagens,
          avisos,
          cancelado: true
        }
      }

      aoProgresso({ etapa: 'listando' })
      let iniciais: ColetaTabelas
      try {
        iniciais = await coletarTabelas(conexao, banco)
      } catch (erro) {
        if (estaCancelado()) return cancelado()
        throw erro
      }
      avisos.push(...iniciais.avisos)
      const mapaInicial = new Map(
        iniciais.tabelas.map((tabela) => [tabela.nome, tabela])
      )

      const executaveis: string[] = []
      for (const nome of nomes) {
        const info = mapaInicial.get(nome)
        if (!info) {
          mensagens.push({
            tabela: nome,
            severidade: 'erro',
            texto: traduzir(idiomaAtual(), 'diag.tableMissing', {
              tabela: nome
            })
          })
          continue
        }
        if (acao === 'reparar' && !podeTentarReparo(info.engine)) {
          mensagens.push({
            tabela: nome,
            severidade: 'aviso',
            texto: traduzir(idiomaAtual(), 'diag.repairUnsupportedSkip', {
              tabela: nome,
              engine: info.engine ?? '—'
            })
          })
          continue
        }
        executaveis.push(nome)
      }

      let interrompido = false

      for (let indice = 0; indice < executaveis.length; indice += 1) {
        const nome = executaveis[indice]
        if (estaCancelado()) {
          interrompido = true
          break
        }

        aoProgresso({
          etapa: 'executando',
          acao,
          tabela: nome,
          indice: indice + 1,
          total: executaveis.length
        })

        const agora = new Date().toISOString()
        try {
          if (acao === 'verificar') {
            const linhas = await rodarComando(
              conexao,
              sqlManutencaoTabela(banco, nome, 'verificar', { profundidade })
            )
            verificacoes.set(nome, {
              profundidade,
              achados: classificarResultadoCheck(linhas),
              executadoEm: agora
            })
          } else if (acao === 'reparar') {
            const linhasReparo = await rodarComando(
              conexao,
              sqlManutencaoTabela(banco, nome, 'reparar', { opcaoReparo })
            )
            for (const linha of linhasReparo) {
              mensagens.push({
                tabela: nome,
                severidade: severidadeLinhaManutencao(linha),
                texto: linha.texto
              })
            }
            if (estaCancelado()) {
              interrompido = true
              break
            }
            // Confere a tabela depois de reparar para atualizar o estado.
            const linhasCheck = await rodarComando(
              conexao,
              sqlCheckTabela(banco, nome, profundidade)
            )
            verificacoes.set(nome, {
              profundidade,
              achados: classificarResultadoCheck(linhasCheck),
              executadoEm: new Date().toISOString()
            })
          } else {
            const linhas = await rodarComando(
              conexao,
              sqlManutencaoTabela(banco, nome, acao, {
                profundidade,
                opcaoReparo
              })
            )
            for (const linha of linhas) {
              mensagens.push({
                tabela: nome,
                severidade: severidadeLinhaManutencao(linha),
                texto: linha.texto
              })
            }
          }
        } catch (erro) {
          if (estaCancelado()) {
            interrompido = true
            break
          }
          const textoErro = mensagemErro(erro)
          if (acao === 'verificar' || acao === 'reparar') {
            verificacoes.set(nome, {
              profundidade,
              achados: [
                {
                  codigo: 'acao_erro',
                  severidade: 'erro',
                  detalhe: textoErro
                }
              ],
              executadoEm: agora
            })
          } else {
            mensagens.push({
              tabela: nome,
              severidade: 'erro',
              texto: textoErro
            })
          }
          if (ehConexaoFechada(erro)) {
            avisos.push(textoErro)
            interrompido = true
            break
          }
        }
      }

      if (interrompido || estaCancelado()) return cancelado()

      aoProgresso({ etapa: 'finalizando' })
      let finais: ColetaTabelas
      try {
        finais = await coletarTabelas(conexao, banco)
      } catch (erro) {
        if (estaCancelado()) return cancelado()
        throw erro
      }
      avisos.push(...finais.avisos)

      const processadas = new Set(executaveis)
      const atualizadas: TabelaDiagnostico[] = []
      for (const info of finais.tabelas) {
        if (!processadas.has(info.nome)) continue
        if (acao === 'verificar' || acao === 'reparar') {
          info.verificacao = verificacoes.get(info.nome) ?? null
        }
        atualizadas.push(info)
      }

      return {
        banco,
        acao,
        tabelas: atualizadas,
        mensagens,
        avisos,
        cancelado: false
      }
    }
  )
}
