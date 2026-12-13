import { app, dialog } from 'electron'
import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import type { Connection } from 'mysql2/promise'
import { mkdir, rename, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { once } from 'node:events'
import type {
  ObjetosDumpSelecionados,
  PedidoDumpBanco,
  ProgressoDump,
  ResultadoDump,
  TipoObjeto
} from '../../shared/tipos'
import { conexaoDaAba, fecharConexaoAba, obterMeta } from '../db/sessoes'
import { listarObjetos, obterDefinicao } from '../db/metadados'
import {
  comDelimiter,
  dropIfExists,
  identificador,
  cabecalhoInsert,
  insertBulk,
  qualificado,
  removerDefiner,
  semPontoFinal,
  valorSql
} from './sql'

class DumpCancelado extends Error {}

/**
 * Lote em memória antes de descarregar no arquivo. Descarrega por tamanho
 * (1 MB) OU por tempo (250 ms), o que vier primeiro: num dump remoto as linhas
 * chegam devagar, e só acumular 8 MB deixava o arquivo parado por minutos sem
 * nenhum sinal de progresso. Medição local (100k linhas, 22 MB): 1 MB ≈ 0,57 s
 * contra 0,56 s de 8 MB — a diferença de escrita é irrelevante.
 */
const TAMANHO_BUFFER = 1024 * 1024
const INTERVALO_DESCARGA_MS = 250

// O dump roda numa conexão dedicada (não na sessão principal): cancelar
// pode matar a query — e até destruir a conexão — sem derrubar a sessão.
// O KILL QUERY via pool de metadados aborta o SELECT no servidor na hora,
// mesmo com o stream parado esperando linhas.
interface DumpAtivo {
  cancelado: boolean
  threadId: number | null
  perfilId: string
}

let dumpAtivo: DumpAtivo | null = null

function estaCancelado(): boolean {
  return dumpAtivo?.cancelado === true
}

export function cancelarDump(): void {
  if (!dumpAtivo) return
  dumpAtivo.cancelado = true
  const { threadId, perfilId } = dumpAtivo
  if (threadId) {
    try {
      obterMeta(perfilId)
        .query(`KILL QUERY ${Number(threadId)}`)
        .catch(() => undefined)
    } catch {
      // Sessão já fechada: nada a matar.
    }
  }
}

const ORDEM: TipoObjeto[] = ['tabela', 'view', 'procedimento', 'funcao', 'trigger', 'evento']

function carimbo(): string {
  const agora = new Date()
  const dois = (n: number): string => String(n).padStart(2, '0')
  return `${agora.getFullYear()}${dois(agora.getMonth() + 1)}${dois(agora.getDate())}-${dois(agora.getHours())}${dois(agora.getMinutes())}${dois(agora.getSeconds())}`
}

function escreverLinha(valor: unknown): string {
  return valor === null || valor === undefined ? '' : String(valor)
}

interface Escritor {
  escrever: (texto: string) => Promise<void>
  fechar: () => Promise<void>
  destruir: () => void
}

function criarEscritor(caminho: string): Escritor {
  const fluxo = createWriteStream(caminho, {
    encoding: 'utf8',
    highWaterMark: 1024 * 1024
  })
  let falha: Error | null = null

  fluxo.on('error', (erro) => {
    falha = erro
  })

  return {
    async escrever(texto: string): Promise<void> {
      if (falha) throw falha
      if (estaCancelado()) throw new DumpCancelado()
      if (!fluxo.write(texto)) await once(fluxo, 'drain')
      if (falha) throw falha
    },
    async fechar(): Promise<void> {
      await new Promise<void>((resolver, rejeitar) => {
        fluxo.end(() => (falha ? rejeitar(falha) : resolver()))
      })
    },
    destruir(): void {
      fluxo.destroy()
    }
  }
}

interface ConsultaStream {
  on: (evento: string, ouvinte: (valor: unknown) => void) => void
  stream: () => AsyncIterable<unknown[]> & { destroy?: () => void }
}

interface LinhaObjeto extends ObjetosDumpSelecionados {
  nome: string
  tipo: TipoObjeto
}

/** Dump de um banco em .sql, com streaming e progresso. */
export async function exportarBanco(
  pedido: PedidoDumpBanco,
  aoProgresso: (progresso: ProgressoDump) => void
): Promise<ResultadoDump> {
  const avisos: string[] = []

  const todos = await listarObjetos(pedido.perfilId, pedido.banco)
  const alvo = new Set(
    pedido.opcoes.selecionados.map((objeto) => `${objeto.tipo}:${objeto.nome}`)
  )

  const objetos: LinhaObjeto[] = todos
    .filter((objeto) => alvo.has(`${objeto.tipo}:${objeto.nome}`))
    .map((objeto) => ({ tipo: objeto.tipo, nome: objeto.nome }))
    .sort((a, b) => {
      const ordem = ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo)
      return ordem !== 0 ? ordem : a.nome.localeCompare(b.nome)
    })

  if (objetos.length === 0) {
    throw new Error('Nenhum objeto selecionado para o dump.')
  }

  const nomeArquivo = `${pedido.banco}-${carimbo()}.sql`
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'SQL dump',
    defaultPath: join(app.getPath('documents'), nomeArquivo),
    filters: [{ name: 'SQL', extensions: ['sql'] }]
  })

  if (canceled || !filePath) return { caminho: null, avisos: [] }

  await mkdir(dirname(filePath), { recursive: true })
  const conexaoIdDump = `dump-${randomUUID()}`
  const conexao = await conexaoDaAba(pedido.perfilId, conexaoIdDump, pedido.banco)
  dumpAtivo = {
    cancelado: false,
    threadId: conexao.threadId ?? null,
    perfilId: pedido.perfilId
  }
  const temporario = `${filePath}.tmp`
  const escritor = criarEscritor(temporario)

  const estrutura = pedido.opcoes.modo !== 'dados'
  const dados = pedido.opcoes.modo !== 'estrutura'
  const total = objetos.length
  let indice = 0

  let ultimoEnvio = 0
  let ultimaChave = ''
  const progresso = (extra: Partial<ProgressoDump>): void => {
    const chave = `${extra.etapa ?? ''}:${extra.objeto ?? ''}:${extra.tipo ?? ''}`
    const agora = Date.now()
    if (chave !== ultimaChave || agora - ultimoEnvio >= 200) {
      ultimaChave = chave
      ultimoEnvio = agora
      aoProgresso({ etapa: 'objeto', indice, total, ...extra })
    }
  }

  try {
    let versao = ''
    if (pedido.opcoes.incluirVersao) {
      const [linhas] = await conexao.query({ sql: 'SELECT VERSION() AS versao' })
      versao = escreverLinha((linhas as Array<{ versao: unknown }>)[0]?.versao)
    }

    const [caracteres] = await conexao.query(
      'SELECT @@character_set_connection AS cs'
    )
    const charset =
      String((caracteres as Array<{ cs?: string }>)[0]?.cs ?? '').startsWith(
        'utf8mb4'
      )
        ? 'utf8mb4'
        : 'utf8'

    await escritor.escrever('-- oh-my-SQL SQL dump\n')
    await escritor.escrever(`-- Banco: ${pedido.banco}\n`)
    if (versao) await escritor.escrever(`-- Servidor: ${versao}\n`)
    await escritor.escrever(`-- Gerado em: ${new Date().toISOString()}\n`)
    await escritor.escrever('--\n\n')
    await escritor.escrever(`SET NAMES ${charset};\n`)

    if (pedido.opcoes.maxAllowedPacketMb && pedido.opcoes.maxAllowedPacketMb > 0) {
      const bytes = Math.round(pedido.opcoes.maxAllowedPacketMb * 1024 * 1024)
      await escritor.escrever(
        '-- Aumenta o limite para os INSERTs deste dump\n' +
          'SET @OLD_MAX_ALLOWED_PACKET = @@GLOBAL.max_allowed_packet;\n' +
          `SET GLOBAL max_allowed_packet = ${bytes};\n`
      )
    }

    if (pedido.opcoes.fkChecks) {
      await escritor.escrever(
        'SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0;\n'
      )
    }

    if (pedido.opcoes.incluirCreateDatabase) {
      const [esquema] = await conexao.query({
        sql: `SELECT DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation
                FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?`,
        values: [pedido.banco]
      })
      const info = (esquema as Array<{ charset?: unknown; collation?: unknown }>)[0]
      const charset = info?.charset ? ` DEFAULT CHARACTER SET ${identificador(String(info.charset))}` : ''
      const collation = info?.collation
        ? ` COLLATE ${identificador(String(info.collation))}`
        : ''
      await escritor.escrever(
        `CREATE DATABASE IF NOT EXISTS ${identificador(pedido.banco)}${charset}${collation};\n`
      )
    }

    if (pedido.opcoes.incluirUse) {
      await escritor.escrever(`USE ${identificador(pedido.banco)};\n`)
    }

    await escritor.escrever('\n')

    for (const objeto of objetos) {
      if (estaCancelado()) throw new DumpCancelado()
      // indice = objetos já concluídos: começa em 0/total (a seleção real).
      progresso({ objeto: objeto.nome, tipo: objeto.tipo })

      const tabela = qualificado(pedido.banco, objeto.nome)

      try {
        if (objeto.tipo === 'tabela') {
          if (estrutura) {
            const definicao = await obterDefinicao(
              pedido.perfilId,
              pedido.banco,
              'tabela',
              objeto.nome
            )
            if (pedido.opcoes.incluirDrop) {
              await escritor.escrever(dropIfExists('tabela', pedido.banco, objeto.nome))
            }
            await escritor.escrever(`${semPontoFinal(definicao)};\n\n`)
          }

          if (dados) {
            await escreverDados(
              escritor,
              pedido,
              conexao,
              objeto.nome,
              tabela,
              progresso,
              avisos
            )
          }
        } else if (objeto.tipo === 'view') {
          if (estrutura) {
            let definicao = await obterDefinicao(
              pedido.perfilId,
              pedido.banco,
              'view',
              objeto.nome
            )
            if (pedido.opcoes.ignorarDefiner) definicao = removerDefiner(definicao)

            if (pedido.opcoes.incluirDrop) {
              await escritor.escrever(dropIfExists('view', pedido.banco, objeto.nome))
            }
            await escritor.escrever(`${semPontoFinal(definicao)};\n\n`)
          }
        } else if (estrutura) {
          let definicao = await obterDefinicao(
            pedido.perfilId,
            pedido.banco,
            objeto.tipo,
            objeto.nome
          )
          if (pedido.opcoes.ignorarDefiner) definicao = removerDefiner(definicao)

          let bloco = ''
          if (pedido.opcoes.incluirDrop) {
            bloco += dropIfExists(objeto.tipo, pedido.banco, objeto.nome)
          }
          bloco += comDelimiter(definicao)
          await escritor.escrever(bloco)
          await escritor.escrever('\n')
        }
      } catch (erro) {
        if (erro instanceof DumpCancelado || estaCancelado()) {
          throw new DumpCancelado()
        }
        avisos.push(
          `Falha ao exportar ${objeto.tipo} ${pedido.banco}.${objeto.nome}: ${
            erro instanceof Error ? erro.message : String(erro)
          }`
        )
      }
      indice += 1
    }

    if (pedido.opcoes.maxAllowedPacketMb && pedido.opcoes.maxAllowedPacketMb > 0) {
      await escritor.escrever(
        'SET GLOBAL max_allowed_packet = @OLD_MAX_ALLOWED_PACKET;\n'
      )
    }

    if (pedido.opcoes.fkChecks) {
      await escritor.escrever('SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS;\n')
    }
    await escritor.escrever('\n-- Fim do dump\n')

    aoProgresso({ etapa: 'finalizando', indice, total })
    await escritor.fechar()
    await rename(temporario, filePath)
    return { caminho: filePath, avisos }
  } catch (erro) {
    escritor.destruir()
    await unlink(temporario).catch(() => undefined)

    if (erro instanceof DumpCancelado || estaCancelado()) {
      aoProgresso({ etapa: 'cancelado' })
      return { caminho: null, avisos, cancelado: true }
    }

    throw erro
  } finally {
    dumpAtivo = null
    await fecharConexaoAba(pedido.perfilId, conexaoIdDump).catch(
      () => undefined
    )
  }
}

async function escreverDados(
  escritor: Escritor,
  pedido: PedidoDumpBanco,
  conexao: Connection,
  nomeTabela: string,
  tabelaSql: string,
  progresso: (extra: Partial<ProgressoDump>) => void,
  avisos: string[]
): Promise<void> {
  const core = (
    conexao as unknown as {
      connection: { query: (opcoes: { sql: string; rowsAsArray: boolean }) => ConsultaStream }
    }
  ).connection

  const consulta = core.query({ sql: `SELECT * FROM ${tabelaSql}`, rowsAsArray: true })
  let colunas: string[] = []
  let linhas = 0

  consulta.on('fields', (campos) => {
    colunas = (campos as Array<{ name: string }>).map((campo) => campo.name)
  })

  // O servidor pode levar minutos até a primeira linha (tabela grande, link
  // remoto): avisa que a leitura começou para a UI não parecer travada.
  progresso({ etapa: 'consultando', objeto: nomeTabela, tipo: 'tabela', linhas: 0 })

  const fluxo = consulta.stream()

  if (pedido.opcoes.insercoes === 'bulk') {
    let lote: string[][] = []
    let tamanho = 0

    const despejar = async (): Promise<void> => {
      if (lote.length === 0) return
      await escritor.escrever(
        insertBulk(
          tabelaSql,
          colunas,
          lote.map((valores) => valores.join(', '))
        )
      )
      lote = []
      tamanho = 0
    }

    try {
      let ultimaDescarga = Date.now()
      for await (const registro of fluxo) {
        if (estaCancelado()) {
          fluxo.destroy?.()
          throw new DumpCancelado()
        }

        const valores = (registro as unknown[]).map((valor) =>
          valorSql(valor, pedido.opcoes.converterBlobHex)
        )
        lote.push(valores)
        tamanho += valores.join(', ').length + 1
        linhas += 1

        const agora = Date.now()
        if (
          lote.length >= 500 ||
          tamanho >= TAMANHO_BUFFER ||
          agora - ultimaDescarga >= INTERVALO_DESCARGA_MS
        ) {
          await despejar()
          ultimaDescarga = agora
        }
        if (linhas === 1 || linhas % 1000 === 0) {
          progresso({ linhas, objeto: nomeTabela, tipo: 'tabela' })
        }
      }

      await despejar()
    } catch (erro) {
      if (erro instanceof DumpCancelado || estaCancelado()) {
        throw new DumpCancelado()
      }
      avisos.push(
        `Falha ao ler os dados de ${pedido.banco}.${nomeTabela}: ${
          erro instanceof Error ? erro.message : String(erro)
        }`
      )
    }
    return
  }

  // Modo linha: acumula em memória e descarrega em bloco (o formato de
  // saída é o mesmo, uma linha por INSERT) — escrever por linha custava um
  // await e a reconstrução do cabeçalho a cada registro.
  let buffer = ''
  let cabecalho: string | null = null
  let ultimaDescarga = Date.now()
  try {
    for await (const registro of fluxo) {
      if (estaCancelado()) {
        fluxo.destroy?.()
        throw new DumpCancelado()
      }

      cabecalho ??= cabecalhoInsert(tabelaSql, colunas)
      const valores = (registro as unknown[]).map((valor) =>
        valorSql(valor, pedido.opcoes.converterBlobHex)
      )
      buffer += `${cabecalho} (${valores.join(', ')});\n`
      linhas += 1

      const agora = Date.now()
      if (
        buffer.length >= TAMANHO_BUFFER ||
        agora - ultimaDescarga >= INTERVALO_DESCARGA_MS
      ) {
        await escritor.escrever(buffer)
        buffer = ''
        ultimaDescarga = agora
      }
      // Primeira linha avisa na hora; depois, de 1000 em 1000.
      if (linhas === 1 || linhas % 1000 === 0) {
        progresso({ linhas, objeto: nomeTabela, tipo: 'tabela' })
      }
    }
    if (buffer) await escritor.escrever(buffer)
  } catch (erro) {
    if (erro instanceof DumpCancelado || estaCancelado()) {
      throw new DumpCancelado()
    }
    avisos.push(
      `Falha ao ler os dados de ${pedido.banco}.${nomeTabela}: ${
        erro instanceof Error ? erro.message : String(erro)
      }`
    )
  }
}
