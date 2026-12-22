import { randomUUID } from 'node:crypto'
import type { Connection } from 'mysql2/promise'
import { conexaoDaAba, fecharConexaoAba, obterMeta } from '../db/sessoes'
import { listarComplementos, listarObjetos, obterDefinicao } from '../db/metadados'
import type {
  ObjetosDumpSelecionados,
  PedidoCopiarBanco,
  ProgressoDump,
  ResultadoCopiaBanco,
  TipoObjeto
} from '../../shared/tipos'
import {
  dropIfExists,
  identificador,
  qualificado,
  removerDefiner,
  semPontoFinal
} from './sql'
import {
  limiteDoLote,
  loteEstourou,
  tamanhoLinha
} from '../../shared/lote-insercao'

class CopiaCancelada extends Error {}

interface ThreadCopia {
  perfilId: string
  threadId: number
}

interface CopiaAtiva {
  cancelado: boolean
  /** Origem e destino: cancelar mata a consulta das duas conexões dedicadas. */
  threads: ThreadCopia[]
}

let copiaAtiva: CopiaAtiva | null = null

function estaCancelado(): boolean {
  return copiaAtiva?.cancelado === true
}

export function cancelarCopia(): void {
  if (!copiaAtiva) return
  copiaAtiva.cancelado = true
  for (const { perfilId, threadId } of copiaAtiva.threads) {
    try {
      obterMeta(perfilId)
        .query(`KILL QUERY ${Number(threadId)}`)
        .catch(() => undefined)
    } catch {
      // Sessão já fechada: nada a matar.
    }
  }
}

/**
 * Erros que significam "essa conexão morreu" (o servidor derrubou ou o socket
 * caiu). Continuar a cópia só produziria avisos em cascata.
 */
function conexaoPerdida(erro: unknown): boolean {
  const mensagem = erro instanceof Error ? erro.message : String(erro ?? '')
  return /connection is in closed state|connection lost|server has gone away|Packets larger than max_allowed_packet|ER_SERVER_SHUTDOWN|PROTOCOL_CONNECTION_LOST/i.test(
    mensagem
  )
}

// Rotinas antes das views (que podem chamar funções); triggers por último.
const ORDEM: TipoObjeto[] = [
  'tabela',
  'procedimento',
  'funcao',
  'evento',
  'view',
  'trigger'
]

interface ConsultaStream {
  on: (evento: string, ouvinte: (valor: unknown) => void) => void
  stream: () => AsyncIterable<unknown[]> & { destroy?: () => void }
}

function reescreverBanco(sql: string, origem: string, destino: string): string {
  if (origem === destino) return sql

  const de = `\`${origem.replace(/`/g, '``')}\``
  const para = `\`${destino.replace(/`/g, '``')}\``
  return sql.split(de).join(para)
}

function chave(objeto: ObjetosDumpSelecionados): string {
  return `${objeto.tipo}:${objeto.nome}`
}

export async function copiarBanco(
  pedido: PedidoCopiarBanco,
  aoProgresso: (progresso: ProgressoDump) => void
): Promise<ResultadoCopiaBanco> {
  if (
    pedido.perfilOrigem === pedido.perfilDestino &&
    pedido.bancoOrigem === pedido.bancoDestino
  ) {
    throw new Error('A origem e o destino da cópia são o mesmo banco.')
  }

  // Origem e destino em conexões dedicadas: a cópia nunca usa a sessão
  // principal do usuário (um erro de pacote/rede derrubava a conexão dele).
  const conexaoIdCopia = `copia-${randomUUID()}`
  const conexaoIdDestino = `copia-destino-${randomUUID()}`
  const conexaoOrigem = await conexaoDaAba(
    pedido.perfilOrigem,
    conexaoIdCopia,
    pedido.bancoOrigem
  )
  // Sem banco inicial: o destino pode ainda não existir (é criado abaixo).
  const conexaoDestino = await conexaoDaAba(
    pedido.perfilDestino,
    conexaoIdDestino
  ).catch(async (falha) => {
    await fecharConexaoAba(pedido.perfilOrigem, conexaoIdCopia).catch(
      () => undefined
    )
    throw falha
  })
  copiaAtiva = {
    cancelado: false,
    threads: [
      ...(conexaoOrigem.threadId
        ? [{ perfilId: pedido.perfilOrigem, threadId: conexaoOrigem.threadId }]
        : []),
      ...(conexaoDestino.threadId
        ? [{ perfilId: pedido.perfilDestino, threadId: conexaoDestino.threadId }]
        : [])
    ]
  }

  try {
    return await executarCopia(pedido, conexaoOrigem, conexaoDestino, aoProgresso)
  } finally {
    copiaAtiva = null
    await fecharConexaoAba(pedido.perfilOrigem, conexaoIdCopia).catch(
      () => undefined
    )
    await fecharConexaoAba(pedido.perfilDestino, conexaoIdDestino).catch(
      () => undefined
    )
  }
}

async function executarCopia(
  pedido: PedidoCopiarBanco,
  conexaoOrigem: Connection,
  conexaoDestino: Connection,
  aoProgresso: (progresso: ProgressoDump) => void
): Promise<ResultadoCopiaBanco> {
  const avisos: string[] = []
  let linhasCopiadas = 0

  // Rotinas/triggers/eventos vêm dos complementos: filtrar só sobre
  // listarObjetos (tabelas/views) descartava a seleção mesmo vinda da UI.
  const [base, complementos] = await Promise.all([
    listarObjetos(pedido.perfilOrigem, pedido.bancoOrigem),
    listarComplementos(pedido.perfilOrigem, pedido.bancoOrigem).catch(() => [])
  ])
  const todos = [...base, ...complementos]
  const alvo = new Set(pedido.selecionados.map(chave))
  const vistos = new Set<string>()
  const objetos = todos
    .filter((objeto) => {
      const item = { tipo: objeto.tipo, nome: objeto.nome }
      const chaveItem = chave(item)
      if (!alvo.has(chaveItem) || vistos.has(chaveItem)) return false
      vistos.add(chaveItem)
      return true
    })
    .map((objeto) => ({ tipo: objeto.tipo, nome: objeto.nome }))

  if (pedido.copiarTriggers) {
    const [triggers] = await conexaoOrigem.query({
      sql: `SELECT TRIGGER_NAME AS nome, EVENT_OBJECT_TABLE AS tabela
              FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ?`,
      values: [pedido.bancoOrigem]
    })

    const tabelas = new Set(
      objetos.filter((objeto) => objeto.tipo === 'tabela').map((objeto) => objeto.nome)
    )

    for (const trigger of triggers as Array<{ nome: string; tabela: string }>) {
      if (!tabelas.has(trigger.tabela)) continue
      if (!objetos.some((objeto) => objeto.tipo === 'trigger' && objeto.nome === trigger.nome)) {
        objetos.push({ tipo: 'trigger', nome: trigger.nome })
      }
    }
  }

  objetos.sort((a, b) => {
    const ordem = ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo)
    return ordem !== 0 ? ordem : a.nome.localeCompare(b.nome)
  })

  if (objetos.length === 0) {
    throw new Error('Nenhum objeto selecionado para copiar.')
  }

  const estrutura = pedido.modo !== 'dados'
  const dados = pedido.modo !== 'estrutura'
  const total = objetos.length
  let indice = 0

  // Estimativa de linhas para o ETA: TABLE_ROWS é instantâneo (InnoDB é
  // aproximado, daí o rótulo “~”). COUNT(*) exato seria caro e é justamente o
  // que a cópia evita antes de ler.
  let linhasTotal = 0
  if (dados && objetos.some((objeto) => objeto.tipo === 'tabela')) {
    try {
      const [estimativas] = await conexaoOrigem.query({
        sql: `SELECT TABLE_NAME AS nome, TABLE_ROWS AS linhas
                FROM information_schema.TABLES
               WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`,
        values: [pedido.bancoOrigem]
      })
      const marcadas = new Set(
        objetos
          .filter((objeto) => objeto.tipo === 'tabela')
          .map((objeto) => objeto.nome)
      )
      for (const linha of estimativas as Array<{
        nome?: unknown
        linhas?: unknown
      }>) {
        if (!marcadas.has(String(linha.nome ?? ''))) continue
        linhasTotal += Number(linha.linhas ?? 0)
      }
    } catch {
      linhasTotal = 0
    }
  }

  const [esquemaOrigem] = await conexaoOrigem.query({
    sql: `SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
            FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?`,
    values: [pedido.bancoOrigem]
  })

  const [esquemaDestino] = await conexaoDestino.query({
    sql: `SELECT SCHEMA_NAME AS nome FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?`,
    values: [pedido.bancoDestino]
  })

  if ((esquemaDestino as unknown[]).length === 0) {
    const info = (esquemaOrigem as Array<{ charset?: unknown; collation?: unknown }>)[0]
    const charset = info?.charset ? ` DEFAULT CHARACTER SET ${identificador(String(info.charset))}` : ''
    const collation = info?.collation
      ? ` COLLATE ${identificador(String(info.collation))}`
      : ''
    await conexaoDestino.query(
      `CREATE DATABASE IF NOT EXISTS ${identificador(pedido.bancoDestino)}${charset}${collation}`
    )
  }

  const alvoSql = qualificado(pedido.bancoDestino)

  await conexaoDestino.query(`USE ${alvoSql}`)
  await conexaoDestino.query(
    'SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0'
  )

  const executarDestino = async (sql: string): Promise<void> => {
    await conexaoDestino.query(semPontoFinal(sql))
  }

  try {
    if (estrutura && pedido.incluirDrop) {
      // Views e rotinas antes das tabelas; triggers caem junto com a tabela.
      const ordemDrop: TipoObjeto[] = [
        'view',
        'procedimento',
        'funcao',
        'trigger',
        'evento',
        'tabela'
      ]

      for (const tipo of ordemDrop) {
        for (const objeto of objetos.filter((item) => item.tipo === tipo)) {
          try {
            await executarDestino(dropIfExists(tipo, pedido.bancoDestino, objeto.nome))
          } catch (erro) {
            avisos.push(
              `Falha ao remover ${tipo} ${pedido.bancoDestino}.${objeto.nome}: ${
                erro instanceof Error ? erro.message : String(erro)
              }`
            )
          }
        }
      }
    }

    for (const objeto of objetos) {
      if (estaCancelado()) throw new CopiaCancelada()
      indice += 1
      aoProgresso({
        etapa: 'objeto',
        indice,
        total,
        objeto: objeto.nome,
        tipo: objeto.tipo,
        linhas: linhasCopiadas,
        linhasTotal
      })

      try {
        if (objeto.tipo === 'tabela') {
          if (estrutura) {
            const definicao = await obterDefinicao(
              pedido.perfilOrigem,
              pedido.bancoOrigem,
              'tabela',
              objeto.nome
            )
            await executarDestino(reescreverBanco(definicao, pedido.bancoOrigem, pedido.bancoDestino))
          }

          if (dados) {
            const copiadas = await copiarDados(
              pedido,
              conexaoOrigem,
              conexaoDestino,
              objeto.nome,
              aoProgresso,
              avisos,
              indice,
              total,
              linhasTotal,
              linhasCopiadas
            )
            linhasCopiadas += copiadas
          }
        } else if (estrutura) {
          let definicao = await obterDefinicao(
            pedido.perfilOrigem,
            pedido.bancoOrigem,
            objeto.tipo,
            objeto.nome
          )

          definicao = reescreverBanco(
            definicao,
            pedido.bancoOrigem,
            pedido.bancoDestino
          )

          if (pedido.ignorarDefiner) definicao = removerDefiner(definicao)

          await executarDestino(definicao)
        }
      } catch (erro) {
        if (erro instanceof CopiaCancelada || estaCancelado()) throw new CopiaCancelada()
        avisos.push(
          `Falha ao copiar ${objeto.tipo} ${pedido.bancoOrigem}.${objeto.nome}: ${
            erro instanceof Error ? erro.message : String(erro)
          }`
        )
      }
    }

    aoProgresso({ etapa: 'finalizando', indice, total })
    return { objetos: objetos.length, linhas: linhasCopiadas, avisos }
  } catch (erro) {
    if (erro instanceof CopiaCancelada || estaCancelado()) {
      aoProgresso({ etapa: 'cancelado' })
      return {
        objetos: indice,
        linhas: linhasCopiadas,
        avisos: [...avisos, 'Cópia cancelada; o destino pode ter ficado parcial.'],
        cancelado: true
      }
    }
    throw erro
  }
}

async function copiarDados(
  pedido: PedidoCopiarBanco,
  conexaoOrigem: Connection,
  conexaoDestino: Connection,
  tabela: string,
  aoProgresso: (progresso: ProgressoDump) => void,
  avisos: string[],
  indice: number,
  total: number,
  /** Estimativa total (todas as tabelas) e o que já foi copiado antes dela. */
  linhasTotal: number,
  linhasBase: number
): Promise<number> {
  const core = (
    conexaoOrigem as unknown as {
      connection: { query: (opcoes: { sql: string; rowsAsArray: boolean }) => ConsultaStream }
    }
  ).connection

  const consulta = core.query({
    sql: `SELECT * FROM ${qualificado(pedido.bancoOrigem, tabela)}`,
    rowsAsArray: true
  })
  let colunas: string[] = []
  let linhas = 0
  let proximoAviso = 0
  const avisar = (): void => {
    proximoAviso = Date.now() + 250
    aoProgresso({
      etapa: 'linhas',
      objeto: tabela,
      tipo: 'tabela',
      indice,
      total,
      linhas: linhasBase + linhas,
      linhasTotal
    })
  }

  consulta.on('fields', (campos) => {
    colunas = (campos as Array<{ name: string }>).map((campo) => campo.name)
  })

  const fluxo = consulta.stream()
  const alvo = qualificado(pedido.bancoDestino, tabela)

  if (pedido.insercoes === 'bulk') {
    // Lote limitado pelo max_allowed_packet: passar do limite faz o servidor
    // encerrar a conexão ("Packets larger than max_allowed_packet are not
    // allowed"), o que antes derrubava a sessão usada como destino.
    const [pacote] = await conexaoDestino.query(
      'SELECT @@max_allowed_packet AS bytes'
    )
    const limite = limiteDoLote(
      Number((pacote as Array<{ bytes?: unknown }>)[0]?.bytes)
    )
    let lote: unknown[][] = []
    let bytesLote = 0

    const enviar = async (): Promise<void> => {
      if (lote.length === 0) return
      const listaColunas = colunas.map(identificador).join(', ')
      await conexaoDestino.query(`INSERT INTO ${alvo} (${listaColunas}) VALUES ?`, [lote])
      lote = []
      bytesLote = 0
    }

    try {
      for await (const registro of fluxo) {
        if (estaCancelado()) {
          fluxo.destroy?.()
          throw new CopiaCancelada()
        }

        const valores = registro as unknown[]
        const bytes = tamanhoLinha(valores)
        // Uma linha maior que o limite sozinha não tem como ser reduzida:
        // falha aqui, antes de o servidor matar a conexão do lote inteiro.
        if (bytes > limite) {
          throw new Error(
            `linha de ${tabela} ocupa ~${Math.round(bytes / 1024)} KB, acima do lote de ${Math.round(limite / 1024)} KB (max_allowed_packet do destino)`
          )
        }
        if (loteEstourou(bytesLote, bytes, limite)) await enviar()

        lote.push(valores)
        bytesLote += bytes
        linhas += 1

        if (lote.length >= 500) await enviar()
        if (linhas % 1000 === 0 || (linhas % 100 === 0 && Date.now() >= proximoAviso)) {
          avisar()
        }
      }

      await enviar()
    } catch (erro) {
      if (erro instanceof CopiaCancelada || estaCancelado()) throw new CopiaCancelada()
      if (conexaoPerdida(erro)) throw erro
      avisos.push(
        `Falha ao copiar dados de ${pedido.bancoOrigem}.${tabela}: ${
          erro instanceof Error ? erro.message : String(erro)
        }`
      )
    }
    return linhas
  }

  let sqlLinha = ''

  try {
    for await (const registro of fluxo) {
      if (estaCancelado()) {
        fluxo.destroy?.()
        throw new CopiaCancelada()
      }

      if (!sqlLinha) {
        const listaColunas = colunas.map(identificador).join(', ')
        sqlLinha = `INSERT INTO ${alvo} (${listaColunas}) VALUES (${colunas
          .map(() => '?')
          .join(', ')})`
      }

      await conexaoDestino.query(sqlLinha, registro as unknown[])
      linhas += 1

      if (linhas % 1000 === 0 || (linhas % 100 === 0 && Date.now() >= proximoAviso)) {
        avisar()
      }
    }
  } catch (erro) {
    if (erro instanceof CopiaCancelada) throw erro
    if (conexaoPerdida(erro)) throw erro
    avisos.push(
      `Falha ao copiar dados de ${pedido.bancoOrigem}.${tabela}: ${
        erro instanceof Error ? erro.message : String(erro)
      }`
    )
  }

  return linhas
}
