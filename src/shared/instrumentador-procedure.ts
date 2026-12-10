/**
 * Instrumentador mínimo de procedures para o POC de trace.
 *
 * Suporta procedures sem parâmetros com corpo plano: DECLARE, SET, DML,
 * SELECT ... INTO, CALL e SIGNAL. Blocos IF/WHILE/LOOP/CASE, cursores,
 * handlers e SQL dinâmico são recusados com mensagem clara.
 */

export interface ProcedureInstrumentada {
  ddl: string
  variaveis: string[]
  instrucoes: number
}

interface DeclaracaoCorpo {
  texto: string
  inicio: number
}

function erro(mensagem: string): Error {
  return new Error(mensagem)
}

function fimTexto(texto: string, inicio: number, aspas: string): number {
  let i = inicio + 1
  while (i < texto.length) {
    if (texto[i] === '\\') {
      i += 2
      continue
    }
    if (texto[i] === aspas) {
      if (aspas !== '`' && texto[i + 1] === aspas) {
        i += 2
        continue
      }
      return i + 1
    }
    i++
  }
  return texto.length
}

function fimLinha(texto: string, inicio: number): number {
  const quebra = texto.indexOf('\n', inicio)
  return quebra === -1 ? texto.length : quebra + 1
}

function fimComentarioBloco(texto: string, inicio: number): number {
  const fim = texto.indexOf('*/', inicio + 2)
  return fim === -1 ? texto.length : fim + 2
}

/** Divide o corpo em instruções por `;`, respeitando strings/comentários. */
function dividirCorpo(texto: string): DeclaracaoCorpo[] {
  const declaracoes: DeclaracaoCorpo[] = []
  let inicio = 0
  let i = 0

  while (i < texto.length) {
    const atual = texto[i]

    if (atual === "'" || atual === '"' || atual === '`') {
      i = fimTexto(texto, i, atual)
      continue
    }
    if (atual === '-' && texto[i + 1] === '-') {
      i = fimLinha(texto, i)
      continue
    }
    if (atual === '#') {
      i = fimLinha(texto, i)
      continue
    }
    if (atual === '/' && texto[i + 1] === '*') {
      i = fimComentarioBloco(texto, i)
      continue
    }
    if (atual === ';') {
      const trecho = texto.slice(inicio, i).trim()
      if (trecho) declaracoes.push({ texto: trecho, inicio })
      i++
      inicio = i
      continue
    }
    i++
  }

  const resto = texto.slice(inicio).trim()
  if (resto) declaracoes.push({ texto: resto, inicio })
  return declaracoes
}

function contarLinha(texto: string, posicao: number): number {
  let linha = 1
  for (let i = 0; i < posicao && i < texto.length; i++) {
    if (texto[i] === '\n') linha++
  }
  return linha
}

function nomeDeclaracao(instrucao: string): string | null {
  const encontrado = /^DECLARE\s+([A-Za-z0-9_$]+)/i.exec(instrucao)
  return encontrado?.[1] ?? null
}

function jsonVariaveis(variaveis: string[]): string {
  if (variaveis.length === 0) return 'NULL'
  return `JSON_OBJECT(${variaveis
    .map((nome) => `'${nome.replace(/'/g, "''")}', \`${nome}\``)
    .join(', ')})`
}

function dml(instrucao: string): boolean {
  return /^(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(instrucao)
}

export function instrumentarProcedure(
  banco: string,
  rotina: string,
  ddl: string
): ProcedureInstrumentada {
  const texto = ddl.trim().replace(/;+$/, '')
  const procedure = /\bPROCEDURE\s+[^\s(]+\s*\(([^)]*)\)/i.exec(texto)
  if (!procedure) throw erro('Não foi possível localizar o cabeçalho da procedure.')

  if (procedure[1].trim()) {
    throw erro('O POC ainda não suporta procedures com parâmetros.')
  }

  const abre = /\bBEGIN\b/i.exec(texto)
  if (!abre) throw erro('A procedure não possui um bloco BEGIN...END.')

  const fecha = /\bEND\b/i.exec(texto.slice(abre.index + abre[0].length))
  if (!fecha) throw erro('O bloco BEGIN...END da procedure não foi fechado.')

  const inicioCorpo = abre.index + abre[0].length
  const fimCorpo = abre.index + abre[0].length + fecha.index
  const corpo = texto.slice(inicioCorpo, fimCorpo)
  const declaracoes = dividirCorpo(corpo)

  if (declaracoes.length === 0) throw erro('A procedure não possui instruções.')

  const variaveis: string[] = []
  const declaracoesDdl: string[] = []
  const instrucoes: Array<{ texto: string; linha: number }> = []
  let viuExecutavel = false

  for (const declaracao of declaracoes) {
    const instrucao = declaracao.texto
    const nome = nomeDeclaracao(instrucao)

    if (nome) {
      if (viuExecutavel) {
        throw erro('DECLARE precisa vir antes das instruções executáveis.')
      }
      variaveis.push(nome)
      declaracoesDdl.push(instrucao)
      continue
    }

    if (
      /^(IF|CASE|WHILE|LOOP|REPEAT|BEGIN)\b/i.test(instrucao) ||
      /^DECLARE\s+(CURSOR|CONTINUE|EXIT|UNDO)\b/i.test(instrucao) ||
      /^(PREPARE|EXECUTE|DEALLOCATE|HANDLER)\b/i.test(instrucao)
    ) {
      throw erro(
        'Constructo fora do escopo do POC (IF/LOOP/CASE/cursor/handler/SQL dinâmico).'
      )
    }

    if (!/^(SET|SELECT|INSERT|UPDATE|DELETE|REPLACE|CALL|SIGNAL|RETURN)\b/i.test(instrucao)) {
      throw erro(`Instrução ainda não suportada: ${instrucao.slice(0, 80)}`)
    }

    viuExecutavel = true
    instrucoes.push({
      texto: instrucao,
      linha: contarLinha(texto, inicioCorpo + declaracao.inicio)
    })
  }

  const modulo = `${banco}.${rotina}`
  const moduloEscapado = modulo.replace(/'/g, "''")
  const linhas: string[] = []
  const vars = jsonVariaveis(variaveis)

  for (const declaracao of declaracoesDdl) {
    linhas.push(...declaracao.split('\n').map((linha) => `  ${linha}`))
    if (!linhas[linhas.length - 1].trimEnd().endsWith(';')) {
      linhas[linhas.length - 1] += ';'
    }
  }

  linhas.push(
    `  CALL ohmy_dbg.trace('enter', '${moduloEscapado}', 0, 1, NULL, ${vars}, NULL);`
  )
  linhas.push('')

  instrucoes.forEach((instrucao, indice) => {
    const id = indice + 1
    linhas.push(
      `  CALL ohmy_dbg.trace('before', '${moduloEscapado}', ${id}, ${instrucao.linha}, NULL, ${vars}, NULL);`
    )
    const corpoInstrucao = instrucao.texto
      .split('\n')
      .map((linha) => `  ${linha}`)
    if (!corpoInstrucao[corpoInstrucao.length - 1].trimEnd().endsWith(';')) {
      corpoInstrucao[corpoInstrucao.length - 1] += ';'
    }
    linhas.push(...corpoInstrucao)
    linhas.push(
      `  CALL ohmy_dbg.trace('after', '${moduloEscapado}', ${id}, ${instrucao.linha}, ${
        dml(instrucao.texto) ? 'ROW_COUNT()' : 'NULL'
      }, ${vars}, NULL);`
    )
    linhas.push('')
  })

  linhas.push(
    `  CALL ohmy_dbg.trace('exit', '${moduloEscapado}', 0, ${contarLinha(
      texto,
      fimCorpo
    )}, NULL, ${vars}, NULL);`
  )

  // Mantém exatamente o cabeçalho (incluindo DEFINER/opções) e o END original.
  const cabecalho = texto.slice(0, inicioCorpo)
  const rodape = texto.slice(fimCorpo)
  return {
    ddl: `${cabecalho}\n${linhas.join('\n')}\n${rodape}`,
    variaveis,
    instrucoes: instrucoes.length
  }
}
