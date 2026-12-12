/**
 * Parser/instrumentador de procedures para o debugger de trace.
 *
 * Suporta o subconjunto do POC: parâmetros IN/OUT/INOUT, blocos BEGIN...END
 * aninhados, DECLARE de variáveis, instruções simples (SET/SELECT INTO/DML/CALL/
 * SIGNAL/LEAVE/ITERATE) e os controles IF/ELSEIF/ELSE, CASE, WHILE, REPEAT e
 * LOOP com labels. Cursores e handlers são aceitos; SQL dinâmico é tratado
 * como caixa-preta (o SQL gerado em runtime não é instrumentado).
 *
 * A instrumentação preserva as linhas originais: cada checkpoint recebe a linha
 * do código original, que é o que a interface usa.
 */

export type ModoParametro = 'IN' | 'OUT' | 'INOUT'

/** Rotinas que o instrumentador aceita. */
export type TipoRotina = 'procedimento' | 'funcao' | 'trigger' | 'evento'

export interface ParametroProcedure {
  nome: string
  modo: ModoParametro
  tipo: string
}

export type TipoPonto =
  | 'simple'
  | 'signal'
  | 'if'
  | 'case'
  | 'while'
  | 'repeat'
  | 'loop'
  | 'block'
  | 'call'

export interface PontoInstrumentacao {
  /** ID sequencial da instrução no módulo (1-based). */
  id: number
  linha: number
  modulo: string
  texto: string
  tipo: TipoPonto
  /** Variáveis visíveis no ponto (escopo do bloco). */
  variaveis: string[]
}

export interface ChamadaProcedure {
  banco: string
  rotina: string
  modulo: string
  linha: number
}

export interface OpcoesInstrumentacao {
  /**
   * Módulos (`banco.rotina`) que também serão instrumentados. Quando um CALL
   * aponta para um deles, o instrumentador abre/fecha um frame ao redor.
   */
  instrumentadas?: string[]
  /** Envolve instruções em handler de SQLEXCEPTION (MySQL 5.6+). */
  capturarExcecoes?: boolean
  /** Tipo do objeto (padrão: procedure). */
  tipo?: TipoRotina
  /**
   * Nome da procedure do engine usada nos checkpoints. Functions e triggers
   * não aceitam SQL dinâmico, então usam `checkpoint_fn`; os demais usam
   * `checkpoint` (que também avalia breakpoints condicionais e expressões).
   */
  checkpoint?: string
  /** Módulo exibido nos pontos (padrão: `banco.rotina`). */
  modulo?: string
  /**
   * Abre/fecha o frame dentro da própria rotina. Usado no step into sob
   * demanda, quando o chamador foi instrumentado sem conhecer o callee.
   */
  frameProprio?: boolean
  /**
   * Valores iniciais de variáveis locais (replay de evento histórico):
   * um SET é emitido logo após o DECLARE de cada variável listada.
   */
  valoresIniciais?: Record<string, string | null>
}

export interface ProcedureInstrumentada {
  ddl: string
  variaveis: string[]
  parametros: ParametroProcedure[]
  instrucoes: number
  pontos: PontoInstrumentacao[]
  chamadas: ChamadaProcedure[]
}

interface Token {
  valor: string
  palavra: string
  inicio: number
  fim: number
}

const TIPOS_SQL = new Set([
  'BIT',
  'TINYINT',
  'SMALLINT',
  'MEDIUMINT',
  'INT',
  'INTEGER',
  'BIGINT',
  'DECIMAL',
  'NUMERIC',
  'FLOAT',
  'DOUBLE',
  'REAL',
  'BOOL',
  'BOOLEAN',
  'CHAR',
  'NCHAR',
  'VARCHAR',
  'NVARCHAR',
  'BINARY',
  'VARBINARY',
  'TINYTEXT',
  'TEXT',
  'MEDIUMTEXT',
  'LONGTEXT',
  'TINYBLOB',
  'BLOB',
  'MEDIUMBLOB',
  'LONGBLOB',
  'DATE',
  'TIME',
  'DATETIME',
  'TIMESTAMP',
  'YEAR',
  'JSON',
  'ENUM',
  'SET',
  'GEOMETRY',
  'POINT',
  'LINESTRING',
  'POLYGON',
  'MULTIPOINT',
  'MULTILINESTRING',
  'MULTIPOLYGON',
  'GEOMETRYCOLLECTION',
  'SERIAL'
])

function erro(mensagem: string): Error {
  return new Error(mensagem)
}

const LIMITE_VARIAVEL_JSON = 8192

function escaparString(valor: string): string {
  return valor.replace(/'/g, "''")
}

function identificador(valor: string): string {
  return `\`${valor.replace(/`/g, '``')}\``
}

function tokenizar(texto: string): Token[] {
  const tokens: Token[] = []
  let i = 0

  while (i < texto.length) {
    const atual = texto[i]

    if (/\s/.test(atual)) {
      i++
      continue
    }

    if (atual === '-' && texto[i + 1] === '-') {
      const quebra = texto.indexOf('\n', i)
      i = quebra === -1 ? texto.length : quebra + 1
      continue
    }
    if (atual === '#') {
      const quebra = texto.indexOf('\n', i)
      i = quebra === -1 ? texto.length : quebra + 1
      continue
    }
    if (atual === '/' && texto[i + 1] === '*') {
      const fim = texto.indexOf('*/', i + 2)
      i = fim === -1 ? texto.length : fim + 2
      continue
    }

    if (atual === "'" || atual === '"') {
      const inicio = i
      i++
      while (i < texto.length) {
        if (texto[i] === '\\') {
          i += 2
          continue
        }
        if (texto[i] === atual) {
          if (texto[i + 1] === atual) {
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      tokens.push({
        valor: texto.slice(inicio, i),
        palavra: '',
        inicio,
        fim: i
      })
      continue
    }

    if (atual === '`') {
      const inicio = i
      i++
      while (i < texto.length) {
        if (texto[i] === '`') {
          if (texto[i + 1] === '`') {
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      tokens.push({
        valor: texto.slice(inicio, i),
        palavra: '',
        inicio,
        fim: i
      })
      continue
    }

    if (/[A-Za-z0-9_$]/.test(atual)) {
      const inicio = i
      while (i < texto.length && /[A-Za-z0-9_$]/.test(texto[i])) i++
      const valor = texto.slice(inicio, i)
      tokens.push({
        valor,
        palavra: valor.toUpperCase(),
        inicio,
        fim: i
      })
      continue
    }

    tokens.push({ valor: atual, palavra: '', inicio: i, fim: i + 1 })
    i++
  }

  return tokens
}

class Instrumentador {
  private readonly texto: string
  private readonly tokens: Token[]
  private readonly linhas: number[] = []
  private readonly pontos: PontoInstrumentacao[] = []
  private readonly chamadas: ChamadaProcedure[] = []
  private readonly instrumentadas: Set<string>
  private readonly modulo: string
  private readonly banco: string
  private readonly saida: string[] = []
  private readonly capturarExcecoes: boolean
  private readonly tipo: TipoRotina
  private readonly checkpoint: string
  private readonly frameProprio: boolean
  private readonly valoresIniciais: Map<string, string | null>
  private proximoId = 1
  private instrucoes = 0
  /** A rotina declara handler? Então as chamadas internas são isoladas. */
  private temHandlers = false

  constructor(
    texto: string,
    banco: string,
    rotina: string,
    opcoes: OpcoesInstrumentacao
  ) {
    this.texto = texto
    this.tokens = tokenizar(texto)
    this.banco = banco
    this.modulo = opcoes.modulo ?? `${banco}.${rotina}`
    this.instrumentadas = new Set(
      (opcoes.instrumentadas ?? [this.modulo]).map((modulo) => modulo.toLowerCase())
    )
    this.capturarExcecoes = opcoes.capturarExcecoes === true
    this.tipo = opcoes.tipo ?? 'procedimento'
    this.checkpoint =
      opcoes.checkpoint ??
      (this.tipo === 'funcao' || this.tipo === 'trigger'
        ? 'checkpoint_fn'
        : 'checkpoint')
    this.frameProprio = opcoes.frameProprio === true
    this.valoresIniciais = new Map(
      Object.entries(opcoes.valoresIniciais ?? {}).map(([nome, valor]) => [
        nome.toLowerCase(),
        valor
      ])
    )

    let posicao = -1
    while ((posicao = texto.indexOf('\n', posicao + 1)) !== -1) {
      this.linhas.push(posicao)
    }
  }

  instrumentar(): {
    ddl: string
    variaveis: string[]
    parametros: ParametroProcedure[]
    instrucoes: number
    pontos: PontoInstrumentacao[]
    chamadas: ChamadaProcedure[]
  } {
    const parametros = this.lerParametros()
    const corpo = this.localizarCorpo()
    const inicioCorpo = corpo.inicio
    const fimCorpo = corpo.fim

    const raiz = this.coletarDeclaracoes(inicioCorpo + 1, fimCorpo)
    const escopoRaiz = [...parametros.map((parametro) => parametro.nome), ...raiz.nomes]

    for (const declaracao of raiz.textos) {
      this.emitir(declaracao, 1)
    }

    const linhaEntrada = raiz.proximo < fimCorpo
      ? this.linha(this.tokens[raiz.proximo].inicio)
      : this.linha(this.tokens[fimCorpo].inicio)

    // Com frame próprio, o corpo roda num bloco cujo handler desempilha o
    // frame se uma exceção atravessar o callee — sem isso, um handler do
    // chamador que captura o erro deixaria @ohmy_dbg_frame no frame morto.
    const nivelCorpo = this.frameProprio ? 2 : 1
    if (this.frameProprio) {
      this.emitir('BEGIN', 1)
      this.emitir(
        'DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN CALL ohmy_dbg.leave_frame(); RESIGNAL; END;',
        2
      )
      this.emitirChamadaDebug(
        `CALL ohmy_dbg.enter_frame('${escaparString(this.modulo)}', ${linhaEntrada}, ${this.serializarVariaveis(
          escopoRaiz
        )});`,
        2
      )
    }

    this.emitirChamadaDebug(
      `CALL ohmy_dbg.trace('enter', '${escaparString(this.modulo)}', 0, ${linhaEntrada}, NULL, ${this.serializarVariaveis(
        escopoRaiz
      )}, NULL, NULL, NULL);`,
      nivelCorpo
    )

    this.gerarInstrucoes(raiz.proximo, fimCorpo, escopoRaiz, nivelCorpo)
    this.instrucoes = this.pontos.length

    this.emitirChamadaDebug(
      `CALL ohmy_dbg.trace('exit', '${escaparString(this.modulo)}', 0, ${this.linha(
        this.tokens[fimCorpo].inicio
      )}, NULL, ${this.serializarVariaveis(escopoRaiz)}, NULL, NULL, NULL);`,
      nivelCorpo
    )

    if (this.frameProprio) {
      this.emitirChamadaDebug('CALL ohmy_dbg.leave_frame();', 2)
      this.emitir('END;', 1)
    }

    const cabecalho = this.texto.slice(0, this.tokens[inicioCorpo].inicio).trimEnd()
    const rodape = this.texto.slice(this.tokens[fimCorpo].inicio).trim()

    return {
      ddl: `${cabecalho}\nBEGIN\n${this.saida.join('\n')}\n${rodape}`,
      variaveis: escopoRaiz,
      parametros,
      instrucoes: this.instrucoes,
      pontos: this.pontos,
      chamadas: this.chamadas
    }
  }

  private palavraObjeto(): string {
    switch (this.tipo) {
      case 'funcao':
        return 'FUNCTION'
      case 'trigger':
        return 'TRIGGER'
      case 'evento':
        return 'EVENT'
      default:
        return 'PROCEDURE'
    }
  }

  private lerParametros(): ParametroProcedure[] {
    if (this.tipo === 'trigger' || this.tipo === 'evento') return []

    const palavra = this.palavraObjeto()
    const indiceObjeto = this.tokens.findIndex((token) => token.palavra === palavra)
    if (indiceObjeto === -1) {
      throw erro(`Não foi possível localizar o ${palavra.toLowerCase()}.`)
    }

    let abre = -1
    for (let i = indiceObjeto + 1; i < this.tokens.length; i++) {
      if (this.tokens[i].valor === '(') {
        abre = i
        break
      }
    }
    if (abre === -1) throw erro('Não foi possível localizar a lista de parâmetros.')

    let profundidade = 0
    let fecha = -1
    for (let i = abre; i < this.tokens.length; i++) {
      if (this.tokens[i].valor === '(') profundidade++
      else if (this.tokens[i].valor === ')') {
        profundidade--
        if (profundidade === 0) {
          fecha = i
          break
        }
      }
    }
    if (fecha === -1) throw erro('A lista de parâmetros não foi fechada.')

    const trecho = this.texto.slice(
      this.tokens[abre].fim,
      this.tokens[fecha].inicio
    )
    if (!trecho.trim()) return []

    const partes: string[] = []
    let inicio = 0
    let nivel = 0
    let aspas: string | null = null
    for (let i = 0; i < trecho.length; i++) {
      const atual = trecho[i]
      if (aspas) {
        if (atual === aspas) aspas = null
        continue
      }
      if (atual === "'" || atual === '"' || atual === '`') {
        aspas = atual
        continue
      }
      if (atual === '(') nivel++
      else if (atual === ')') nivel--
      else if (atual === ',' && nivel === 0) {
        partes.push(trecho.slice(inicio, i).trim())
        inicio = i + 1
      }
    }
    partes.push(trecho.slice(inicio).trim())

    return partes.filter(Boolean).map((parte) => {
      const encontrado =
        /^(?:(IN|OUT|INOUT)\s+)?(?:`([^`]+)`|([A-Za-z0-9_$]+))\s+([\s\S]+)$/i.exec(
          parte
        )
      if (!encontrado) throw erro(`Parâmetro não reconhecido: ${parte}`)
      return {
        modo: (encontrado[1]?.toUpperCase() as ModoParametro) || 'IN',
        nome: encontrado[2] ?? encontrado[3],
        tipo: encontrado[4].trim()
      }
    })
  }

  private localizarCorpo(): { inicio: number; fim: number } {
    const palavra = this.palavraObjeto()
    const indiceObjeto = this.tokens.findIndex((token) => token.palavra === palavra)
    let inicio = -1
    for (let i = indiceObjeto + 1; i < this.tokens.length; i++) {
      if (this.tokens[i].palavra === 'BEGIN') {
        inicio = i
        break
      }
    }
    if (inicio === -1) {
      throw erro('A rotina não possui um bloco BEGIN...END.')
    }

    const fim = this.encontrarFimBloco(inicio)
    return { inicio, fim }
  }

  private encontrarFimBloco(indiceBegin: number): number {
    // A pilha distingue blocos BEGIN de CASEs (expressão ou instrução). Um
    // `END` sem qualificador fecha o BEGIN do topo; `END CASE` fecha o CASE.
    // Assim um BEGIN aninhado dentro de um CASE não é confundido com o fim da
    // expressão CASE.
    const pilha: Array<'begin' | 'case'> = ['begin']

    for (let i = indiceBegin + 1; i < this.tokens.length; i++) {
      const palavra = this.tokens[i].palavra
      if (!palavra) continue

      if (palavra === 'BEGIN') {
        pilha.push('begin')
        continue
      }
      if (palavra === 'CASE') {
        pilha.push('case')
        continue
      }
      if (palavra !== 'END') continue

      const proxima = this.tokens[i + 1]?.palavra ?? ''
      if (proxima === 'CASE') {
        if (pilha.pop() !== 'case') {
          throw erro('END CASE sem CASE correspondente.')
        }
        i++
        continue
      }
      if (
        proxima === 'IF' ||
        proxima === 'LOOP' ||
        proxima === 'WHILE' ||
        proxima === 'REPEAT'
      ) {
        i++
        continue
      }

      const topo = pilha.pop()
      if (!topo) throw erro('END sem bloco correspondente.')
      if (topo === 'begin' && pilha.length === 0) return i
    }

    throw erro('O bloco BEGIN...END da procedure não foi fechado.')
  }

  /**
   * Fim de uma declaração. Handlers podem ter corpo `BEGIN...END` com vários
   * `;` internos; nesse caso o fim é o `;` depois do `END` correspondente.
   */
  private fimDeclaracao(inicio: number, fim: number): number {
    const primeiro = this.encontrarSimbolo(inicio, fim, ';')
    if (primeiro === -1) return -1

    for (let i = inicio; i <= primeiro; i++) {
      if (this.tokens[i].palavra !== 'BEGIN') continue
      const fimBloco = this.encontrarFimBloco(i)
      return this.consumirPontoVirgula(fimBloco + 1) - 1
    }

    return primeiro
  }

  private coletarDeclaracoes(
    inicio: number,
    fim: number
  ): { proximo: number; textos: string[]; nomes: string[] } {
    const textos: string[] = []
    const nomes: string[] = []
    let i = inicio

    while (i < fim && this.tokens[i].palavra === 'DECLARE') {
      const pontoVirgula = this.fimDeclaracao(i, fim)
      if (pontoVirgula === -1) throw erro('DECLARE sem ponto e vírgula.')

      const texto = this.texto
        .slice(this.tokens[i].inicio, this.tokens[pontoVirgula].inicio)
        .trim()
      const semDeclare = texto.replace(/^DECLARE\s+/i, '').trim()
      if (/^(CONTINUE|EXIT|UNDO)\s+HANDLER\b/i.test(semDeclare)) {
        this.temHandlers = true
      }
      const nomesDeclaracao = this.nomesDaDeclaracao(texto)
      nomes.push(...nomesDeclaracao)
      textos.push(`${texto};`)
      // Replay: restaura o valor do snapshot logo após o DECLARE.
      for (const nome of nomesDeclaracao) {
        const chave = nome.toLowerCase()
        if (!this.valoresIniciais.has(chave)) continue
        const valor = this.valoresIniciais.get(chave)
        textos.push(
          `SET ${identificador(nome)} = ${valor == null ? 'NULL' : `'${escaparString(valor)}'`};`
        )
      }
      i = pontoVirgula + 1
    }

    return { proximo: i, textos, nomes }
  }

  private nomesDaDeclaracao(texto: string): string[] {
    const semDeclare = texto.replace(/^DECLARE\s+/i, '').trim()

    // Handlers, cursores e condições não são variáveis de escopo, mas precisam
    // continuar no DDL. O corpo do handler não passa pela instrumentação.
    if (/^(CONTINUE|EXIT|UNDO)\s+HANDLER\b/i.test(semDeclare)) return []
    if (/^(?:`[^`]+`|[A-Za-z0-9_$]+)\s+CURSOR\s+FOR\b/i.test(semDeclare)) {
      return []
    }
    if (/^(?:`[^`]+`|[A-Za-z0-9_$]+)\s+CONDITION\s+FOR\b/i.test(semDeclare)) {
      return []
    }

    // DECIMAL(12, 2), DOUBLE(10, 2) etc. podem vir com espaço depois da
    // vírgula; normaliza a precisão antes de separar os tokens por espaço.
    const normalizado = semDeclare.replace(
      /\(\s*([^)]*?)\s*\)/g,
      (_todo, conteudo: string) => `(${conteudo.replace(/\s+/g, '')})`
    )
    const palavras = normalizado.split(/\s+/)
    let inicioTipo = -1
    for (let i = 0; i < palavras.length; i++) {
      // VARCHAR(44), DECIMAL(10,2) etc.: remove a precisão antes de comparar.
      const base = palavras[i]
        .replace(/\(.*?\)/g, '')
        .replace(/[(),]/g, '')
        .toUpperCase()
      if (['NATIONAL', 'CHARACTER', 'LONG'].includes(base)) {
        // O tipo começa no modificador (NATIONAL VARCHAR, CHARACTER
        // VARYING, LONG VARCHAR): os nomes são as palavras anteriores a ele.
        inicioTipo = i
        break
      }
      if (TIPOS_SQL.has(base)) {
        inicioTipo = i
        break
      }
    }
    if (inicioTipo <= 0) {
      throw erro(`Tipo da variável não reconhecido em: ${texto}`)
    }

    const trechoNomes = palavras.slice(0, inicioTipo).join(' ')
    return trechoNomes
      .split(',')
      .map((nome) => nome.trim().replace(/^`|`$/g, ''))
      .filter(Boolean)
  }

  private gerarInstrucoes(
    inicio: number,
    fim: number,
    escopo: string[],
    nivel: number
  ): number {
    let i = inicio
    let executou = false

    while (i < fim) {
      const palavra = this.tokens[i].palavra

      if (!palavra) {
        if (this.tokens[i].valor === ';') {
          i++
          continue
        }
        throw erro(`Token inesperado: ${this.tokens[i].valor}`)
      }

      if (
        palavra === 'END' ||
        palavra === 'ELSE' ||
        palavra === 'ELSEIF' ||
        palavra === 'UNTIL' ||
        palavra === 'WHEN'
      ) {
        break
      }

      if (palavra === 'DECLARE') {
        if (executou) {
          throw erro('DECLARE precisa vir antes das instruções executáveis.')
        }
        throw erro('Declarações internas devem ficar em um bloco BEGIN...END.')
      }

      executou = true
      i = this.gerarInstrucao(i, fim, escopo, nivel)
    }

    return i
  }

  private gerarInstrucao(
    inicio: number,
    fim: number,
    escopo: string[],
    nivel: number
  ): number {
    let i = inicio
    let rotulo: string | null = null

    if (
      this.tokens[i].palavra &&
      this.tokens[i + 1]?.valor === ':' &&
      ['LOOP', 'WHILE', 'REPEAT', 'BEGIN'].includes(this.tokens[i + 2]?.palavra)
    ) {
      rotulo = this.tokens[i].valor
      i += 2
    }

    const palavra = this.tokens[i].palavra
    switch (palavra) {
      case 'BEGIN':
        return this.gerarBloco(i, escopo, nivel, rotulo)
      case 'IF':
        return this.gerarIf(i, fim, escopo, nivel)
      case 'WHILE':
        return this.gerarWhile(i, fim, escopo, nivel, rotulo)
      case 'REPEAT':
        return this.gerarRepeat(i, fim, escopo, nivel, rotulo)
      case 'LOOP':
        return this.gerarLoop(i, fim, escopo, nivel, rotulo)
      case 'CASE':
        return this.gerarCase(i, fim, escopo, nivel)
      default:
        return this.gerarSimples(i, fim, escopo, nivel)
    }
  }

  private gerarBloco(
    indiceBegin: number,
    escopoPai: string[],
    nivel: number,
    rotulo: string | null
  ): number {
    const fim = this.encontrarFimBloco(indiceBegin)
    const declaracoes = this.coletarDeclaracoes(indiceBegin + 1, fim)
    const escopo = [...escopoPai, ...declaracoes.nomes]

    this.emitir(`${rotulo ? `${rotulo}: ` : ''}BEGIN`, nivel)
    for (const texto of declaracoes.textos) this.emitir(texto, nivel + 1)

    this.emitirChamadaDebug(
      `CALL ohmy_dbg.trace('enter', '${escaparString(this.modulo)}', 0, ${this.linha(
        this.tokens[indiceBegin].inicio
      )}, NULL, ${this.serializarVariaveis(escopo)}, NULL, NULL, NULL);`,
      nivel + 1
    )

    this.gerarInstrucoes(declaracoes.proximo, fim, escopo, nivel + 1)
    this.emitir(`END${rotulo ? ` ${rotulo}` : ''};`, nivel)
    return this.consumirRotulo(fim + 1, rotulo)
  }

  private gerarIf(
    indiceIf: number,
    fim: number,
    escopo: string[],
    nivel: number
  ): number {
    const id = this.novoPonto(
      indiceIf,
      'if',
      this.texto.slice(
        this.tokens[indiceIf].inicio,
        this.tokens[indiceIf].fim
      ),
      escopo
    )
    const linha = this.linha(this.tokens[indiceIf].inicio)

    this.emitirCheckpoint(id, linha, escopo, nivel)
    let i = indiceIf + 1
    const then = this.encontrarPalavra(i, fim, 'THEN')
    if (then === -1) throw erro('IF sem THEN.')

    this.emitir(
      `IF ${this.trecho(i, then)} THEN`,
      nivel
    )
    i = then + 1

    while (i < fim) {
      const palavra = this.tokens[i].palavra
      if (palavra === 'ELSEIF') {
        const proximoThen = this.encontrarPalavra(i + 1, fim, 'THEN')
        if (proximoThen === -1) throw erro('ELSEIF sem THEN.')
        this.emitir(`ELSEIF ${this.trecho(i + 1, proximoThen)} THEN`, nivel)
        i = proximoThen + 1
        continue
      }
      if (palavra === 'ELSE') {
        this.emitir('ELSE', nivel)
        i++
        continue
      }
      if (palavra === 'END' && this.tokens[i + 1]?.palavra === 'IF') {
        this.emitir('END IF;', nivel)
        i = this.consumirPontoVirgula(i + 2)
        break
      }
      i = this.gerarInstrucao(i, fim, escopo, nivel + 1)
    }

    this.emitirTrace('after', id, linha, escopo, null, nivel)
    return i
  }

  private gerarWhile(
    indiceWhile: number,
    fim: number,
    escopo: string[],
    nivel: number,
    rotulo: string | null
  ): number {
    const id = this.novoPonto(indiceWhile, 'while', 'WHILE', escopo)
    const linha = this.linha(this.tokens[indiceWhile].inicio)
    const fazer = this.encontrarPalavra(indiceWhile + 1, fim, 'DO')
    if (fazer === -1) throw erro('WHILE sem DO.')

    this.emitirCheckpoint(id, linha, escopo, nivel)
    this.emitir(
      `${rotulo ? `${rotulo}: ` : ''}WHILE ${this.trecho(
        indiceWhile + 1,
        fazer
      )} DO`,
      nivel
    )

    let i = fazer + 1
    while (i < fim) {
      if (
        this.tokens[i].palavra === 'END' &&
        this.tokens[i + 1]?.palavra === 'WHILE'
      ) {
        this.emitir(`END WHILE${rotulo ? ` ${rotulo}` : ''};`, nivel)
        i = this.consumirRotulo(i + 2, rotulo)
        break
      }
      i = this.gerarInstrucao(i, fim, escopo, nivel + 1)
    }

    this.emitirTrace('after', id, linha, escopo, null, nivel)
    return i
  }

  private gerarRepeat(
    indiceRepeat: number,
    fim: number,
    escopo: string[],
    nivel: number,
    rotulo: string | null
  ): number {
    const id = this.novoPonto(indiceRepeat, 'repeat', 'REPEAT', escopo)
    const linha = this.linha(this.tokens[indiceRepeat].inicio)

    this.emitir(`${rotulo ? `${rotulo}: ` : ''}REPEAT`, nivel)
    let i = indiceRepeat + 1
    this.emitirCheckpoint(id, linha, escopo, nivel + 1)

    while (i < fim) {
      if (this.tokens[i].palavra === 'UNTIL') break
      i = this.gerarInstrucao(i, fim, escopo, nivel + 1)
    }

    const ate = i
    if (this.tokens[ate]?.palavra !== 'UNTIL') {
      throw erro('REPEAT sem UNTIL.')
    }
    const fimRepetir = this.encontrarPalavra(ate + 1, fim, 'END')
    if (fimRepetir === -1 || this.tokens[fimRepetir + 1]?.palavra !== 'REPEAT') {
      throw erro('REPEAT sem END REPEAT.')
    }

    this.emitir(`UNTIL ${this.trecho(ate + 1, fimRepetir)}`, nivel)
    this.emitir(`END REPEAT${rotulo ? ` ${rotulo}` : ''};`, nivel)
    i = this.consumirRotulo(fimRepetir + 2, rotulo)

    this.emitirTrace('after', id, linha, escopo, null, nivel)
    return i
  }

  private gerarLoop(
    indiceLoop: number,
    fim: number,
    escopo: string[],
    nivel: number,
    rotulo: string | null
  ): number {
    const id = this.novoPonto(indiceLoop, 'loop', 'LOOP', escopo)
    const linha = this.linha(this.tokens[indiceLoop].inicio)

    this.emitir(`${rotulo ? `${rotulo}: ` : ''}LOOP`, nivel)
    let i = indiceLoop + 1
    this.emitirCheckpoint(id, linha, escopo, nivel + 1)

    while (i < fim) {
      if (
        this.tokens[i].palavra === 'END' &&
        this.tokens[i + 1]?.palavra === 'LOOP'
      ) {
        this.emitir(`END LOOP${rotulo ? ` ${rotulo}` : ''};`, nivel)
        i = this.consumirRotulo(i + 2, rotulo)
        break
      }
      i = this.gerarInstrucao(i, fim, escopo, nivel + 1)
    }

    this.emitirTrace('after', id, linha, escopo, null, nivel)
    return i
  }

  private gerarCase(
    indiceCase: number,
    fim: number,
    escopo: string[],
    nivel: number
  ): number {
    const id = this.novoPonto(indiceCase, 'case', 'CASE', escopo)
    const linha = this.linha(this.tokens[indiceCase].inicio)
    const primeiroWhen = this.encontrarPalavraEntre(
      indiceCase + 1,
      fim,
      ['WHEN', 'ELSE', 'END']
    )
    if (primeiroWhen === -1) throw erro('CASE sem WHEN.')

    this.emitirCheckpoint(id, linha, escopo, nivel)
    const expressao = this.trecho(indiceCase + 1, primeiroWhen)
    this.emitir(expressao ? `CASE ${expressao}` : 'CASE', nivel)

    let i = primeiroWhen
    while (i < fim) {
      const palavra = this.tokens[i].palavra
      if (palavra === 'WHEN') {
        const then = this.encontrarPalavra(i + 1, fim, 'THEN')
        if (then === -1) throw erro('WHEN sem THEN.')
        this.emitir(`WHEN ${this.trecho(i + 1, then)} THEN`, nivel)
        i = then + 1
        while (i < fim) {
          const proxima = this.tokens[i].palavra
          if (proxima === 'WHEN' || proxima === 'ELSE' || proxima === 'END') break
          i = this.gerarInstrucao(i, fim, escopo, nivel + 1)
        }
        continue
      }
      if (palavra === 'ELSE') {
        this.emitir('ELSE', nivel)
        i++
        while (i < fim) {
          if (this.tokens[i].palavra === 'END') break
          i = this.gerarInstrucao(i, fim, escopo, nivel + 1)
        }
        continue
      }
      if (palavra === 'END' && this.tokens[i + 1]?.palavra === 'CASE') {
        this.emitir('END CASE;', nivel)
        i = this.consumirPontoVirgula(i + 2)
        break
      }
      throw erro(`CASE com token inesperado: ${this.tokens[i].valor}`)
    }

    this.emitirTrace('after', id, linha, escopo, null, nivel)
    return i
  }

  private gerarSimples(
    inicio: number,
    fim: number,
    escopo: string[],
    nivel: number
  ): number {
    const pontoVirgula = this.encontrarSimbolo(inicio, fim, ';')
    if (pontoVirgula === -1) {
      throw erro('Instrução sem ponto e vírgula antes do fim do bloco.')
    }

    const texto = this.texto
      .slice(this.tokens[inicio].inicio, this.tokens[pontoVirgula].inicio)
      .trim()

    const linhaInstrucao = this.linha(this.tokens[inicio].inicio)
    if (/^(IF|CASE|WHILE|LOOP|REPEAT|BEGIN)\b/i.test(texto)) {
      throw erro(
        `Constructo fora do escopo do debugger na linha ${linhaInstrucao}: ${texto.slice(0, 80)}`
      )
    }

    if (
      !/^(SET|SELECT|WITH|INSERT|UPDATE|DELETE|REPLACE|CALL|SIGNAL|RETURN|LEAVE|ITERATE|DO|GET|RESIGNAL|OPEN|FETCH|CLOSE|PREPARE|EXECUTE|DEALLOCATE|CREATE|DROP|ALTER|TRUNCATE|RENAME|KILL|START|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(
        texto
      )
    ) {
      throw erro(`Instrução ainda não suportada: ${texto.slice(0, 80)}`)
    }

    const chamada = this.lerChamada(texto, inicio)
    const sinal = /^\s*(SIGNAL|RESIGNAL)\b/i.test(texto)
    const tipo: TipoPonto = chamada ? 'call' : sinal ? 'signal' : 'simple'
    const id = this.novoPonto(inicio, tipo, texto, escopo)
    const linha = this.linha(this.tokens[inicio].inicio)
    const chamadaInstrumentada =
      Boolean(chamada) && this.instrumentadas.has(chamada!.modulo.toLowerCase())

    this.emitirCheckpoint(id, linha, escopo, nivel)

    if (chamadaInstrumentada) {
      // O callee tem o próprio handler (que já desempilha o frame dele e
      // reemite); este bloco desempilha o frame empurrado aqui se o erro
      // atravessar — sem ele, quem captura no chamador segue no frame morto.
      this.emitir('BEGIN', nivel)
      this.emitir(
        'DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN CALL ohmy_dbg.leave_frame(); RESIGNAL; END;',
        nivel + 1
      )
      this.emitirChamadaDebug(
        `CALL ohmy_dbg.enter_frame('${escaparString(chamada!.modulo)}', ${linha}, ${this.serializarVariaveis(
          escopo
        )});`,
        nivel + 1
      )
      this.emitir(`${texto};`, nivel + 1)
      this.emitirChamadaDebug('CALL ohmy_dbg.leave_frame();', nivel + 1)
      this.emitir('END;', nivel)
    } else if (this.capturarExcecoes && !sinal) {
      this.emitirComExcecao(texto, id, linha, escopo, nivel)
    } else {
      this.emitir(`${texto};`, nivel)
    }

    const linhaContagem = /^(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(texto)
      ? 'ROW_COUNT()'
      : 'NULL'
    this.emitirTrace('after', id, linha, escopo, linhaContagem, nivel)

    return this.consumirPontoVirgula(pontoVirgula + 1)
  }

  private lerChamada(texto: string, indice: number): ChamadaProcedure | null {
    const encontrado = /^CALL\s+(`[^`]+`|[A-Za-z0-9_$]+)(?:\s*\.\s*(`[^`]+`|[A-Za-z0-9_$]+))?\s*\(/i.exec(
      texto
    )
    if (!encontrado) return null

    const primeiro = encontrado[1].replace(/`/g, '')
    const segundo = encontrado[2]?.replace(/`/g, '')
    const banco = segundo ? primeiro : this.banco
    const rotina = segundo ?? primeiro
    if (banco === 'ohmy_dbg') return null

    const chamada: ChamadaProcedure = {
      banco,
      rotina,
      modulo: `${banco}.${rotina}`,
      linha: this.linha(this.tokens[indice].inicio)
    }
    if (!this.chamadas.some((item) => item.modulo === chamada.modulo)) {
      this.chamadas.push(chamada)
    }
    return chamada
  }

  private novoPonto(
    indice: number,
    tipo: TipoPonto,
    texto: string,
    escopo: string[]
  ): number {
    const id = this.proximoId++
    this.pontos.push({
      id,
      linha: this.linha(this.tokens[indice].inicio),
      modulo: this.modulo,
      texto: texto.replace(/\s+/g, ' ').trim().slice(0, 140),
      tipo,
      variaveis: [...new Set(escopo)]
    })
    return id
  }

  private emitirCheckpoint(
    id: number,
    linha: number,
    escopo: string[],
    nivel: number
  ): void {
    // O espelho em user variables é feito pelo checkpoint somente quando ele
    // pausa, a partir do próprio snapshot (p_vars).
    this.emitirChamadaDebug(
      `CALL ohmy_dbg.${this.checkpoint}('before', '${escaparString(this.modulo)}', ${id}, ${linha}, ${this.serializarVariaveis(
        escopo
      )});`,
      nivel
    )

    // Edição de variável: o checkpoint avalia a expressão e marca
    // @ohmy_dbg_edit_aplicar; o valor é aplicado aqui, no código da rotina.
    const editaveis = [...new Set(escopo)].filter((nome) =>
      Boolean(variavelDebug(nome))
    )
    if (this.checkpoint !== 'checkpoint_fn' && editaveis.length > 0) {
      this.emitir('IF @ohmy_dbg_edit_aplicar = 1 THEN', nivel)
      this.emitir('  BEGIN', nivel)
      this.emitir(
        '    DECLARE CONTINUE HANDLER FOR SQLEXCEPTION BEGIN END;',
        nivel
      )
      for (const nome of editaveis) {
        this.emitir(
          `    IF @ohmy_dbg_edit_nome = '${escaparString(
            nome
          )}' THEN SET ${identificador(nome)} = @ohmy_dbg_edit_result; END IF;`,
          nivel
        )
      }
      this.emitir('  END;', nivel)
      this.emitir('  SET @ohmy_dbg_edit_aplicar = 0;', nivel)
      this.emitir('  SET @ohmy_dbg_edit_nome = NULL;', nivel)
      this.emitir('END IF;', nivel)
    }
  }

  private emitirTrace(
    evento: 'after' | 'enter' | 'exit',
    id: number,
    linha: number,
    escopo: string[],
    contagem: string | null,
    nivel: number
  ): void {
    this.emitirChamadaDebug(
      `CALL ohmy_dbg.trace('${evento}', '${escaparString(this.modulo)}', ${id}, ${linha}, ${contagem}, ${this.serializarVariaveis(
        escopo
      )}, NULL, NULL, NULL);`,
      nivel
    )
  }

  private serializarVariaveis(escopo: string[]): string {
    const nomes = [...new Set(escopo)]
    if (nomes.length === 0) return 'NULL'

    // Formato compatível com MySQL 5.1 (sem JSON_OBJECT):
    // nome=HEX(valor);nome2=HEX(valor2);...; NULL vira "~".
    const partes: string[] = []
    nomes.forEach((nome, indice) => {
      partes.push(`'${escaparString(nome)}='`)
      partes.push(
        `IFNULL(HEX(LEFT(CAST(${identificador(
          nome
        )} AS CHAR), ${LIMITE_VARIAVEL_JSON})), '~')`
      )
      if (indice < nomes.length - 1) partes.push(`';'`)
    })

    return `CONCAT(${partes.join(', ')})`
  }

  private trecho(inicio: number, fim: number): string {
    return this.texto
      .slice(this.tokens[inicio].inicio, this.tokens[fim].inicio)
      .trim()
  }

  private encontrarPalavra(
    inicio: number,
    fim: number,
    palavra: string
  ): number {
    let parenteses = 0
    let casos = 0

    for (let i = inicio; i < fim; i++) {
      const token = this.tokens[i]
      if (token.valor === '(') {
        parenteses++
        continue
      }
      if (token.valor === ')') {
        parenteses--
        continue
      }
      if (parenteses > 0) continue

      if (token.palavra === 'CASE') {
        casos++
        continue
      }
      if (token.palavra === 'END' && this.tokens[i + 1]?.palavra === 'CASE') {
        casos = Math.max(0, casos - 1)
        i++
        continue
      }
      if (token.palavra === palavra && casos === 0) return i
    }

    return -1
  }

  private encontrarPalavraEntre(
    inicio: number,
    fim: number,
    palavras: string[]
  ): number {
    let parenteses = 0
    let casos = 0

    for (let i = inicio; i < fim; i++) {
      const token = this.tokens[i]
      if (token.valor === '(') {
        parenteses++
        continue
      }
      if (token.valor === ')') {
        parenteses--
        continue
      }
      if (parenteses > 0) continue

      if (token.palavra === 'CASE') {
        casos++
        continue
      }
      if (token.palavra === 'END' && this.tokens[i + 1]?.palavra === 'CASE') {
        casos = Math.max(0, casos - 1)
        i++
        continue
      }
      if (casos === 0 && palavras.includes(token.palavra)) return i
    }

    return -1
  }

  private encontrarSimbolo(inicio: number, fim: number, simbolo: string): number {
    for (let i = inicio; i < fim; i++) {
      if (this.tokens[i].valor === simbolo) return i
    }
    return -1
  }

  private consumirPontoVirgula(indice: number): number {
    if (this.tokens[indice]?.valor === ';') return indice + 1
    return indice
  }

  private consumirRotulo(indice: number, rotulo: string | null): number {
    let i = indice
    if (
      rotulo &&
      this.tokens[i]?.palavra === rotulo.toUpperCase()
    ) {
      i++
    }
    return this.consumirPontoVirgula(i)
  }

  /**
   * Executa a instrução dentro de um bloco com EXIT HANDLER de SQLEXCEPTION:
   * registra o erro, pausa se o usuário pediu break on exception e reemite a
   * exceção original com RESIGNAL. Disponível apenas em MySQL 5.6+.
   */
  private emitirComExcecao(
    texto: string,
    id: number,
    linha: number,
    escopo: string[],
    nivel: number
  ): void {
    if (!this.capturarExcecoes) {
      this.emitir(`${texto};`, nivel)
      return
    }

    const variaveis = this.serializarVariaveis(escopo)
    const modulo = escaparString(this.modulo)

    this.emitir('BEGIN', nivel)
    this.emitir('DECLARE EXIT HANDLER FOR SQLEXCEPTION', nivel + 1)
    this.emitir('BEGIN', nivel + 1)
    this.emitir('GET DIAGNOSTICS CONDITION 1', nivel + 2)
    this.emitir('  @ohmy_dbg_err_no = MYSQL_ERRNO,', nivel + 2)
    this.emitir('  @ohmy_dbg_err_state = RETURNED_SQLSTATE,', nivel + 2)
    this.emitir('  @ohmy_dbg_err_msg = MESSAGE_TEXT;', nivel + 2)
    this.emitir('IF @ohmy_dbg_session IS NOT NULL THEN', nivel + 2)
    this.emitir(
      `  CALL ohmy_dbg.trace('exception', '${modulo}', ${id}, ${linha}, NULL, ${variaveis}, CONCAT('ERRO ', IFNULL(@ohmy_dbg_err_no, ''), ' (', IFNULL(@ohmy_dbg_err_state, ''), '): ', IFNULL(@ohmy_dbg_err_msg, '')), @ohmy_dbg_err_no, @ohmy_dbg_err_state);`,
      nivel + 2
    )
    this.emitir('  IF @ohmy_dbg_parar_excecao = 1 THEN', nivel + 2)
    this.emitir('    SET @ohmy_dbg_exception = 1;', nivel + 2)
    this.emitir(
      `    CALL ohmy_dbg.${this.checkpoint}('before', '${modulo}', ${id}, ${linha}, ${variaveis});`,
      nivel + 2
    )
    this.emitir('    SET @ohmy_dbg_exception = 0;', nivel + 2)
    this.emitir('  END IF;', nivel + 2)
    this.emitir('END IF;', nivel + 2)
    this.emitir('RESIGNAL;', nivel + 2)
    this.emitir('END;', nivel + 1)
    this.emitir(`${texto};`, nivel + 1)
    this.emitir('END;', nivel)
  }

  /**
   * Chamadas ao engine dentro de uma procedure com handler do usuário ficam
   * em um bloco com handler NOT FOUND vazio. No MySQL 5.5 um NOT FOUND tratado
   * dentro de uma procedure chamada ainda propaga para o handler externo; o
   * bloco impede que o cursor do usuário receba eventos do próprio debugger.
   */
  private emitirChamadaDebug(sql: string, nivel: number): void {
    if (!this.temHandlers) {
      this.emitir(sql, nivel)
      return
    }

    this.emitir('BEGIN', nivel)
    this.emitir('DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;', nivel + 1)
    this.emitir(sql, nivel + 1)
    this.emitir('END;', nivel)
  }

  private emitir(linha: string, nivel: number): void {
    const prefixo = '  '.repeat(nivel)
    this.saida.push(
      linha
        .split('\n')
        .map((parte) => `${prefixo}${parte}`)
        .join('\n')
    )
  }

  private linha(posicao: number): number {
    let baixo = 0
    let alto = this.linhas.length - 1
    while (baixo <= alto) {
      const meio = (baixo + alto) >> 1
      if (this.linhas[meio] < posicao) baixo = meio + 1
      else alto = meio - 1
    }
    return baixo + 1
  }
}

/** Instrumenta uma procedure. Lança erro para constructos fora do subconjunto. */
/** Nome do user variable que espelha uma variável local para o evaluator. */
export function variavelDebug(nome: string): string | null {
  return /^[A-Za-z0-9_$]+$/.test(nome) ? `@ohmy_dbg_v_${nome}` : null
}

/**
 * Reescreve uma expressão do usuário para usar os user variables espelhados no
 * checkpoint. Recusa múltiplas instruções/comentários e respeita strings e
 * identificadores entre crases.
 */
export function reescreverExpressao(
  expressao: string,
  nomes: string[]
): string {
  const texto = expressao.trim()
  if (!texto) throw erro('Informe uma expressão para avaliar.')
  if (texto.length > 2000) throw erro('A expressão é longa demais.')
  if (/[;\0]/.test(texto) || /--|#|\/\*/.test(texto)) {
    throw erro('A expressão deve conter apenas uma consulta/expressão SQL.')
  }

  const mapa = new Map<string, string>()
  for (const nome of nomes) {
    const userVar = variavelDebug(nome)
    if (userVar) mapa.set(nome, userVar)
  }

  let saida = ''
  let i = 0
  while (i < texto.length) {
    const atual = texto[i]

    if (atual === "'" || atual === '"' || atual === '`') {
      const inicio = i
      const aspas = atual
      i++
      while (i < texto.length) {
        if (texto[i] === '\\') {
          i += 2
          continue
        }
        if (texto[i] === aspas) {
          if (texto[i + 1] === aspas) {
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      saida += texto.slice(inicio, i)
      continue
    }

    if (/[A-Za-z0-9_$]/.test(atual)) {
      const inicio = i
      while (i < texto.length && /[A-Za-z0-9_$]/.test(texto[i])) i++
      const palavra = texto.slice(inicio, i)
      saida += mapa.get(palavra) ?? palavra
      continue
    }

    saida += atual
    i++
  }

  return saida
}

export interface ProcedureExtraida {
  /** DDL do CREATE da rotina, sem DROP/comandos anteriores. */
  ddl: string
  nome: string
  banco: string | null
  /** Tipo do objeto extraído. */
  tipo: TipoRotina
  /** Linha (1-based) do CREATE no SQL original do editor. */
  inicioLinha: number
}

function nomeDoToken(token: Token | undefined): string | null {
  if (!token) return null
  if (token.valor.startsWith('`')) {
    return token.valor.slice(1, -1).replace(/``/g, '`')
  }
  return token.palavra ? token.valor : null
}

const PALAVRAS_ROTINA: Record<string, TipoRotina> = {
  PROCEDURE: 'procedimento',
  FUNCTION: 'funcao',
  TRIGGER: 'trigger',
  EVENT: 'evento'
}

/** Extrai o CREATE de uma procedure/function/trigger/event de um script. */
export function extrairProcedureDeSql(sql: string): ProcedureExtraida | null {
  const tokens = tokenizar(sql)

  for (let i = 0; i < tokens.length; i++) {
    if (!PALAVRAS_ROTINA[tokens[i].palavra]) continue
    const tipo = PALAVRAS_ROTINA[tokens[i].palavra]

    let create = -1
    for (let j = i - 1; j >= 0; j--) {
      if (tokens[j].valor === ';') break
      if (tokens[j].palavra === 'CREATE') {
        create = j
        break
      }
    }
    if (create === -1) continue

    const primeiro = tokens[i + 1]
    const primeiroNome = nomeDoToken(primeiro)
    if (!primeiroNome) continue

    let banco: string | null = null
    let nome = primeiroNome
    if (
      tokens[i + 2]?.valor === '.' &&
      nomeDoToken(tokens[i + 3]) !== null
    ) {
      banco = primeiroNome
      nome = nomeDoToken(tokens[i + 3]) as string
    }

    let begin = -1
    for (let j = i + 1; j < tokens.length; j++) {
      if (tokens[j].palavra === 'BEGIN') {
        begin = j
        break
      }
      if (tokens[j].valor === ';') break
    }
    if (begin === -1) continue

    const pilha: Array<'begin' | 'case'> = ['begin']
    let fim = -1
    for (let j = begin + 1; j < tokens.length; j++) {
      const palavra = tokens[j].palavra
      if (palavra === 'BEGIN') {
        pilha.push('begin')
        continue
      }
      if (palavra === 'CASE') {
        pilha.push('case')
        continue
      }
      if (palavra !== 'END') continue

      const proxima = tokens[j + 1]?.palavra ?? ''
      if (proxima === 'CASE') {
        if (pilha.pop() !== 'case') return null
        j++
        continue
      }
      if (
        proxima === 'IF' ||
        proxima === 'LOOP' ||
        proxima === 'WHILE' ||
        proxima === 'REPEAT'
      ) {
        j++
        continue
      }

      const topo = pilha.pop()
      if (!topo) return null
      if (topo === 'begin' && pilha.length === 0) {
        fim = j
        break
      }
    }
    if (fim === -1) continue

    let fimChar = tokens[fim].fim
    if (tokens[fim + 1]?.valor === ';') fimChar = tokens[fim + 1].fim

    return {
      ddl: sql.slice(tokens[create].inicio, fimChar).trim(),
      nome,
      banco,
      tipo,
      inicioLinha: sql.slice(0, tokens[create].inicio).split('\n').length
    }
  }

  return null
}

/** Troca o nome da rotina no CREATE, preservando o schema se qualificado. */
export function renomearProcedure(
  ddl: string,
  novoNome: string,
  tipo: TipoRotina = 'procedimento'
): string {
  const palavra: Record<TipoRotina, string> = {
    procedimento: 'PROCEDURE',
    funcao: 'FUNCTION',
    trigger: 'TRIGGER',
    evento: 'EVENT'
  }
  const tokens = tokenizar(ddl)
  const indice = tokens.findIndex(
    (token) => token.palavra === palavra[tipo]
  )
  if (indice === -1) throw erro('CREATE da rotina não encontrado.')

  const primeiro = tokens[indice + 1]
  if (!nomeDoToken(primeiro)) {
    throw erro('Nome da rotina não encontrado.')
  }

  const qualificado =
    tokens[indice + 2]?.valor === '.' && nomeDoToken(tokens[indice + 3])
  const nomeToken = qualificado ? tokens[indice + 3] : primeiro

  return (
    ddl.slice(0, nomeToken.inicio) +
    identificador(novoNome) +
    ddl.slice(nomeToken.fim)
  )
}

/**
 * Constrói um CREATE PROCEDURE a partir do corpo de um CREATE EVENT.
 *
 * Events não aceitam `ALTER EVENT ... AT NOW()` no fluxo de debug (o scheduler
 * roda em outra sessão) e o corpo pode usar SQL dinâmico. Rodar o corpo como
 * procedure na conexão de debug resolve os dois pontos. O prefixo até o `DO` é
 * trocado preservando a contagem de linhas, então os breakpoints continuam
 * alinhados ao texto original do evento exibido na interface.
 */
export function eventoComoProcedimento(
  ddl: string,
  banco: string,
  nome: string
): string {
  const tokens = tokenizar(ddl)
  const indiceEvento = tokens.findIndex((token) => token.palavra === 'EVENT')
  if (indiceEvento === -1) throw erro('CREATE EVENT não encontrado.')

  let inicioCorpo = -1
  for (let i = indiceEvento + 1; i < tokens.length; i++) {
    if (tokens[i].palavra === 'BEGIN') {
      inicioCorpo = i
      break
    }
  }
  if (inicioCorpo === -1) {
    throw erro('O evento precisa usar um bloco BEGIN...END para ser depurado.')
  }

  let marcaDo: Token | null = null
  for (let i = inicioCorpo - 1; i > indiceEvento; i--) {
    if (tokens[i].palavra === 'DO') {
      marcaDo = tokens[i]
      break
    }
  }
  if (!marcaDo) throw erro('Não foi possível localizar o DO do evento.')

  const prefixo = ddl.slice(0, marcaDo.fim)
  const quebras = (prefixo.match(/\n/g) ?? []).length
  const novoPrefixo =
    `CREATE PROCEDURE ${identificador(banco)}.${identificador(nome)}()` +
    '\n'.repeat(quebras)

  return novoPrefixo + ddl.slice(marcaDo.fim)
}

/** Parâmetro OUT sintético que recebe o retorno da function convertida. */
export const PARAMETRO_RETORNO_FUNCAO = '__ohmy_dbg_retorno'

const ROTULO_RETORNO = '__ohmy_dbg_retorno_label'

/**
 * Converte uma function em uma procedure temporária para permitir pausa e
 * passo a passo. O corpo e as linhas são preservados; cada `RETURN expr` vira
 * `SET retorno = expr; LEAVE rotulo;`, e o `BEGIN` externo recebe um rótulo.
 * A function original não é tocada.
 */
export function funcaoComoProcedimento(
  ddl: string,
  banco: string,
  nome: string
): string {
  const tokens = tokenizar(ddl)
  const indiceFuncao = tokens.findIndex((token) => token.palavra === 'FUNCTION')
  if (indiceFuncao === -1) throw erro('CREATE FUNCTION não encontrado.')

  let abre = -1
  for (let i = indiceFuncao + 1; i < tokens.length; i++) {
    if (tokens[i].valor === '(') {
      abre = i
      break
    }
  }
  if (abre === -1) {
    throw erro('Não foi possível localizar a lista de parâmetros da function.')
  }

  let profundidade = 0
  let fecha = -1
  for (let i = abre; i < tokens.length; i++) {
    if (tokens[i].valor === '(') profundidade++
    else if (tokens[i].valor === ')') {
      profundidade--
      if (profundidade === 0) {
        fecha = i
        break
      }
    }
  }
  if (fecha === -1) {
    throw erro('A lista de parâmetros da function não foi fechada.')
  }

  const indiceRetorna = tokens.findIndex(
    (token, indice) => indice > fecha && token.palavra === 'RETURNS'
  )
  if (indiceRetorna === -1) throw erro('RETURNS não encontrado na function.')

  let indiceCorpo = -1
  for (let i = indiceRetorna + 1; i < tokens.length; i++) {
    if (tokens[i].palavra === 'BEGIN') {
      indiceCorpo = i
      break
    }
  }
  if (indiceCorpo === -1) {
    throw erro(
      'A function precisa usar um bloco BEGIN...END para ser depurada como procedure.'
    )
  }

  const trechoRetorno = ddl.slice(
    tokens[indiceRetorna].fim,
    tokens[indiceCorpo].inicio
  )
  const tipoRetorno = /^\s*([\s\S]+?)(?=\s+(?:DETERMINISTIC|NOT\s+DETERMINISTIC|NO\s+SQL|READS\s+SQL\s+DATA|MODIFIES\s+SQL\s+DATA|CONTAINS\s+SQL|SQL\s+SECURITY|COMMENT|LANGUAGE)\b|$)/i
    .exec(trechoRetorno)?.[1]
    ?.trim()
  if (!tipoRetorno) {
    throw erro('Não foi possível identificar o tipo de retorno da function.')
  }

  const parametros = ddl.slice(tokens[abre].fim, tokens[fecha].inicio)
  const assinaturaRetorno = `OUT ${identificador(PARAMETRO_RETORNO_FUNCAO)} ${tipoRetorno}`
  const novosParametros = parametros.trim()
    ? `${parametros}, ${assinaturaRetorno}`
    : `${parametros}${assinaturaRetorno}`
  const seguranca = /\bSQL\s+SECURITY\s+(DEFINER|INVOKER)\b/i.exec(trechoRetorno)

  const edicoes: Array<{ inicio: number; fim: number; texto: string }> = [
    ...(seguranca
      ? [
          {
            inicio: tokens[fecha].fim,
            fim: tokens[fecha].fim,
            texto: ` SQL SECURITY ${seguranca[1].toUpperCase()}`
          }
        ]
      : []),
    {
      inicio: tokens[indiceFuncao].inicio,
      fim: tokens[indiceFuncao].fim,
      texto: 'PROCEDURE'
    },
    {
      inicio: tokens[indiceFuncao + 1].inicio,
      fim: tokens[abre].inicio,
      texto: (() => {
        const original = ddl.slice(
          tokens[indiceFuncao + 1].inicio,
          tokens[abre].inicio
        )
        const quebras = (original.match(/\n/g) ?? []).length
        return (
          `${identificador(banco)}.${identificador(nome)}` +
          '\n'.repeat(quebras)
        )
      })()
    },
    {
      inicio: tokens[abre].fim,
      fim: tokens[fecha].inicio,
      texto: novosParametros
    },
    {
      inicio: tokens[indiceRetorna].inicio,
      fim: tokens[indiceCorpo].inicio,
      texto: (() => {
        const quebras = (
          ddl.slice(tokens[indiceRetorna].inicio, tokens[indiceCorpo].inicio)
            .match(/\n/g) ?? []
        ).length
        return quebras > 0 ? '\n'.repeat(quebras) : ' '
      })()
    },
    {
      inicio: tokens[indiceCorpo].inicio,
      fim: tokens[indiceCorpo].fim,
      // Bloco externo na mesma linha: o LEAVE do RETURN cai DEPOIS do bloco
      // rotulado, onde o instrumentador emite o trace de saída — sem o
      // wrapper, o exit ficava dentro do bloco rotulado e era pulado.
      texto: `BEGIN ${ROTULO_RETORNO}: BEGIN`
    },
    {
      inicio: ddl.length,
      fim: ddl.length,
      texto: ' END'
    }
  ]

  let retornos = 0
  for (let i = indiceCorpo + 1; i < tokens.length; i++) {
    if (tokens[i].palavra !== 'RETURN') continue

    let nivel = 0
    let fim = -1
    for (let j = i + 1; j < tokens.length; j++) {
      if (tokens[j].valor === '(') nivel++
      else if (tokens[j].valor === ')') nivel--
      else if (tokens[j].valor === ';' && nivel === 0) {
        fim = j
        break
      }
    }
    if (fim === -1) {
      throw erro('RETURN sem ponto e vírgula na function.')
    }

    edicoes.push({
      inicio: tokens[i].inicio,
      fim: tokens[i].fim,
      texto: `SET ${identificador(PARAMETRO_RETORNO_FUNCAO)} =`
    })
    edicoes.push({
      inicio: tokens[fim].fim,
      fim: tokens[fim].fim,
      texto: ` LEAVE ${ROTULO_RETORNO};`
    })
    retornos++
  }

  if (retornos === 0) {
    throw erro(
      'A function não possui RETURN; não é possível convertê-la em procedure.'
    )
  }

  let convertida = ddl
  for (const edicao of edicoes.sort((a, b) => b.inicio - a.inicio)) {
    convertida =
      convertida.slice(0, edicao.inicio) +
      edicao.texto +
      convertida.slice(edicao.fim)
  }
  return convertida
}

/** Nome único para a cópia temporária usada ao depurar o editor. */
export function gerarNomeTemporario(nome: string): string {
  const base =
    nome
      .replace(/[^A-Za-z0-9_$]/g, '_')
      .replace(/^_+/, '')
      .slice(0, 36) || 'proc'
  const sufixo = `${Date.now().toString(36).slice(-5)}${Math.random()
    .toString(36)
    .slice(2, 5)}`
  return `__ohmy_dbg_${base}_${sufixo}`.slice(0, 64)
}

const MARCADOR_INSTRUMENTADO =
  /CALL\s+ohmy_dbg\.(checkpoint_fn|checkpoint|enter_frame|leave_frame|trace)\b/i

/** Detecta uma rotina que já passou pelo instrumentador (ou ficou órfã). */
export function ddlPareceInstrumentada(ddl: string): boolean {
  return MARCADOR_INSTRUMENTADO.test(ddl)
}

export function instrumentarProcedure(
  banco: string,
  rotina: string,
  ddl: string,
  opcoes: OpcoesInstrumentacao = {}
): ProcedureInstrumentada {
  if (ddlPareceInstrumentada(ddl)) {
    throw erro(
      `A rotina ${banco}.${rotina} já está instrumentada. Restaure a definição original antes de depurar.`
    )
  }
  const texto = ddl.trim().replace(/;+$/, '')
  const resultado = new Instrumentador(texto, banco, rotina, opcoes).instrumentar()
  return {
    ddl: resultado.ddl,
    variaveis: resultado.variaveis,
    parametros: resultado.parametros,
    instrucoes: resultado.instrucoes,
    pontos: resultado.pontos,
    chamadas: resultado.chamadas
  }
}

export type EventoTrigger = 'INSERT' | 'UPDATE' | 'DELETE'

export interface ColunaTrigger {
  origem: 'NEW' | 'OLD'
  coluna: string
}

export interface AnaliseTrigger {
  evento: EventoTrigger
  tabelaBanco: string | null
  tabela: string
  colunas: ColunaTrigger[]
  /** Índices dos tokens BEGIN e END do corpo. */
  inicioCorpo: number
  fimCorpo: number
}

export interface ParametroTrigger {
  /** Nome interno do parâmetro na procedure temporária. */
  nome: string
  origem: 'NEW' | 'OLD'
  coluna: string
  tipo: string
}

export interface ColunaTabelaTrigger {
  nome: string
  tipo: string
  /** Texto de COLUMN_DEFAULT (já com aspas quando for string). */
  padrao: string | null
  nulo: boolean
  /** EXTRA do information_schema (auto_increment, generated...). */
  extra: string
  dataType: string
}

export interface TriggerConvertida {
  ddl: string
  parametros: ParametroTrigger[]
  evento: EventoTrigger
  tabela: string
  tabelaBanco: string | null
  /** Metadados das colunas da tabela, usados para defaults no mock. */
  colunasTabela: ColunaTabelaTrigger[]
}

function palavraDoToken(token: Token | undefined): string {
  if (!token) return ''
  if (token.palavra) return token.palavra
  if (token.valor.startsWith('`')) {
    return token.valor.slice(1, -1).replace(/``/g, '`').toUpperCase()
  }
  return ''
}

/** Localiza o BEGIN...END externo do corpo de um trigger. */
function blocoDoTrigger(
  tokens: Token[],
  aPartirDe: number
): { inicio: number; fim: number } | null {
  let begin = -1
  for (let i = aPartirDe; i < tokens.length; i++) {
    if (tokens[i].palavra === 'BEGIN') {
      begin = i
      break
    }
    if (tokens[i].valor === ';') break
  }
  if (begin === -1) return null

  const pilha: Array<'begin' | 'case'> = ['begin']
  for (let j = begin + 1; j < tokens.length; j++) {
    const palavra = tokens[j].palavra
    if (palavra === 'BEGIN') {
      pilha.push('begin')
      continue
    }
    if (palavra === 'CASE') {
      pilha.push('case')
      continue
    }
    if (palavra !== 'END') continue

    const proxima = tokens[j + 1]?.palavra ?? ''
    if (proxima === 'CASE') {
      if (pilha.pop() !== 'case') return null
      j++
      continue
    }
    if (
      proxima === 'IF' ||
      proxima === 'LOOP' ||
      proxima === 'WHILE' ||
      proxima === 'REPEAT'
    ) {
      j++
      continue
    }

    const topo = pilha.pop()
    if (!topo) return null
    if (topo === 'begin' && pilha.length === 0) {
      return { inicio: begin, fim: j }
    }
  }
  return null
}

/** Lê evento, tabela e referências NEW.col/OLD.col de um CREATE TRIGGER. */
export function analisarTrigger(ddl: string): AnaliseTrigger {
  const tokens = tokenizar(ddl)
  const indiceTrigger = tokens.findIndex((token) => token.palavra === 'TRIGGER')
  if (indiceTrigger === -1) throw erro('CREATE TRIGGER não encontrado.')

  let evento: EventoTrigger | null = null
  let indiceOn = -1
  for (let i = indiceTrigger + 1; i < tokens.length; i++) {
    const palavra = tokens[i].palavra
    if (palavra === 'INSERT' || palavra === 'UPDATE' || palavra === 'DELETE') {
      evento = palavra
    }
    if (palavra === 'ON') {
      indiceOn = i
      break
    }
  }
  if (!evento || indiceOn === -1) {
    throw erro('Evento ou tabela do trigger não encontrado.')
  }

  const primeiro = nomeDoToken(tokens[indiceOn + 1])
  if (!primeiro) throw erro('Tabela do trigger não encontrada.')
  let tabelaBanco: string | null = null
  let tabela = primeiro
  if (tokens[indiceOn + 2]?.valor === '.' && nomeDoToken(tokens[indiceOn + 3])) {
    tabelaBanco = primeiro
    tabela = nomeDoToken(tokens[indiceOn + 3]) as string
  }

  const bloco = blocoDoTrigger(tokens, indiceOn + 1)
  if (!bloco) {
    throw erro(
      'O trigger precisa usar um bloco BEGIN...END para ser depurado como procedure.'
    )
  }

  const colunas: ColunaTrigger[] = []
  const vistos = new Set<string>()
  for (let i = bloco.inicio + 1; i < bloco.fim; i++) {
    const origem = palavraDoToken(tokens[i])
    if (origem !== 'NEW' && origem !== 'OLD') continue
    if (tokens[i + 1]?.valor !== '.') continue
    const coluna = nomeDoToken(tokens[i + 2])
    if (!coluna) continue
    const chave = `${origem}:${coluna.toLowerCase()}`
    if (vistos.has(chave)) continue
    vistos.add(chave)
    colunas.push({ origem, coluna })
  }

  return {
    evento,
    tabelaBanco,
    tabela,
    colunas,
    inicioCorpo: bloco.inicio,
    fimCorpo: bloco.fim
  }
}

/**
 * Mocka o corpo de um trigger como procedure: cada `NEW.col`/`OLD.col` usado
 * no corpo vira um parâmetro IN (`__od_n_1`, `__od_o_1`...) com o tipo real da
 * coluna. As linhas do corpo são preservadas para o mapa do debugger.
 */
export function triggerComoProcedimento(
  ddl: string,
  banco: string,
  nome: string,
  tipos: Record<string, string>,
  colunasTabela: ColunaTabelaTrigger[] = []
): TriggerConvertida {
  const analise = analisarTrigger(ddl)
  const tokens = tokenizar(ddl)
  const parametros: ParametroTrigger[] = []
  const nomes = new Map<string, string>()
  const contagem = { NEW: 0, OLD: 0 }

  for (const coluna of analise.colunas) {
    const tipo = tipos[coluna.coluna.toLowerCase()] ?? 'TEXT'
    const indice = ++contagem[coluna.origem]
    const nomeParametro = `__od_${coluna.origem === 'NEW' ? 'n' : 'o'}_${indice}`
    parametros.push({
      nome: nomeParametro,
      origem: coluna.origem,
      coluna: coluna.coluna,
      tipo
    })
    nomes.set(`${coluna.origem}:${coluna.coluna.toLowerCase()}`, nomeParametro)
  }

  const substituicoes: Array<{ inicio: number; fim: number; texto: string }> = []
  for (let i = analise.inicioCorpo + 1; i < analise.fimCorpo; i++) {
    const origem = palavraDoToken(tokens[i])
    if (origem !== 'NEW' && origem !== 'OLD') continue
    if (tokens[i + 1]?.valor !== '.') continue
    const coluna = nomeDoToken(tokens[i + 2])
    if (!coluna) continue
    const nomeParametro = nomes.get(`${origem}:${coluna.toLowerCase()}`)
    if (!nomeParametro) continue
    substituicoes.push({
      inicio: tokens[i].inicio,
      fim: tokens[i + 2].fim,
      texto: identificador(nomeParametro)
    })
  }

  const base = tokens[analise.inicioCorpo].inicio
  let corpo = ddl.slice(base, tokens[analise.fimCorpo].fim)
  substituicoes.sort((a, b) => b.inicio - a.inicio)
  for (const substituicao of substituicoes) {
    const inicio = substituicao.inicio - base
    const fim = substituicao.fim - base
    corpo = corpo.slice(0, inicio) + substituicao.texto + corpo.slice(fim)
  }

  const lista = parametros
    .map((parametro) => `IN ${identificador(parametro.nome)} ${parametro.tipo}`)
    .join(', ')
  const quebras = (ddl.slice(0, base).match(/\n/g) ?? []).length
  const assinatura = `CREATE PROCEDURE ${identificador(banco)}.${identificador(nome)}(${lista})`

  return {
    ddl: `${assinatura}${'\n'.repeat(quebras)}${corpo}`,
    parametros,
    evento: analise.evento,
    tabela: analise.tabela,
    tabelaBanco: analise.tabelaBanco,
    colunasTabela
  }
}
