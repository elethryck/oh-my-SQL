import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename } from 'node:path'
import type {
  PedidoImportacao,
  ProgressoImportacao,
  ResultadoImportacao
} from '../../shared/tipos'
import { obter } from '../db/sessoes'
import { identificador } from '../dump/sql'
import { DivisorSql, type ComandoSql } from './divisor'

let cancelado = false

export function cancelarImportacao(): void {
  cancelado = true
}

class ImportacaoCancelada extends Error {}

function descreverErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro)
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

  const executar = async (comando: ComandoSql): Promise<void> => {
    if (comando.tipo === 'delimiter') return
    if (cancelado) throw new ImportacaoCancelada()

    try {
      await conexao.query(comando.valor)
      comandos += 1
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

  if (pedido.banco) {
    await conexao.query(`USE ${identificador(pedido.banco)}`)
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
      erros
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
        cancelado: true
      }
    }
    throw falha
  }
}

export function nomeDoArquivo(caminho: string): string {
  return basename(caminho)
}
