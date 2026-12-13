import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { TextDecoder } from 'node:util'
import type { Connection } from 'mysql2/promise'
import { conexaoDaAba, fecharConexaoAba, obterMeta } from '../db/sessoes'
import { identificador, qualificado } from '../dump/sql'
import {
  limiteDoLote,
  loteEstourou,
  tamanhoLinha
} from '../../shared/lote-insercao'
import {
  ParserCsv,
  detectarDelimitador,
  nomeColunaCsv,
  pareceCabecalho
} from '../../shared/csv'
import type {
  OpcoesCsv,
  PedidoImportarCsv,
  PedidoPreviaCsv,
  PreviaCsv,
  ProgressoImportacaoCsv,
  ResultadoImportacaoCsv
} from '../../shared/tipos'

class CsvCancelado extends Error {}

interface ImportacaoAtiva {
  cancelada: boolean
  perfilId: string
  threadId: number | null
}

let ativa: ImportacaoAtiva | null = null

export function cancelarImportacaoCsv(): void {
  if (!ativa) return
  ativa.cancelada = true
  if (!ativa.threadId) return
  try {
    obterMeta(ativa.perfilId)
      .query(`KILL QUERY ${Number(ativa.threadId)}`)
      .catch(() => undefined)
  } catch {
    // Sessão já fechada.
  }
}

function estaCancelado(): boolean {
  return ativa?.cancelada === true
}

function mensagemDe(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro)
}

function parserDe(opcoes: Pick<OpcoesCsv, 'delimitador'>): ParserCsv {
  return new ParserCsv({ delimitador: opcoes.delimitador || ',' })
}

/** Lê até `limite` bytes e devolve o texto decodificado (streaming). */
async function lerAmostra(
  caminho: string,
  limite: number,
  codificacao: 'utf8' | 'latin1'
): Promise<{ texto: string; bytes: number }> {
  const decodificador = new TextDecoder(
    codificacao === 'latin1' ? 'windows-1252' : 'utf-8'
  )
  const fluxo = createReadStream(caminho, { highWaterMark: 64 * 1024 })
  let texto = ''
  let bytes = 0
  let primeiro = true

  for await (const bloco of fluxo) {
    const pedaco = bloco as Buffer
    bytes += pedaco.length
    let parte = decodificador.decode(pedaco, { stream: true })
    if (primeiro) {
      if (parte.charCodeAt(0) === 0xfeff) parte = parte.slice(1)
      primeiro = false
    }
    texto += parte
    if (bytes >= limite) {
      fluxo.destroy()
      break
    }
  }

  return { texto, bytes }
}

function filtrarVazias(linhas: string[][]): string[][] {
  return linhas.filter(
    (linha) => linha.length > 1 || (linha[0] ?? '').trim() !== ''
  )
}

export async function preverCsv(pedido: PedidoPreviaCsv): Promise<PreviaCsv> {
  const { texto } = await lerAmostra(
    pedido.caminho,
    256 * 1024,
    pedido.codificacao
  )
  const delimitador = pedido.delimitador || detectarDelimitador(texto)
  const parser = parserDe({ delimitador })
  const todas = filtrarVazias([
    ...parser.alimentar(texto),
    ...parser.finalizar()
  ])
  if (todas.length === 0) {
    return {
      delimitador,
      cabecalho: false,
      colunas: [],
      linhas: [],
      totalColunas: 0
    }
  }

  const cabecalho = pedido.cabecalho ?? pareceCabecalho(todas[0])
  const totalColunas = todas[0].length
  const linhas = todas.slice(1, 1 + Math.max(1, pedido.linhas ?? 12))
  const colunas = cabecalho
    ? todas[0].map((nome, indice) => nome.trim() || `coluna_${indice + 1}`)
    : Array.from(
        { length: totalColunas },
        (_, indice) => `coluna_${indice + 1}`
      )

  return { delimitador, cabecalho, colunas, linhas, totalColunas }
}

const INTEIRO = /^[-+]?\d{1,18}$/
const DECIMAL = /^[-+]?\d+(?:[.,]\d+)?$/
const DATA = /^\d{4}-\d{2}-\d{2}$/
const DATA_HORA = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/

/** Tipo SQL aproximado a partir de uma amostra de valores da coluna. */
export function inferirTipo(valores: Array<string | null>): string {
  const limpos = valores
    .map((valor) => (valor ?? '').trim())
    .filter((valor) => valor !== '')
  if (limpos.length === 0) return 'TEXT'
  if (limpos.every((valor) => INTEIRO.test(valor))) return 'BIGINT'
  if (limpos.every((valor) => DECIMAL.test(valor))) return 'DOUBLE'
  if (limpos.every((valor) => DATA.test(valor))) return 'DATE'
  if (limpos.every((valor) => DATA_HORA.test(valor))) return 'DATETIME'
  const maior = limpos.reduce((tamanho, valor) => Math.max(tamanho, valor.length), 0)
  return maior <= 255 ? `VARCHAR(${Math.max(1, maior)})` : 'TEXT'
}

const COLUNA_NUMERICA =
  /^(tiny|small|medium|big)?int|^decimal|^numeric|^float|^double|^real|^year|^bit/i
const COLUNA_DATA = /^(date|datetime|timestamp)/i

/** Converte `1.234,56` / `1,5` para o formato que o MySQL entende. */
export function normalizarValor(valor: string, tipo: string): string {
  const texto = valor.trim()
  if (!texto) return texto

  if (COLUNA_NUMERICA.test(tipo)) {
    const soDigitos = texto.replace(/[^\d,.-]/g, '')
    if (soDigitos.includes(',') && soDigitos.includes('.')) {
      // Ponto como separador de milhar, vírgula como decimal.
      return soDigitos.replace(/\./g, '').replace(',', '.')
    }
    if (soDigitos.includes(',')) return soDigitos.replace(',', '.')
    return soDigitos
  }

  if (COLUNA_DATA.test(tipo)) {
    const brasileira = /^(\d{2})\/(\d{2})\/(\d{4})(.*)$/.exec(texto)
    if (brasileira) {
      return `${brasileira[3]}-${brasileira[2]}-${brasileira[1]}${brasileira[4]}`
    }
  }

  return texto
}

interface ColunaDestino {
  nome: string
  tipo: string
}

async function colunasDaTabela(
  conexao: Connection,
  banco: string,
  tabela: string
): Promise<ColunaDestino[]> {
  const [linhas] = await conexao.query({
    sql: `SELECT COLUMN_NAME AS nome, DATA_TYPE AS tipo
            FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
           ORDER BY ORDINAL_POSITION`,
    values: [banco, tabela]
  })
  return (linhas as Array<{ nome?: unknown; tipo?: unknown }>).map((linha) => ({
    nome: String(linha.nome ?? ''),
    tipo: String(linha.tipo ?? '')
  }))
}

/** Nomes do arquivo (cabeçalho saneado) ou `coluna_1..N`. */
function nomesDoArquivo(
  cabecalho: string[] | null,
  totalColunas: number
): string[] {
  const base = cabecalho ?? []
  return Array.from({ length: totalColunas }, (_, indice) =>
    nomeColunaCsv(base[indice] ?? '', indice)
  )
}

export async function importarCsv(
  pedido: PedidoImportarCsv,
  aoProgresso: (progresso: ProgressoImportacaoCsv) => void
): Promise<ResultadoImportacaoCsv> {
  const inicio = performance.now()
  const informacao = await stat(pedido.caminho)
  const total = informacao.size
  const { opcoes } = pedido

  const conexaoId = `importar-csv-${randomUUID()}`
  const conexao = await conexaoDaAba(pedido.perfilId, conexaoId, pedido.banco)
  ativa = {
    cancelada: false,
    perfilId: pedido.perfilId,
    threadId: conexao.threadId ?? null
  }

  let linhas = 0
  let bytes = 0
  const erros: string[] = []
  let criada = false
  let numeroLinha = 0
  let ultimoEnvio = 0
  let ultimasLinhas = 0

  const progresso = (
    etapa: ProgressoImportacaoCsv['etapa'],
    forcado = false
  ): void => {
    const agora = Date.now()
    if (!forcado && agora - ultimoEnvio < 250 && linhas - ultimasLinhas < 1000) {
      return
    }
    ultimoEnvio = agora
    ultimasLinhas = linhas
    aoProgresso({ etapa, bytes, total, linhas })
  }

  try {
    await conexao.query(`USE ${identificador(pedido.banco)}`)

    // Cabeçalho/colunas da amostra (mesma leitura usada na tela).
    const { texto: amostra } = await lerAmostra(
      pedido.caminho,
      256 * 1024,
      opcoes.codificacao
    )
    const parserAmostra = parserDe(opcoes)
    const linhasAmostra = filtrarVazias([
      ...parserAmostra.alimentar(amostra),
      ...parserAmostra.finalizar()
    ])
    const primeira = linhasAmostra[0] ?? []
    const cabecalho = opcoes.cabecalho
      ? primeira.map((nome, indice) => nome.trim() || `coluna_${indice + 1}`)
      : null
    const totalColunas = primeira.length

    if (totalColunas === 0) {
      throw new Error('O arquivo não tem linhas para importar.')
    }

    let destino = await colunasDaTabela(conexao, pedido.banco, pedido.tabela)
    const existe = destino.length > 0

    if (!existe) {
      if (!opcoes.criarTabela) {
        throw new Error(
          `A tabela ${pedido.banco}.${pedido.tabela} não existe. Marque "Criar tabela" para criá-la.`
        )
      }

      const nomes = nomesDoArquivo(cabecalho, totalColunas)
      const dados = opcoes.cabecalho ? linhasAmostra.slice(1) : linhasAmostra
      const tipos = nomes.map((_, indice) => {
        if (!opcoes.tipoAuto) return 'TEXT'
        return inferirTipo(
          dados.slice(0, 200).map((linha) => linha[indice] ?? '')
        )
      })

      const definicao = nomes
        .map((nome, indice) => `${identificador(nome)} ${tipos[indice]}`)
        .join(', ')
      await conexao.query(
        `CREATE TABLE ${qualificado(pedido.banco, pedido.tabela)} (${definicao})`
      )
      criada = true
      destino = nomes.map((nome, indice) => ({ nome, tipo: tipos[indice] }))
    } else {
      if (destino.length !== totalColunas) {
        throw new Error(
          `A tabela ${pedido.banco}.${pedido.tabela} tem ${destino.length} coluna(s) e o arquivo tem ${totalColunas}.`
        )
      }
      if (cabecalho) {
        // Com cabeçalho o casamento é por nome (sem diferenciar maiúsculas).
        const porNome = new Map(
          destino.map((coluna) => [coluna.nome.toLowerCase(), coluna])
        )
        const desconhecidas = cabecalho.filter(
          (nome) => !porNome.has(nome.trim().toLowerCase())
        )
        if (desconhecidas.length > 0) {
          throw new Error(
            `Coluna(s) do arquivo sem correspondência na tabela: ${desconhecidas.join(', ')}.`
          )
        }
        destino = cabecalho.map(
          (nome) => porNome.get(nome.trim().toLowerCase()) as ColunaDestino
        )
      }
    }

    if (opcoes.truncar) {
      await conexao.query(
        `TRUNCATE TABLE ${qualificado(pedido.banco, pedido.tabela)}`
      )
    }

    const nomesDestino = destino.map((coluna) => coluna.nome)
    const tiposDestino = destino.map((coluna) => coluna.tipo)
    const listaColunas = nomesDestino.map(identificador).join(', ')
    const sqlInsert = `INSERT INTO ${qualificado(
      pedido.banco,
      pedido.tabela
    )} (${listaColunas}) VALUES ?`

    const [pacote] = await conexao.query(
      'SELECT @@max_allowed_packet AS bytes'
    )
    const limite = limiteDoLote(
      Number((pacote as Array<{ bytes?: unknown }>)[0]?.bytes)
    )

    const decodificador = new TextDecoder(
      opcoes.codificacao === 'latin1' ? 'windows-1252' : 'utf-8'
    )
    const parser = parserDe(opcoes)
    const fluxo = createReadStream(pedido.caminho, {
      highWaterMark: 256 * 1024
    })

    let lote: unknown[][] = []
    let bytesLote = 0
    let primeiraLeitura = true
    let temCabecalho = opcoes.cabecalho

    /** Insere o lote; no modo tolerante isola as linhas ruins. */
    const inserir = async (): Promise<void> => {
      if (lote.length === 0) return
      const pendente = lote
      lote = []
      bytesLote = 0

      try {
        await conexao.query(sqlInsert, [pendente])
        return
      } catch (falha) {
        if (opcoes.pararNoErro) throw falha
      }

      // Uma linha inválida não pode derrubar o lote inteiro (nem o arquivo):
      // tenta linha a linha e guarda os erros.
      for (let indice = 0; indice < pendente.length; indice += 1) {
        try {
          await conexao.query(sqlInsert, [[pendente[indice]]])
        } catch (falha) {
          if (erros.length < 20) {
            erros.push(
              `Linha ${Math.max(1, numeroLinha - pendente.length + indice + 1)}: ${mensagemDe(falha)}`
            )
          }
          linhas -= 1
        }
      }
    }

    const tratarLinha = async (linha: string[]): Promise<void> => {
      numeroLinha += 1
      if (temCabecalho) {
        temCabecalho = false
        return
      }
      if (linha.length === 1 && linha[0] === '') return

      const valores: unknown[] = []
      for (let indice = 0; indice < nomesDestino.length; indice += 1) {
        const bruto = linha[indice] ?? ''
        if (opcoes.nuloVazio && bruto.trim() === '') {
          valores.push(null)
        } else if (bruto === '\\N') {
          valores.push(null)
        } else {
          valores.push(normalizarValor(bruto, tiposDestino[indice] ?? ''))
        }
      }

      const bytesLinha = tamanhoLinha(valores)
      if (bytesLinha > limite) {
        throw new Error(
          `Linha ${numeroLinha}: ~${Math.round(bytesLinha / 1024)} KB, acima do limite de ${Math.round(limite / 1024)} KB do servidor.`
        )
      }
      if (loteEstourou(bytesLote, bytesLinha, limite)) await inserir()

      lote.push(valores)
      bytesLote += bytesLinha
      linhas += 1

      if (lote.length >= 500) await inserir()
      progresso('importando')
    }

    progresso('lendo', true)

    for await (const bloco of fluxo) {
      if (estaCancelado()) throw new CsvCancelado()
      const pedaco = bloco as Buffer
      bytes += pedaco.length
      let parte = decodificador.decode(pedaco, { stream: true })
      if (primeiraLeitura) {
        if (parte.charCodeAt(0) === 0xfeff) parte = parte.slice(1)
        primeiraLeitura = false
      }

      for (const linha of parser.alimentar(parte)) {
        await tratarLinha(linha)
      }
      progresso('importando')
    }

    for (const linha of parser.finalizar()) {
      await tratarLinha(linha)
    }
    await inserir()

    progresso('finalizando', true)
    return {
      banco: pedido.banco,
      tabela: pedido.tabela,
      linhas,
      bytes,
      duracaoMs: Math.round(performance.now() - inicio),
      erros,
      criada
    }
  } catch (falha) {
    if (falha instanceof CsvCancelado || estaCancelado()) {
      aoProgresso({ etapa: 'cancelado', bytes, total, linhas })
      return {
        banco: pedido.banco,
        tabela: pedido.tabela,
        linhas,
        bytes,
        duracaoMs: Math.round(performance.now() - inicio),
        erros,
        cancelado: true,
        criada
      }
    }

    const onde = numeroLinha > 0 ? `Linha ${numeroLinha}: ` : ''
    throw new Error(`${onde}${mensagemDe(falha)}`)
  } finally {
    ativa = null
    await fecharConexaoAba(pedido.perfilId, conexaoId).catch(() => undefined)
  }
}
