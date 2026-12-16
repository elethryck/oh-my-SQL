import type {
  ColunaDesign,
  EstruturaDesign,
  IndiceDesign
} from './tipos'

function id(nome: string): string {
  return `\`${nome.replace(/`/g, '``')}\``
}

function texto(valor: string): string {
  return `'${valor.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`
}

function expressaoPadrao(valor: string): boolean {
  const limpo = valor.trim()
  return (
    /^(?:current_timestamp(?:\(\d*\))?|current_date|current_time|now\(\)|localtimestamp)$/i.test(
      limpo
    ) ||
    /^\(.*\)$/.test(limpo)
  )
}

function colunaNumerica(tipo: string): boolean {
  return /^(tiny|small|medium|big)?int\b|^decimal|^numeric|^float|^double|^real|^year|^bit\b/i.test(
    tipo
  )
}

function padraoSql(coluna: ColunaDesign): string {
  const valor = coluna.padrao.trim()
  if (!valor) return ''

  if (/^null$/i.test(valor)) return 'NULL'
  if (/^'.*'$/.test(valor) || expressaoPadrao(valor)) return valor
  if (colunaNumerica(coluna.tipo) && Number.isFinite(Number(valor))) return valor

  return texto(valor)
}

function atributosColuna(coluna: ColunaDesign): string {
  const partes = [coluna.tipo.trim()]

  partes.push(coluna.chavePrimaria || !coluna.nulo ? 'NOT NULL' : 'NULL')

  const padrao = padraoSql(coluna)
  if (padrao) partes.push(`DEFAULT ${padrao}`)
  if (coluna.autoIncremento) partes.push('AUTO_INCREMENT')
  if (coluna.comentario.trim()) partes.push(`COMMENT ${texto(coluna.comentario)}`)

  return partes.join(' ')
}

function definicaoColuna(coluna: ColunaDesign): string {
  return `${id(coluna.nome)} ${atributosColuna(coluna)}`
}

/** Texto de uma parte do índice: `coluna`, `coluna(prefixo)` ou `(expressão)`. */
function parteIndice(parte: {
  coluna?: string
  expressao?: string
  prefixo?: number
}): string {
  const expressao = parte.expressao?.trim()
  if (expressao) return `(${expressao})`
  const nome = id(parte.coluna ?? '')
  return parte.prefixo && parte.prefixo > 0
    ? `${nome}(${Math.trunc(parte.prefixo)})`
    : nome
}

function definicaoIndice(indice: IndiceDesign): string {
  const partes = indice.partes.map(parteIndice).join(', ')
  return `${indice.unico ? 'UNIQUE ' : ''}INDEX ${id(indice.nome)} (${partes})`
}

function sqlChave(
  chave: EstruturaDesign['chaves'][number]
): string {
  return `CONSTRAINT ${id(chave.nome)} FOREIGN KEY (${chave.colunas
    .map(id)
    .join(', ')}) REFERENCES ${id(chave.tabelaRef)} (${chave.colunasRef
    .map(id)
    .join(', ')}) ON DELETE ${chave.aoDeletar} ON UPDATE ${chave.aoAtualizar}`
}

function colunasPrimarias(estrutura: EstruturaDesign): string[] {
  return estrutura.colunas
    .filter((coluna) => coluna.chavePrimaria)
    .map((coluna) => coluna.nome)
}

/**
 * Índice por expressão usa a sintaxe `((expr))` do MySQL 8.0.13+. O MariaDB
 * não aceita essa sintaxe (funciona com coluna gerada + índice na coluna).
 */
export function suportaIndiceExpressao(versao?: string): boolean {
  if (!versao?.trim()) return true
  if (/mariadb/i.test(versao)) return false
  const encontrado = /(\d+)\.(\d+)\.(\d+)/.exec(versao)
  if (!encontrado) return true
  const maior = Number(encontrado[1])
  const menor = Number(encontrado[2])
  const patch = Number(encontrado[3])
  return maior > 8 || (maior === 8 && (menor > 0 || patch >= 13))
}

export function validarDesign(
  original: EstruturaDesign | null,
  novo: EstruturaDesign,
  versaoServidor?: string
): string[] {
  const erros: string[] = []
  const nomeTabela = novo.tabela.trim()

  if (!nomeTabela || /[;`\u0000-\u001f]/.test(nomeTabela)) {
    erros.push('tableName')
  }

  if (novo.colunas.length === 0) erros.push('noColumns')

  const nomesColunas = new Set<string>()

  for (const coluna of novo.colunas) {
    const nome = coluna.nome.trim()
    if (!nome || /[;`\u0000-\u001f]/.test(nome)) erros.push('columnName')
    if (nomesColunas.has(nome.toLowerCase())) erros.push('duplicateColumn')
    nomesColunas.add(nome.toLowerCase())

    if (!coluna.tipo.trim() || /[;`\u0000-\u001f]/.test(coluna.tipo)) {
      erros.push('columnType')
    }
  }

  const auto = novo.colunas.filter((coluna) => coluna.autoIncremento)
  if (auto.length > 1) erros.push('multipleAutoIncrement')

  if (auto.length === 1) {
    const nome = auto[0].nome
    const emIndice = novo.indices.some((indice) =>
      indice.partes.some(
        (parte) => parte.coluna?.toLowerCase() === nome.toLowerCase() && !parte.prefixo
      )
    )
    if (!auto[0].chavePrimaria && !emIndice) erros.push('autoIncrementNeedsKey')
  }

  const pk = colunasPrimarias(novo)
  if (pk.length > 0 && pk.some((coluna) => !nomesColunas.has(coluna.toLowerCase()))) {
    erros.push('primaryKeyMissing')
  }

  const nomesIndices = new Set<string>()

  for (const indice of novo.indices) {
    const nome = indice.nome.trim()
    if (!nome || /[;`\u0000-\u001f]/.test(nome)) erros.push('indexName')
    if (nomesIndices.has(nome.toLowerCase())) erros.push('duplicateIndex')
    nomesIndices.add(nome.toLowerCase())

    if (indice.partes.length === 0) erros.push('indexNoColumns')

    for (const parte of indice.partes) {
      const expressao = parte.expressao?.trim()
      if (expressao !== undefined && expressao !== '') {
        if (!suportaIndiceExpressao(versaoServidor)) {
          erros.push(
            /mariadb/i.test(versaoServidor ?? '')
              ? 'indexExpressionMariaDb'
              : 'indexExpressionVersion'
          )
        }
        if (
          /[;\u0000-\u001f]/.test(expressao) ||
          /^\s*\(.*\)\s*$/.test(expressao)
        ) {
          erros.push('indexExpression')
        }
        if (parte.prefixo) erros.push('indexPrefixExpression')
        continue
      }

      const coluna = parte.coluna?.trim() ?? ''
      if (!coluna || !nomesColunas.has(coluna.toLowerCase())) {
        erros.push('indexColumnMissing')
        continue
      }

      if (parte.prefixo !== undefined && parte.prefixo !== null) {
        const tipo =
          novo.colunas.find(
            (item) => item.nome.toLowerCase() === coluna.toLowerCase()
          )?.tipo ?? ''
        if (!/char|text|binary|blob/i.test(tipo)) {
          erros.push('indexPrefixType')
        } else if (!Number.isInteger(parte.prefixo) || parte.prefixo <= 0) {
          erros.push('indexPrefix')
        }
      }
    }
  }

  const nomesChaves = new Set<string>()

  for (const chave of novo.chaves) {
    const nome = chave.nome.trim()
    if (!nome || /[;`\u0000-\u001f]/.test(nome)) erros.push('foreignKeyName')
    if (nomesChaves.has(nome.toLowerCase())) erros.push('duplicateForeignKey')
    nomesChaves.add(nome.toLowerCase())

    if (chave.colunas.length === 0) erros.push('foreignKeyNoColumns')
    for (const coluna of chave.colunas) {
      if (!nomesColunas.has(coluna.toLowerCase())) erros.push('foreignKeyColumnMissing')
    }

    if (!chave.tabelaRef.trim()) erros.push('foreignKeyTable')
    if (chave.colunasRef.length === 0) erros.push('foreignKeyRefColumns')
  }

  if (!/^[A-Za-z0-9_]+$/.test(novo.opcoes.charset)) erros.push('charset')
  if (!/^[A-Za-z0-9_]+$/.test(novo.opcoes.collation)) erros.push('collation')
  if (!/^[A-Za-z0-9_]+$/.test(novo.opcoes.motor)) erros.push('engine')

  if (original && gerarAlter(original, novo) === '') erros.push('noChanges')

  return [...new Set(erros)]
}

export function gerarCreate(estrutura: EstruturaDesign): string {
  const pk = colunasPrimarias(estrutura)
  const partes = estrutura.colunas.map(definicaoColuna)

  if (pk.length > 0) {
    partes.push(`PRIMARY KEY (${pk.map(id).join(', ')})`)
  }

  for (const indice of estrutura.indices) {
    partes.push(definicaoIndice(indice))
  }

  for (const chave of estrutura.chaves) {
    partes.push(sqlChave(chave))
  }

  let sql = `CREATE TABLE ${id(estrutura.banco)}.${id(estrutura.tabela)} (\n  ${partes.join(
    ',\n  '
  )}\n)`

  sql += ` ENGINE=${estrutura.opcoes.motor || 'InnoDB'}`
  if (estrutura.opcoes.charset) sql += ` DEFAULT CHARSET=${estrutura.opcoes.charset}`
  if (estrutura.opcoes.collation) sql += ` COLLATE=${estrutura.opcoes.collation}`
  if (estrutura.opcoes.comentario.trim()) {
    sql += ` COMMENT=${texto(estrutura.opcoes.comentario)}`
  }

  return `${sql};`
}

function mesmoIndice(
  original: IndiceDesign,
  novo: IndiceDesign,
  mapa: Map<string, string>
): boolean {
  if (original.unico !== novo.unico) return false
  if (original.partes.length !== novo.partes.length) return false
  return original.partes.every((parte, indice) => {
    const atual = novo.partes[indice]
    if (!atual) return false
    if (parte.prefixo !== atual.prefixo) return false
    const expressaoOriginal = parte.expressao?.trim() ?? ''
    const expressaoAtual = atual.expressao?.trim() ?? ''
    if (expressaoOriginal || expressaoAtual) {
      return expressaoOriginal === expressaoAtual
    }
    const colunaOriginal = parte.coluna ?? ''
    return (mapa.get(colunaOriginal) ?? colunaOriginal) === (atual.coluna ?? '')
  })
}

export function gerarAlter(original: EstruturaDesign, novo: EstruturaDesign): string {
  if (novo.tabela !== original.tabela) {
    // O nome da tabela é fixo no designer de tabelas existentes.
    return ''
  }

  const mapa = new Map<string, string>()
  for (const coluna of novo.colunas) {
    if (coluna.original && coluna.original !== coluna.nome) {
      mapa.set(coluna.original, coluna.nome)
    }
  }

  const originalColunas = new Map(original.colunas.map((coluna) => [coluna.nome, coluna]))
  const novosOriginais = new Set(
    novo.colunas.filter((coluna) => coluna.original).map((coluna) => coluna.original as string)
  )

  const drops: string[] = []
  const colunas: string[] = []
  const adicoes: string[] = []
  const opcoes: string[] = []

  const originalChaves = new Map(original.chaves.map((chave) => [chave.nome, chave]))
  const novasChaves = new Map(novo.chaves.map((chave) => [chave.nome, chave]))

  for (const chave of original.chaves) {
    const atual = novasChaves.get(chave.nome)
    const colunasMapeadas = chave.colunas.map((coluna) => mapa.get(coluna) ?? coluna)
    const refMapeadas =
      chave.tabelaRef === novo.tabela
        ? chave.colunasRef.map((coluna) => mapa.get(coluna) ?? coluna)
        : chave.colunasRef

    const igual =
      atual &&
      atual.tabelaRef === chave.tabelaRef &&
      atual.aoDeletar === chave.aoDeletar &&
      atual.aoAtualizar === chave.aoAtualizar &&
      atual.colunas.length === colunasMapeadas.length &&
      atual.colunas.every((coluna, indice) => coluna === colunasMapeadas[indice]) &&
      atual.colunasRef.length === refMapeadas.length &&
      atual.colunasRef.every((coluna, indice) => coluna === refMapeadas[indice])

    if (!igual) drops.push(`DROP FOREIGN KEY ${id(chave.nome)}`)
  }

  const originalIndices = new Map(
    original.indices.map((indice) => [indice.nome, indice])
  )
  const novosIndices = new Map(novo.indices.map((indice) => [indice.nome, indice]))

  for (const indice of original.indices) {
    const atual = novosIndices.get(indice.nome)
    if (!atual || !mesmoIndice(indice, atual, mapa)) {
      drops.push(`DROP INDEX ${id(indice.nome)}`)
    }
  }

  const pkOriginal = original.colunas
    .filter((coluna) => coluna.chavePrimaria)
    .map((coluna) => mapa.get(coluna.nome) ?? coluna.nome)
  const pkNovo = colunasPrimarias(novo)
  const pkMudou = pkOriginal.join('\u0001') !== pkNovo.join('\u0001')

  if (pkMudou && pkOriginal.length > 0) drops.push('DROP PRIMARY KEY')


  for (const coluna of original.colunas) {
    if (!novosOriginais.has(coluna.nome)) {
      colunas.push(`DROP COLUMN ${id(coluna.nome)}`)
    }
  }

  // Posição: a sucessora de uma coluna na ordem nova só precisa de
  // FIRST/AFTER quando o predecessor muda em relação às sobreviventes na
  // ordem original — mover uma coluna emite MODIFY só nela (e em quem
  // muda de predecessor), sem reescrever a tabela inteira.
  const sobreviventes = original.colunas
    .filter((coluna) => novosOriginais.has(coluna.nome))
    .map((coluna) => mapa.get(coluna.nome) ?? coluna.nome)

  const clausulaPosicao = (indiceNovo: number): string =>
    indiceNovo > 0
      ? ` AFTER ${id(novo.colunas[indiceNovo - 1].nome)}`
      : ' FIRST'

  const posicaoMudou = (coluna: ColunaDesign, indiceNovo: number): boolean => {
    const anteriorNovo =
      indiceNovo > 0 ? novo.colunas[indiceNovo - 1].nome : null
    const posOriginal = sobreviventes.indexOf(coluna.nome)
    const anteriorOriginal =
      posOriginal > 0 ? sobreviventes[posOriginal - 1] : null
    return anteriorNovo !== anteriorOriginal
  }

  for (let indice = 0; indice < novo.colunas.length; indice++) {
    const coluna = novo.colunas[indice]
    if (!coluna.original) {
      colunas.push(`ADD COLUMN ${definicaoColuna(coluna)}${clausulaPosicao(indice)}`)
      continue
    }

    const antiga = originalColunas.get(coluna.original)
    if (!antiga) {
      colunas.push(`ADD COLUMN ${definicaoColuna(coluna)}${clausulaPosicao(indice)}`)
      continue
    }

    const atributosAntigos = atributosColuna(antiga)
    const atributosNovos = atributosColuna(coluna)
    const posicao = posicaoMudou(coluna, indice) ? clausulaPosicao(indice) : ''

    if (antiga.nome !== coluna.nome) {
      colunas.push(`CHANGE COLUMN ${id(antiga.nome)} ${definicaoColuna(coluna)}${posicao}`)
    } else if (atributosAntigos !== atributosNovos || posicao) {
      colunas.push(`MODIFY COLUMN ${definicaoColuna(coluna)}${posicao}`)
    }
  }

  if (pkMudou && pkNovo.length > 0) {
    adicoes.push(`ADD PRIMARY KEY (${pkNovo.map(id).join(', ')})`)
  }

  for (const indice of novo.indices) {
    const antigo = originalIndices.get(indice.nome)
    if (!antigo || !mesmoIndice(antigo, indice, mapa)) {
      adicoes.push(`ADD ${definicaoIndice(indice)}`)
    }
  }

  for (const chave of novo.chaves) {
    const antiga = originalChaves.get(chave.nome)
    const colunasMapeadas = antiga
      ? antiga.colunas.map((coluna) => mapa.get(coluna) ?? coluna)
      : []
    const refMapeadas =
      antiga && antiga.tabelaRef === novo.tabela
        ? antiga.colunasRef.map((coluna) => mapa.get(coluna) ?? coluna)
        : (antiga?.colunasRef ?? [])

    const igual =
      antiga &&
      antiga.tabelaRef === chave.tabelaRef &&
      antiga.aoDeletar === chave.aoDeletar &&
      antiga.aoAtualizar === chave.aoAtualizar &&
      chave.colunas.length === colunasMapeadas.length &&
      chave.colunas.every((coluna, indice) => coluna === colunasMapeadas[indice]) &&
      chave.colunasRef.length === refMapeadas.length &&
      chave.colunasRef.every((coluna, indice) => coluna === refMapeadas[indice])

    if (!igual) adicoes.push(`ADD ${sqlChave(chave)}`)
  }

  if (
    novo.opcoes.motor !== original.opcoes.motor ||
    novo.opcoes.charset !== original.opcoes.charset ||
    novo.opcoes.collation !== original.opcoes.collation ||
    novo.opcoes.comentario !== original.opcoes.comentario
  ) {
    if (novo.opcoes.motor) opcoes.push(`ENGINE=${novo.opcoes.motor}`)
    if (novo.opcoes.charset) opcoes.push(`DEFAULT CHARSET=${novo.opcoes.charset}`)
    if (novo.opcoes.collation) opcoes.push(`COLLATE=${novo.opcoes.collation}`)
    if (novo.opcoes.comentario.trim()) {
      opcoes.push(`COMMENT=${texto(novo.opcoes.comentario)}`)
    }
  }

  const tabela = `${id(novo.banco)}.${id(novo.tabela)}`
  const grupos = [drops, colunas, adicoes, opcoes].filter((grupo) => grupo.length > 0)

  return grupos
    .map((grupo) => `ALTER TABLE ${tabela} ${grupo.join(', ')};`)
    .join('\n')
}
