import { salvarDialogoNativo } from '../dialogo-nativo-electron'
import { janelaDoDialogo, perguntarMensagem } from '../mensagem-app'
import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { appendFile } from 'node:fs/promises'
import type { Connection } from 'mysql2/promise'
import { mkdir, rename, unlink } from 'node:fs/promises'
import { dirname } from 'node:path'
import { once } from 'node:events'
import type {
  ObjetosDumpSelecionados,
  PedidoDumpBanco,
  ProgressoDump,
  ResultadoDump,
  TipoObjeto
} from '../../shared/tipos'
import { conexaoDaAba, fecharConexaoAba, obterMeta } from '../db/sessoes'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'
import { caminhoInicial, lembrarPasta } from '../pastas'
import {
  listarComplementos,
  listarObjetos,
  obterDefinicao
} from '../db/metadados'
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
/** Descarga no arquivo: por tamanho ou a cada 5 s (menos syscalls). */
const INTERVALO_DESCARGA_MS = 5000
/** Progresso na tela: independe da descarga, para o contador não congelar. */
const INTERVALO_PROGRESSO_MS = 500


/** Diagnóstico opcional (OHMY_DUMP_DEBUG=1): taxa de leitura/escrita. */
const DEPURAR_DUMP = process.env.OHMY_DUMP_DEBUG === '1'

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
  /** Bytes gravados até agora. */
  bytes: () => number
}

function criarEscritor(caminho: string): Escritor {
  const fluxo = createWriteStream(caminho, {
    encoding: 'utf8',
    highWaterMark: 1024 * 1024
  })
  let falha: Error | null = null
  let gravados = 0

  fluxo.on('error', (erro) => {
    falha = erro
  })

  return {
    async escrever(texto: string): Promise<void> {
      if (falha) throw falha
      if (estaCancelado()) throw new DumpCancelado()
      gravados += texto.length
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
    },
    bytes(): number {
      return gravados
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

  // Tabelas/views vêm do SHOW FULL TABLES; rotinas, triggers e eventos do
  // information_schema (IPC separado da árvore). O dump precisa dos dois.
  const [tabelasViews, complementos] = await Promise.all([
    listarObjetos(pedido.perfilId, pedido.banco),
    listarComplementos(pedido.perfilId, pedido.banco).catch(() => [])
  ])
  const todos = [...tabelasViews, ...complementos]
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
  const { canceled, filePath } = await salvarDialogoNativo({
    title: 'SQL dump',
    defaultPath: caminhoInicial('dump', nomeArquivo),
    filters: [{ name: 'SQL', extensions: ['sql'] }]
  })

  if (canceled || !filePath) return { caminho: null, avisos: [] }
  lembrarPasta('dump', filePath)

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

  // Estimativa de linhas para o ETA: TABLE_ROWS é instantâneo (o InnoDB é
  // aproximado, por isso o rótulo “~”). COUNT(*) exato seria caro em tabela
  // grande e é justamente o que queremos evitar aqui.
  let linhasTotal = 0
  try {
    const tabelas = objetos
      .filter((objeto) => objeto.tipo === 'tabela')
      .map((objeto) => objeto.nome)
    if (tabelas.length > 0 && pedido.opcoes.modo !== 'estrutura') {
      const [estimativas] = await conexao.query({
        sql: `SELECT TABLE_NAME AS nome, TABLE_ROWS AS linhas
                FROM information_schema.TABLES
               WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`,
        values: [pedido.banco]
      })
      const marcadas = new Set(tabelas)
      for (const linha of estimativas as Array<{ nome?: unknown; linhas?: unknown }>) {
        if (!marcadas.has(String(linha.nome ?? ''))) continue
        linhasTotal += Number(linha.linhas ?? 0)
      }
    }
  } catch {
    linhasTotal = 0
  }

  let ultimoEnvio = 0
  let ultimaChave = ''
  const progresso = (extra: Partial<ProgressoDump>): void => {
    const chave = `${extra.etapa ?? ''}:${extra.objeto ?? ''}:${extra.tipo ?? ''}`
    const agora = Date.now()
    if (chave !== ultimaChave || agora - ultimoEnvio >= 200) {
      ultimaChave = chave
      ultimoEnvio = agora
      aoProgresso({ etapa: 'objeto', indice, total, linhasTotal, ...extra })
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
    const cancelada = erro instanceof DumpCancelado || estaCancelado()

    if (cancelada) {
      // Fecha o arquivo antes de perguntar: dá para manter o que já foi
      // gravado (com um trailer avisando que o dump foi interrompido).
      try {
        await escritor.fechar()
      } catch {
        escritor.destruir()
      }

      const manter = await confirmarParcial(filePath)
      if (manter) {
        await appendFile(
          temporario,
          '\n-- Dump interrompido pelo usuário (arquivo parcial)\n-- Fim do dump\n',
          'utf8'
        ).catch(() => undefined)
        await rename(temporario, filePath).catch(() => undefined)
        aoProgresso({ etapa: 'cancelado' })
        return { caminho: filePath, avisos, cancelado: true, parcial: true }
      }
    }

    escritor.destruir()
    await unlink(temporario).catch(() => undefined)

    if (cancelada) {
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

/** Pergunta se mantém o arquivo parcial; padrão é manter. */
async function confirmarParcial(destino: string): Promise<boolean> {
  const idioma = idiomaAtual()
  const resposta = await perguntarMensagem(janelaDoDialogo(), {
    tipo: 'question',
    titulo: traduzir(idioma, 'dump.partialTitle'),
    mensagem: traduzir(idioma, 'dump.partialMessage'),
    detalhe: destino,
    botoes: [
      { rotulo: traduzir(idioma, 'dump.partialKeep') },
      { rotulo: traduzir(idioma, 'dump.partialDiscard'), perigo: true }
    ],
    padrao: 0,
    cancelar: 1
  })
  return resposta === 0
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
      connection: {
        query: (opcoes: { sql: string; rowsAsArray: boolean }) => ConsultaStream
      }
    }
  ).connection

  // SELECT * puro, sem ORDER BY: ordenar pela PK faz o servidor montar a
  // tabela inteira (filesort) antes de devolver a primeira linha — era o que
  // segurava o dump. O SQLyog também lê assim, em blocos.
  const consulta = core.query({
    sql: `SELECT * FROM ${tabelaSql}`,
    rowsAsArray: true
  })
  let colunas: string[] = []
  consulta.on('fields', (campos) => {
    colunas = (campos as Array<{ name: string }>).map((campo) => campo.name)
  })

  const inicioTabela = Date.now()
  let linhas = 0
  let ultimaDescarga = Date.now()
  let ultimoProgresso = inicioTabela
  let ultimoLog = inicioTabela
  let buffer = ''
  let cabecalho: string | null = null
  let loteBulk: string[][] = []
  let tamanhoBulk = 0
  const bulk = pedido.opcoes.insercoes === 'bulk'

  if (DEPURAR_DUMP) {
    console.log(`[dump] ${tabelaSql} inicio (sem ORDER BY)`)
  }
  progresso({
    etapa: 'consultando',
    objeto: nomeTabela,
    tipo: 'tabela',
    linhas: 0
  })

  const descarregar = async (): Promise<void> => {
    if (buffer) {
      await escritor.escrever(buffer)
      buffer = ''
    }
    if (bulk && loteBulk.length > 0) {
      await escritor.escrever(
        insertBulk(
          tabelaSql,
          colunas,
          loteBulk.map((valores) => valores.join(', '))
        )
      )
      loteBulk = []
      tamanhoBulk = 0
    }
    ultimaDescarga = Date.now()
    progresso({
      linhas,
      bytes: escritor.bytes(),
      objeto: nomeTabela,
      tipo: 'tabela'
    })
  }

  const acumular = (registro: unknown[]): void => {
    const valores = registro.map((valor) =>
      valorSql(valor, pedido.opcoes.converterBlobHex)
    )
    if (bulk) {
      loteBulk.push(valores)
      tamanhoBulk += valores.join(', ').length + 1
    } else {
      cabecalho ??= cabecalhoInsert(tabelaSql, colunas)
      buffer += `${cabecalho} (${valores.join(', ')});\n`
    }
    linhas += 1
  }

  try {
    const fluxo = consulta.stream()
    for await (const registro of fluxo) {
      if (estaCancelado()) {
        fluxo.destroy?.()
        throw new DumpCancelado()
      }
      acumular(registro as unknown[])

      const agora = Date.now()
      // Feedback na tela independe da descarga (que agora é a cada 5 s):
      // bytes = já gravado + o que está no buffer.
      if (agora - ultimoProgresso >= INTERVALO_PROGRESSO_MS) {
        ultimoProgresso = agora
        progresso({
          linhas,
          bytes: escritor.bytes() + buffer.length + tamanhoBulk,
          objeto: nomeTabela,
          tipo: 'tabela'
        })
      }
      if (DEPURAR_DUMP && agora - ultimoLog >= 2000) {
        console.log(
          `[dump] ${nomeTabela} rows=${linhas} bytes=${escritor.bytes()} ` +
            `ms=${agora - inicioTabela}`
        )
        ultimoLog = agora
      }
      if (
        buffer.length >= TAMANHO_BUFFER ||
        tamanhoBulk >= TAMANHO_BUFFER ||
        agora - ultimaDescarga >= INTERVALO_DESCARGA_MS
      ) {
        await descarregar()
      }
    }
    await descarregar()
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
