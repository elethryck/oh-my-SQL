import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename } from 'node:path'
import type {
  AnaliseImportacaoSql,
  PedidoImportacao,
  ProgressoImportacao,
  ResultadoImportacao
} from '../../shared/tipos'
import {
  analisarDumpSql,
  reescreverBancoQualificado,
  tipoComandoBanco
} from '../../shared/sql'
import { obter } from '../db/sessoes'
import { identificador } from '../dump/sql'
import { DivisorSql, type ComandoSql } from './divisor'

let cancelado = false

export function cancelarImportacao(): void {
  cancelado = true
}

class ImportacaoCancelada extends Error {}

/** Quantos bytes do início são lidos para a análise exibida na tela. */
const LIMITE_ANALISE_BYTES = 1024 * 1024

/**
 * Lê só o começo do arquivo para a análise mostrada na tela (bancos de
 * USE/CREATE, charset, versão de origem). Dumps grandes não são varridos
 * inteiros só para montar o resumo.
 */
export async function analisarInicioDoArquivo(
  caminho: string
): Promise<AnaliseImportacaoSql> {
  const fluxo = createReadStream(caminho, { encoding: 'utf8' })
  let texto = ''
  for await (const bloco of fluxo) {
    texto += String(bloco)
    if (texto.length >= LIMITE_ANALISE_BYTES) {
      fluxo.destroy()
      break
    }
  }
  return analisarDumpSql(texto.slice(0, LIMITE_ANALISE_BYTES))
}

function descreverErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro)
}

function ehBancoInexistente(erro: unknown): boolean {
  const codigo = (erro as { code?: string })?.code
  const errno = (erro as { errno?: number })?.errno
  return codigo === 'ER_BAD_DB_ERROR' || errno === 1049
}

export async function importarSql(
  pedido: PedidoImportacao,
  aoProgresso: (progresso: ProgressoImportacao) => void
): Promise<ResultadoImportacao> {
  cancelado = false
  const inicio = performance.now()
  const { conexao } = obter(pedido.perfilId)
  const informacao = await stat(pedido.caminho)
  const total = informacao.size
  let bytes = 0
  let comandos = 0
  const erros: string[] = []
  const divisor = new DivisorSql()

  // Banco escolhido na tela tem prioridade: CREATE/USE/DROP do arquivo são
  // ignorados (não trocam o destino no meio da importação) e os nomes
  // qualificados com os bancos do próprio arquivo são reescritos para o
  // destino — dumps nossos qualificam INSERTs e triggers com a origem.
  const destinoEscolhido = pedido.banco?.trim() || undefined
  let bancoAtual = destinoEscolhido
  const bancosDoArquivo = new Set<string>()
  if (destinoEscolhido) {
    try {
      const inicial = await analisarInicioDoArquivo(pedido.caminho)
      for (const nome of [
        ...inicial.bancosUse,
        ...inicial.bancosCriados,
        ...inicial.bancosApagados
      ]) {
        bancosDoArquivo.add(nome)
      }
    } catch {
      // Sem a leitura do início, os comandos USE/CREATE/DROP encontrados no
      // fluxo entram no conjunto ao serem ignorados.
    }
  }

  const executar = async (comando: ComandoSql): Promise<void> => {
    if (comando.tipo === 'delimiter') return
    if (cancelado) throw new ImportacaoCancelada()

    if (destinoEscolhido && tipoComandoBanco(comando.valor)) {
      const det = analisarDumpSql(comando.valor)
      for (const nome of [...det.bancosUse, ...det.bancosCriados, ...det.bancosApagados]) {
        bancosDoArquivo.add(nome)
      }
      comandos += 1
      return
    }

    const valorEfetivo = destinoEscolhido
      ? reescreverBancoQualificado(comando.valor, [...bancosDoArquivo], destinoEscolhido)
      : comando.valor
    const tipoBanco = destinoEscolhido ? null : tipoComandoBanco(comando.valor)

    try {
      if (tipoBanco === 'use') {
        try {
          await conexao.query(valorEfetivo)
        } catch (falha) {
          if (!ehBancoInexistente(falha)) throw falha
          // Dump só com USE (sem CREATE DATABASE) em servidor sem o banco:
          // cria o destino detectado em vez de abortar a importação.
          const nome = analisarDumpSql(comando.valor).bancosUse[0]
          if (!nome) throw falha
          await conexao.query(
            `CREATE DATABASE IF NOT EXISTS ${identificador(nome)}`
          )
          await conexao.query(valorEfetivo)
        }
      } else {
        await conexao.query(valorEfetivo)
      }
      comandos += 1
      if (tipoBanco === 'use' || tipoBanco === 'create') {
        const achado = analisarDumpSql(comando.valor)
        const nome = achado.bancosUse[0] ?? achado.bancosCriados[0]
        if (nome) bancoAtual = nome
      }
    } catch (falha) {
      const mensagem = `Comando ${comandos + 1}: ${descreverErro(falha)}\n${comando.valor.slice(0, 220)}`

      if (pedido.pararNoErro) {
        throw new Error(mensagem)
      }

      erros.push(mensagem)
      comandos += 1
    }

    if (comandos % 25 === 0) {
      aoProgresso({ etapa: 'executando', bytes, total, comandos })
    }
  }

  if (destinoEscolhido) {
    try {
      await conexao.query(`USE ${identificador(destinoEscolhido)}`)
    } catch (falha) {
      if (!ehBancoInexistente(falha)) throw falha
      // Destino novo ("Novo banco…" da tela): cria e volta a usar.
      await conexao.query(
        `CREATE DATABASE IF NOT EXISTS ${identificador(destinoEscolhido)}`
      )
      await conexao.query(`USE ${identificador(destinoEscolhido)}`)
    }
  }

  try {
    const fluxo = createReadStream(pedido.caminho, { encoding: 'utf8' })
    let primeiro = true

    for await (const bloco of fluxo) {
      if (cancelado) throw new ImportacaoCancelada()

      const texto = String(bloco)
      const conteudo =
        primeiro && texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto
      primeiro = false
      bytes += Buffer.byteLength(conteudo)

      aoProgresso({ etapa: 'lendo', bytes, total, comandos })

      for (const comando of divisor.adicionar(conteudo)) {
        await executar(comando)
      }
    }

    const restante = divisor.finalizar()
    if (restante) await executar({ tipo: 'sql', valor: restante })

    aoProgresso({ etapa: 'finalizando', bytes: total, total, comandos })

    return {
      caminho: pedido.caminho,
      comandos,
      bytes,
      duracaoMs: Math.round(performance.now() - inicio),
      erros,
      bancoUtilizado: bancoAtual
    }
  } catch (falha) {
    if (falha instanceof ImportacaoCancelada || cancelado) {
      aoProgresso({ etapa: 'cancelado', bytes, total, comandos })
      return {
        caminho: pedido.caminho,
        comandos,
        bytes,
        duracaoMs: Math.round(performance.now() - inicio),
        erros,
        cancelado: true,
        bancoUtilizado: bancoAtual
      }
    }
    throw falha
  }
}

export function nomeDoArquivo(caminho: string): string {
  return basename(caminho)
}
