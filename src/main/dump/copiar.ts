import { randomUUID } from 'node:crypto'
import type { Connection } from 'mysql2/promise'
import { conexaoDaAba, fecharConexaoAba, obter, obterMeta } from '../db/sessoes'
import { listarObjetos, obterDefinicao } from '../db/metadados'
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

class CopiaCancelada extends Error {}

interface CopiaAtiva {
  cancelado: boolean
  threadId: number | null
  perfilOrigem: string
}

let copiaAtiva: CopiaAtiva | null = null

function estaCancelado(): boolean {
  return copiaAtiva?.cancelado === true
}

export function cancelarCopia(): void {
  if (!copiaAtiva) return
  copiaAtiva.cancelado = true
  const { threadId, perfilOrigem } = copiaAtiva
  if (threadId) {
    try {
      obterMeta(perfilOrigem)
        .query(`KILL QUERY ${Number(threadId)}`)
        .catch(() => undefined)
    } catch {
      // Sessão já fechada: nada a matar.
    }
  }
}

const ORDEM: TipoObjeto[] = ['tabela', 'view', 'procedimento', 'funcao', 'trigger', 'evento']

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

  const avisos: string[] = []
  let linhasCopiadas = 0
  // Leitura da origem numa conexão dedicada: cancelar mata só ela.
  const conexaoIdCopia = `copia-${randomUUID()}`
  const conexaoOrigem = await conexaoDaAba(
    pedido.perfilOrigem,
    conexaoIdCopia,
    pedido.bancoOrigem
  )
  copiaAtiva = {
    cancelado: false,
    threadId: conexaoOrigem.threadId ?? null,
    perfilOrigem: pedido.perfilOrigem
  }
  const destino = obter(pedido.perfilDestino)

  const todos = await listarObjetos(pedido.perfilOrigem, pedido.bancoOrigem)
  const alvo = new Set(pedido.selecionados.map(chave))
  const objetos = todos
    .filter((objeto) => alvo.has(chave({ tipo: objeto.tipo, nome: objeto.nome })))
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

  const [esquemaOrigem] = await conexaoOrigem.query({
    sql: `SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
            FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?`,
    values: [pedido.bancoOrigem]
  })

  const [esquemaDestino] = await destino.conexao.query({
    sql: `SELECT SCHEMA_NAME AS nome FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?`,
    values: [pedido.bancoDestino]
  })

  if ((esquemaDestino as unknown[]).length === 0) {
    const info = (esquemaOrigem as Array<{ charset?: unknown; collation?: unknown }>)[0]
    const charset = info?.charset ? ` DEFAULT CHARACTER SET ${identificador(String(info.charset))}` : ''
    const collation = info?.collation
      ? ` COLLATE ${identificador(String(info.collation))}`
      : ''
    await destino.conexao.query(
      `CREATE DATABASE IF NOT EXISTS ${identificador(pedido.bancoDestino)}${charset}${collation}`
    )
  }

  const [bancoAnterior] = await destino.conexao.query({ sql: 'SELECT DATABASE() AS banco' })
  const anterior = (bancoAnterior as Array<{ banco: string | null }>)[0]?.banco ?? null
  const alvoSql = qualificado(pedido.bancoDestino)

  await destino.conexao.query(`USE ${alvoSql}`)
  await destino.conexao.query(
    'SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0'
  )

  const executarDestino = async (sql: string): Promise<void> => {
    await destino.conexao.query(semPontoFinal(sql))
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
      aoProgresso({ etapa: 'objeto', indice, total, objeto: objeto.nome, tipo: objeto.tipo })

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
              objeto.nome,
              aoProgresso,
              avisos,
              indice,
              total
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
  } finally {
    copiaAtiva = null
    await fecharConexaoAba(pedido.perfilOrigem, conexaoIdCopia).catch(
      () => undefined
    )
    await destino.conexao
      .query('SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS')
      .catch(() => undefined)

    if (anterior) {
      await destino.conexao
        .query(`USE ${identificador(anterior)}`)
        .catch(() => undefined)
    }
  }
}

async function copiarDados(
  pedido: PedidoCopiarBanco,
  conexaoOrigem: Connection,
  tabela: string,
  aoProgresso: (progresso: ProgressoDump) => void,
  avisos: string[],
  indice: number,
  total: number
): Promise<number> {
  const destino = obter(pedido.perfilDestino)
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

  consulta.on('fields', (campos) => {
    colunas = (campos as Array<{ name: string }>).map((campo) => campo.name)
  })

  const fluxo = consulta.stream()
  const alvo = qualificado(pedido.bancoDestino, tabela)

  if (pedido.insercoes === 'bulk') {
    let lote: unknown[][] = []

    const enviar = async (): Promise<void> => {
      if (lote.length === 0) return
      const listaColunas = colunas.map(identificador).join(', ')
      await destino.conexao.query(`INSERT INTO ${alvo} (${listaColunas}) VALUES ?`, [lote])
      lote = []
    }

    try {
      for await (const registro of fluxo) {
        if (estaCancelado()) {
          fluxo.destroy?.()
          throw new CopiaCancelada()
        }

        lote.push(registro as unknown[])
        linhas += 1

        if (lote.length >= 500) await enviar()
        if (linhas % 1000 === 0) {
          aoProgresso({ etapa: 'linhas', objeto: tabela, tipo: 'tabela', indice, total, linhas })
        }
      }

      await enviar()
    } catch (erro) {
      if (erro instanceof CopiaCancelada || estaCancelado()) throw new CopiaCancelada()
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

      await destino.conexao.query(sqlLinha, registro as unknown[])
      linhas += 1

      if (linhas % 1000 === 0) {
        aoProgresso({ etapa: 'linhas', objeto: tabela, tipo: 'tabela', indice, total, linhas })
      }
    }
  } catch (erro) {
    if (erro instanceof CopiaCancelada) throw erro
    avisos.push(
      `Falha ao copiar dados de ${pedido.bancoOrigem}.${tabela}: ${
        erro instanceof Error ? erro.message : String(erro)
      }`
    )
  }

  return linhas
}
