/**
 * Máscara local de strings/comentários (mesmo contrato de `mascararSql` em
 * `sql.ts`, que este arquivo não importa para o carregador dos testes —
 * `node --experimental-strip-types` — resolver os imports entre arquivos).
 */
function mascararSql(texto: string): string {
  const saida = texto.split('')
  const apagar = (inicio: number, fim: number): void => {
    for (let j = inicio; j < fim; j++) if (saida[j] !== '\n') saida[j] = ' '
  }
  const fimDeTexto = (inicio: number, aspas: string): number => {
    let i = inicio + 1
    while (i < texto.length) {
      if (texto[i] === '\\') i += 2
      else if (texto[i] === aspas) {
        if (aspas !== '`' && texto[i + 1] === aspas) i += 2
        else return i + 1
      } else i++
    }
    return texto.length
  }
  let i = 0
  while (i < texto.length) {
    const atual = texto[i]
    if (atual === "'" || atual === '"' || atual === '`') {
      const fim = fimDeTexto(i, atual)
      if (atual !== '`') apagar(i, fim)
      i = fim
    } else if (atual === '-' && texto[i + 1] === '-') {
      const fim = texto.indexOf('\n', i)
      const ate = fim === -1 ? texto.length : fim
      apagar(i, ate)
      i = ate
    } else if (atual === '#') {
      const fim = texto.indexOf('\n', i)
      const ate = fim === -1 ? texto.length : fim
      apagar(i, ate)
      i = ate
    } else if (atual === '/' && texto[i + 1] === '*') {
      const fim = texto.indexOf('*/', i + 2)
      const ate = fim === -1 ? texto.length : fim + 2
      apagar(i, ate)
      i = ate
    } else i++
  }
  return saida.join('')
}

/**
 * Suporte ao EXPLAIN visual: conversão da instrução para uma consulta
 * equivalente somente-leitura e leitura do plano (JSON do MySQL 5.6+ ou
 * tabular das versões antigas, como o 5.1).
 *
 * No MySQL antigo, `EXPLAIN` sobre UPDATE/DELETE é aceito em parte, mas as
 * ferramentas costumam explicar a forma convertida em SELECT — é o que este
 * módulo faz: o plano sai do `SELECT *` com o mesmo FROM/JOIN/WHERE, sem
 * executar nada destrutivo.
 */

export interface ConversaoExplain {
  /** Consulta equivalente (sem o prefixo EXPLAIN). */
  consulta: string
  /** `true` quando a instrução original era DML e foi convertida. */
  convertida: boolean
}

interface PalavraTopo {
  palavra: string
  inicio: number
  fim: number
}

/** Palavras-chave no nível superior (fora de parênteses/strings/comentários). */
function palavrasTopo(mascarado: string): PalavraTopo[] {
  const encontradas: PalavraTopo[] = []
  let profundidade = 0
  let i = 0
  while (i < mascarado.length) {
    const atual = mascarado[i]
    if (atual === '(') profundidade++
    else if (atual === ')') profundidade = Math.max(0, profundidade - 1)
    else if (profundidade === 0 && /[A-Za-z_]/.test(atual)) {
      const achado = /^[A-Za-z_][A-Za-z0-9_]*/.exec(mascarado.slice(i))
      if (achado) {
        encontradas.push({
          palavra: achado[0].toUpperCase(),
          inicio: i,
          fim: i + achado[0].length
        })
        i += achado[0].length
        continue
      }
    }
    i++
  }
  return encontradas
}

function primeiraPalavra(mascarado: string, palavras: string[], apos = 0): PalavraTopo | null {
  return (
    palavrasTopo(mascarado).find((item) => item.inicio >= apos && palavras.includes(item.palavra)) ??
    null
  )
}

/** Fim do trecho (WHERE...) cortado nas cláusulas seguintes no topo. */
function fimDoTrecho(mascarado: string, inicio: number, corte: string[]): number {
  const proxima = primeiraPalavra(mascarado, corte, inicio)
  return proxima ? proxima.inicio : mascarado.length
}

/**
 * Converte uma instrução em consulta explicável:
 * - SELECT/WITH/TABLE: como está;
 * - UPDATE t [JOIN...] SET ... WHERE ...: `SELECT * FROM t ... WHERE ...`
 *   (o JOIN/ON fica dentro das referências, como o servidor aceita);
 * - DELETE FROM t WHERE ...: idem;
 * - INSERT/REPLACE ... SELECT/TABLE: explica só a consulta de origem
 *   (sem o `ON DUPLICATE KEY UPDATE`);
 * - INSERT ... VALUES/SET: sem plano de acesso — `null`.
 */
export function converterParaExplain(sqlOriginal: string): ConversaoExplain | null {
  const stmt = sqlOriginal.trim().replace(/;+\s*$/, '')
  if (!stmt) return null
  const mascarado = mascararSql(stmt)
  const topo = palavrasTopo(mascarado)
  const primeira = topo[0]
  if (!primeira) return null

  if (['SELECT', 'WITH', 'TABLE'].includes(primeira.palavra) || stmt.startsWith('(')) {
    return { consulta: stmt, convertida: false }
  }

  if (primeira.palavra === 'UPDATE') {
    const conjunto = primeiraPalavra(mascarado, ['SET'], primeira.fim)
    if (!conjunto) return null
    const referencias = stmt.slice(primeira.fim, conjunto.inicio).trim()
      .replace(/^(LOW_PRIORITY\s+|IGNORE\s+)+/i, '')
    if (!referencias) return null
    const onde = primeiraPalavra(mascarado, ['WHERE'], conjunto.fim)
    const clausula = onde
      ? ` ${stmt.slice(onde.inicio, fimDoTrecho(mascarado, onde.fim, ['ORDER', 'LIMIT'])).trim()}`
      : ''
    return { consulta: `SELECT * FROM ${referencias}${clausula}`, convertida: true }
  }

  if (primeira.palavra === 'DELETE') {
    const de = primeiraPalavra(mascarado, ['FROM'], primeira.fim)
    if (!de) return null
    const onde = primeiraPalavra(mascarado, ['WHERE'], de.fim)
    const referenciasFim = onde ? onde.inicio : mascarado.length
    const referencias = stmt.slice(de.fim, referenciasFim).trim()
    if (!referencias) return null
    const clausula = onde
      ? ` ${stmt.slice(onde.inicio, fimDoTrecho(mascarado, onde.fim, ['ORDER', 'LIMIT'])).trim()}`
      : ''
    return { consulta: `SELECT * FROM ${referencias}${clausula}`, convertida: true }
  }

  if (primeira.palavra === 'INSERT' || primeira.palavra === 'REPLACE') {
    const origem = primeiraPalavra(mascarado, ['SELECT', 'TABLE', 'VALUES', 'SET'], primeira.fim)
    if (!origem || (origem.palavra !== 'SELECT' && origem.palavra !== 'TABLE')) return null
    // Corta só o `ON DUPLICATE KEY UPDATE` (um ON de JOIN não conta).
    const topoDepois = topo.filter((item) => item.inicio >= origem.fim)
    const dup = topoDepois.findIndex(
      (item, indice) => item.palavra === 'DUPLICATE' && topoDepois[indice - 1]?.palavra === 'ON'
    )
    const fim = dup > 0 ? topoDepois[dup - 1].inicio : mascarado.length
    const consulta = stmt.slice(origem.inicio, fim).trim()
    return consulta ? { consulta, convertida: true } : null
  }

  return null
}

/** Nó da árvore do plano de execução já normalizado para a interface. */
export interface NoExplain {
  rotulo: string
  subtitulo?: string
  /** Mensagem do servidor para o nó (ex.: Impossible WHERE…), quando houver. */
  mensagem?: string
  /** Acesso posterior sem condição de junção: provável produto cartesiano. */
  cartesianSuspeito?: boolean
  /**
   * Operações do plano vindas de nós irmãos ao acesso (filesort/agrupamento):
   * o servidor as coloca fora da tabela, mas o EXPLAIN tabular as mostra na
   * linha dela (`Using temporary`, `Using filesort`).
   */
  operacoesExtra?: string[]
  severidade: 'critica' | 'alerta' | 'ok' | 'neutra'
  detalhes: Array<{ chave: string; valor: string }>
  filhos: NoExplain[]
}

function escalarOuLista(valor: unknown): boolean {
  return (
    valor === null ||
    typeof valor !== 'object' ||
    (Array.isArray(valor) &&
      valor.every((item) => item === null || typeof item !== 'object'))
  )
}

function textoValor(valor: unknown): string {
  if (valor === null || valor === undefined) return 'NULL'
  if (Array.isArray(valor)) return valor.map(textoValor).join(', ')
  if (typeof valor === 'object') return JSON.stringify(valor)
  return String(valor)
}

const SEVERIDADE_ACESSO: Record<string, NoExplain['severidade']> = {
  ALL: 'critica',
  eq_ref: 'ok',
  const: 'ok',
  system: 'ok'
}

/** Chaves estruturais do JSON do MySQL que só agrupam filhos (sem nó próprio). */
const GRUPOS = new Set(['nested_loop', 'union_result', 'materialized_subquery', 'attached_subquery'])

function nosDeObjeto(
  chave: string,
  objeto: Record<string, unknown>
): NoExplain[] {
  const tabela = objeto.table
  const infoBruta =
    tabela && typeof tabela === 'object' && !Array.isArray(tabela)
      ? tabela
      : chave === 'table' &&
          ('table_name' in objeto || 'access_type' in objeto || 'message' in objeto)
        ? objeto
        : null
  if (infoBruta) {
    const info = infoBruta as Record<string, unknown>
    const tipoAcesso = typeof info.access_type === 'string' ? info.access_type : ''
    const mensagem = typeof info.message === 'string' ? info.message : undefined
    const severidade = mensagem
      ? 'alerta'
      : (SEVERIDADE_ACESSO[tipoAcesso] ??
        (typeof info.using_filesort === 'boolean' && info.using_filesort ? 'alerta' : 'neutra'))
    const detalhes = Object.entries(info)
      .filter(
        ([nome, valor]) => nome !== 'message' && escalarOuLista(valor)
      )
      .map(([nome, valor]) => ({ chave: nome, valor: textoValor(valor) }))
    const extras = (infoBruta === objeto ? [] : Object.entries(objeto))
      .filter(([nome]) => nome !== 'table')
      .filter(([, valor]) => escalarOuLista(valor))
      .map(([nome, valor]) => ({ chave: nome, valor: textoValor(valor) }))
    const filhos = Object.entries(objeto)
      .filter(([nome]) => nome !== 'table')
      .filter(([, valor]) => valor !== null && typeof valor === 'object')
      .flatMap(([nome, valor]) => nosDeValor(nome, valor))
    const rotuloTabela =
      typeof info.table_name === 'string' ? info.table_name : chave
    return [
      {
        // WHERE impossível chega como { table: { message } } sem nome de
        // tabela: o rótulo curto vem da mensagem (o texto inteiro vai no
        // campo `mensagem` para o diálogo destacar num aviso).
        rotulo:
          mensagem && !info.table_name
            ? mensagem.startsWith('Impossible WHERE')
              ? 'Impossible WHERE'
              : mensagem
            : rotuloTabela,
        subtitulo:
          typeof info.alias === 'string' && info.alias !== info.table_name
            ? String(info.alias)
            : undefined,
        mensagem,
        severidade,
        detalhes: [...detalhes, ...extras],
        filhos
      }
    ]
  }

  const bloco = objeto.query_block
  if (bloco && typeof bloco === 'object' && !Array.isArray(bloco)) {
    const corpo = bloco as Record<string, unknown>
    const custo = corpo.cost_info as Record<string, unknown> | undefined
    const custoQuery = custo?.query_cost ?? corpo.cost
    const detalhes = custoQuery !== undefined
      ? [{ chave: 'query_cost', valor: textoValor(custoQuery) }]
      : []
    const filhos = [
      ...Object.entries(corpo)
        .filter(([nome]) => nome !== 'select_id' && nome !== 'cost_info')
        .flatMap(([nome, valor]) => nosDeValor(nome, valor)),
      ...Object.entries(objeto)
        .filter(([nome]) => nome !== 'query_block')
        .flatMap(([nome, valor]) => nosDeValor(nome, valor))
    ]
    return [{ rotulo: 'Query', severidade: 'neutra', detalhes, filhos }]
  }

  const detalhes: NoExplain['detalhes'] = []
  const filhos: NoExplain[] = []
  for (const [nome, valor] of Object.entries(objeto)) {
    if (valor === null || typeof valor !== 'object') {
      detalhes.push({ chave: nome, valor: textoValor(valor) })
    } else {
      filhos.push(...nosDeValor(nome, valor))
    }
  }
  if (detalhes.length === 0 && filhos.length === 0) return []
  return [{ rotulo: chave, severidade: 'neutra', detalhes, filhos }]
}

function nosDeValor(chave: string, valor: unknown): NoExplain[] {
  if (Array.isArray(valor)) return valor.flatMap((item) => nosDeValor(chave, item))
  if (valor && typeof valor === 'object') {
    if (GRUPOS.has(chave)) {
      return Object.entries(valor as Record<string, unknown>).flatMap(([nome, item]) =>
        nosDeValor(nome, item)
      )
    }
    return nosDeObjeto(chave, valor as Record<string, unknown>)
  }
  return []
}

const CHAVES_CONDICAO = new Set([
  'ref',
  'attached_condition',
  'index_condition',
  'condition'
])

/**
 * Marca acessos posteriores ao primeiro sem nenhuma condição de junção
 * (nem `ref`, nem condição anexada/indexada): varredura completa por linha
 * externa sem o que amarrar as tabelas — o produto cartesiano clássico. Um
 * BNL com condição (ex.: LEFT JOIN sem índice, `trigcond(...)`) não cai
 * aqui: tem `attached_condition`.
 */
function primeiroAcesso(no: NoExplain): NoExplain | null {
  if (no.detalhes.some((item) => item.chave === 'access_type')) return no
  for (const filho of no.filhos) {
    const achado = primeiroAcesso(filho)
    if (achado) return achado
  }
  return null
}

/**
 * Traz `Using temporary`/`Using filesort` para o acesso dono: no MariaDB
 * eles são os nós `filesort`/`temporary_table` que envolvem a tabela; no
 * MySQL, `grouping_operation`/`ordering_operation` irmãos. O alvo é o
 * primeiro acesso dentro do nó da operação (ou o primeiro do plano).
 */
function anotarOperacoes(raiz: NoExplain): void {
  const valorDe = (no: NoExplain, chave: string): string =>
    no.detalhes.find((item) => item.chave === chave)?.valor ?? ''
  const visitar = (no: NoExplain): void => {
    const flags: string[] = []
    const filesort =
      no.rotulo === 'filesort' ||
      valorDe(no, 'using_filesort') === 'true' ||
      valorDe(no, 'using_filesort') === '1'
    const temporaria =
      no.rotulo === 'temporary_table' ||
      valorDe(no, 'using_temporary_table') === 'true' ||
      valorDe(no, 'using_temporary_table') === '1'
    if (temporaria) flags.push('Using temporary')
    if (filesort) flags.push('Using filesort')
    if (flags.length > 0) {
      const alvo = primeiroAcesso(no) ?? primeiroAcesso(raiz)
      if (alvo) {
        alvo.operacoesExtra = [...new Set([...(alvo.operacoesExtra ?? []), ...flags])]
        // Filesort/temporary degradam o acesso a alerta (a menos que já
        // seja crítico, ex.: ALL): ordenar/agrupar sem índice é o gargalo
        // clássico e precisa saltar na leitura do plano.
        if (alvo.severidade === 'ok' || alvo.severidade === 'neutra') {
          alvo.severidade = 'alerta'
        }
        const chaveOrdem = valorDe(no, 'sort_key')
        if (chaveOrdem && !alvo.detalhes.some((item) => item.chave === 'sort_key')) {
          alvo.detalhes.push({ chave: 'sort_key', valor: chaveOrdem })
        }
      }
    }
    no.filhos.forEach(visitar)
  }
  visitar(raiz)
}

function marcarCartesianos(raiz: NoExplain): void {
  const acessos: NoExplain[] = []
  const visitar = (no: NoExplain): void => {
    if (no.detalhes.some((item) => item.chave === 'access_type')) acessos.push(no)
    no.filhos.forEach(visitar)
  }
  visitar(raiz)
  acessos.forEach((no, indice) => {
    if (indice === 0) return
    const detalhe = (chave: string): string =>
      no.detalhes.find((item) => item.chave === chave)?.valor ?? ''
    const temCondicao = [...CHAVES_CONDICAO].some((chave) => {
      const valor = detalhe(chave)
      return valor !== '' && valor !== 'NULL'
    })
    if (detalhe('access_type') === 'ALL' && !temCondicao) {
      no.cartesianSuspeito = true
      no.severidade = 'critica'
    }
  })
}

/** Lê o JSON de `EXPLAIN FORMAT=JSON` (MySQL 5.6+ / MariaDB). */
export function parseExplainJson(texto: string): NoExplain | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(texto)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const nos = nosDeObjeto('Explain', parsed as Record<string, unknown>)
  if (nos.length === 0) return null
  // O objeto-raiz costuma ser só o query_block: promove o nó Query a raiz.
  const raiz: NoExplain =
    nos.length === 1 && nos[0].rotulo === 'Query'
      ? nos[0]
      : { rotulo: 'Explain', severidade: 'neutra', detalhes: [], filhos: nos }
  marcarCartesianos(raiz)
  anotarOperacoes(raiz)
  return raiz
}

/** Lê o EXPLAIN tabular (MySQL 5.1/5.5), aninhando por `id`/`parent_id`. */
export function parseExplainTabular(
  colunas: string[],
  linhas: Array<Array<string | number | null>>
): NoExplain[] {
  const indice = (nome: string): number => colunas.findIndex((c) => c.toLowerCase() === nome)
  const iId = indice('id')
  const iPai = indice('parent_id')
  const iTipo = indice('type')
  const iTabela = indice('table')
  const iSelectType = indice('select_type')

  const porId = new Map<string, NoExplain>()
  const nos: Array<{ no: NoExplain; id: string | null; pai: string | null }> = linhas.map((linha) => {
    const celula = (i: number): string =>
      i >= 0 && linha[i] !== null && linha[i] !== undefined ? String(linha[i]) : ''
    const mensagemExtra = celula(indice('extra'))
    const mensagem = mensagemExtra.includes('Impossible WHERE')
      ? mensagemExtra
      : undefined
    const rotulo =
      mensagem || celula(iTabela) || celula(iSelectType) || 'Explain'
    const tipoAcesso = celula(iTipo)
    const detalhes = colunas
      .map((nome, i) => ({ chave: nome, valor: celula(i) }))
      .filter((item) => item.valor !== '' && item.chave !== 'table')
    const no: NoExplain = {
      rotulo: mensagem ? 'Impossible WHERE' : rotulo,
      subtitulo: celula(iSelectType) || undefined,
      mensagem,
      severidade: mensagem
        ? 'alerta'
        : (SEVERIDADE_ACESSO[tipoAcesso] ?? 'neutra') === 'critica'
          ? 'critica'
          : mensagemExtra.includes('Using filesort')
            ? 'alerta'
            : (SEVERIDADE_ACESSO[tipoAcesso] ?? 'neutra'),
      detalhes,
      filhos: []
    }
    const id = celula(iId) || null
    if (id) porId.set(id, no)
    return { no, id, pai: celula(iPai) || null }
  })

  const raizes: NoExplain[] = []
  for (const { no, pai } of nos) {
    const paiNo = pai ? porId.get(pai) : undefined
    if (paiNo && paiNo !== no) paiNo.filhos.push(no)
    else raizes.push(no)
  }
  return raizes
}
