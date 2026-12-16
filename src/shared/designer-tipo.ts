/**
 * Tipo de coluna do designer: separa o tipo base do parâmetro entre parênteses
 * (`varchar(120)` → `varchar` + `120`, `decimal(10,2)` → `decimal` + `10,2`) e
 * valida antes de gerar o DDL.
 */

/** Tipos oferecidos no seletor (MySQL 5.1+ e MariaDB). */
export const TIPOS_COLUNA = [
  'tinyint',
  'smallint',
  'mediumint',
  'int',
  'bigint',
  'decimal',
  'float',
  'double',
  'bit',
  'char',
  'varchar',
  'tinytext',
  'text',
  'mediumtext',
  'longtext',
  'binary',
  'varbinary',
  'tinyblob',
  'blob',
  'mediumblob',
  'longblob',
  'enum',
  'set',
  'json',
  'date',
  'datetime',
  'timestamp',
  'time',
  'year'
] as const

export type TipoColuna = (typeof TIPOS_COLUNA)[number]

/** Modificadores aceitos depois do tipo (`INT UNSIGNED`). */
export const MODIFICADORES = ['', 'unsigned', 'zerofill', 'unsigned zerofill'] as const

/** Tipos cujo parâmetro de tamanho é obrigatório/útil. */
const COM_TAMANHO = new Set<string>([
  'char',
  'varchar',
  'binary',
  'varbinary'
])

/** Tipos com precisão/escala (`decimal(10,2)`) ou lista simples (`float(10)`). */
const COM_PRECISAO = new Set<string>(['decimal', 'float', 'double'])

/** Tipos que aceitam precisão de segundos fracionários (`datetime(6)`). */
const COM_FRACAO = new Set<string>(['time', 'datetime', 'timestamp'])

export interface TipoSeparado {
  /** Tipo base em minúsculas (ex.: `varchar`). */
  base: string
  /** Conteúdo entre parênteses, sem os parênteses (ex.: `120`, `10,2`). */
  parametro: string
  /** Modificador (`unsigned`, `zerofill`, `unsigned zerofill`). */
  modificador: string
}

function semModificador(valor: string): string {
  return valor
    .replace(/\b(unsigned|zerofill|signed)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function separarTipo(valor: string): TipoSeparado {
  const bruto = (valor ?? '').trim()
  const achado = /^([A-Za-z][A-Za-z0-9_ ]*?)\s*\(([^)]*)\)\s*([A-Za-z ]*)$/.exec(bruto)
  const resto = bruto.match(/\b(unsigned|zerofill)\b/gi) ?? []
  const modificador = [...new Set(resto.map((item) => item.toLowerCase()))]
    .sort()
    .join(' ')

  if (achado) {
    // `int(10) unsigned` → base `int`, parâmetro `10`, modificador `unsigned`.
    return {
      base: semModificador(achado[1]).toLowerCase(),
      parametro: achado[2].trim(),
      modificador
    }
  }

  return {
    base: semModificador(bruto).toLowerCase(),
    parametro: '',
    modificador
  }
}

/**
 * Converte uma linha de `information_schema.COLUMNS` no trio que a UI edita.
 * É a fonte primária quando o designer carrega a tabela: `DATA_TYPE` já é o
 * tipo base, sem depender de parsear `COLUMN_TYPE`.
 */
export function separarInfoColuna(info: {
  dataType?: string | null
  columnType?: string | null
  tamanho?: number | string | null
  precisao?: number | string | null
  escala?: number | string | null
}): TipoSeparado {
  const dataType = String(info.dataType ?? '').trim().toLowerCase()
  const columnType = String(info.columnType ?? '').trim()

  if (!dataType) return separarTipo(columnType)

  const modificador = [
    /unsigned/i.test(columnType) ? 'unsigned' : '',
    /zerofill/i.test(columnType) ? 'zerofill' : ''
  ]
    .filter(Boolean)
    .join(' ')

  const numero = (valor: number | string | null | undefined): string =>
    valor === null || valor === undefined ? '' : String(valor).trim()

  let parametro = ''

  if (dataType === 'enum' || dataType === 'set') {
    // Valores literais só existem em COLUMN_TYPE; o resto é numérico.
    const dentro = /\(([\s\S]*)\)$/.exec(columnType)
    parametro = dentro ? dentro[1].trim() : ''
  } else if (COM_FRACAO.has(dataType)) {
    const dentro = /\((\d+)\)$/.exec(columnType)
    parametro = dentro && Number(dentro[1]) > 0 ? dentro[1] : ''
  } else if (
    dataType === 'decimal' ||
    dataType === 'numeric' ||
    dataType === 'float' ||
    dataType === 'double' ||
    dataType === 'real'
  ) {
    // Precisão e escala andam juntas em DECIMAL/FLOAT/DOUBLE(12,2); mostrar só
    // a precisão perdia a casa decimal na volta para o designer.
    const precisao = numero(info.precisao)
    const escala = numero(info.escala)
    parametro = precisao
      ? escala && escala !== '0'
        ? `${precisao},${escala}`
        : precisao
      : ''
  } else if (
    dataType === 'char' ||
    dataType === 'varchar' ||
    dataType === 'binary' ||
    dataType === 'varbinary' ||
    dataType === 'bit'
  ) {
    parametro = numero(info.tamanho) || numero(info.precisao)
  }

  return { base: dataType, parametro, modificador }
}

export function montarTipo(
  base: string,
  parametro: string,
  modificador = ''
): string {
  const nome = (base ?? '').trim().toLowerCase()
  if (!nome) return ''
  const valor = (parametro ?? '').trim()
  const partes = [`${nome}${valor ? `(${valor})` : ''}`]
  const mod = (modificador ?? '').trim().toLowerCase()
  if (mod) partes.push(mod)
  return partes.join(' ')
}

/** O tipo usa parâmetro entre parênteses? (habilita o campo de tamanho) */
export function aceitaParametro(base: string): boolean {
  const nome = (base ?? '').trim().toLowerCase()
  return (
    COM_TAMANHO.has(nome) ||
    COM_PRECISAO.has(nome) ||
    COM_FRACAO.has(nome) ||
    nome === 'enum' ||
    nome === 'set' ||
    nome === 'bit'
  )
}

/** Valida o par de tipo + parâmetro antes de gerar o DDL. */
export function validarTipo(base: string, parametro: string): string | null {
  const nome = (base ?? '').trim().toLowerCase()
  if (!nome) return 'Informe o tipo da coluna.'

  if (!(TIPOS_COLUNA as readonly string[]).includes(nome)) {
    return `Tipo não suportado: ${nome}`
  }

  const valor = (parametro ?? '').trim()

  if (COM_TAMANHO.has(nome)) {
    if (!/^\d{1,5}$/.test(valor)) {
      return `${nome} precisa de um tamanho inteiro (ex.: 120).`
    }
    if (Number(valor) <= 0) return 'O tamanho precisa ser maior que zero.'
    return null
  }

  if (COM_PRECISAO.has(nome)) {
    if (!valor) return null
    if (!/^\d{1,4}(,\s*\d{1,4})?$/.test(valor)) {
      return `Use precisão no formato 10 ou 10,2 em ${nome}.`
    }
    if (nome === 'decimal' && valor.includes(',')) {
      const [precisao, escala] = valor.split(',').map((item) => Number(item.trim()))
      if (escala > precisao) return 'A escala não pode ser maior que a precisão.'
    }
    return null
  }

  if (nome === 'enum' || nome === 'set') {
    if (!valor) return `Informe os valores de ${nome} (ex.: 'a','b').`
    if (!/^\s*'([^']|'')*'(\s*,\s*'([^']|'')*')*\s*$/.test(valor)) {
      return `Valores de ${nome} devem ser literais entre aspas separados por vírgula.`
    }
    return null
  }

  if (nome === 'bit') {
    if (valor && (!/^\d{1,2}$/.test(valor) || Number(valor) < 1 || Number(valor) > 64)) {
      return 'bit aceita tamanho entre 1 e 64.'
    }
    return null
  }

  if (COM_FRACAO.has(nome)) {
    if (!valor) return null
    if (!/^[0-6]$/.test(valor)) {
      return `${nome} aceita precisão de segundos entre 0 e 6.`
    }
    return null
  }

  // Largura de exibição de tipos inteiros (`INT(11)` em MySQL ≤5.7/MariaDB):
  // depreciada e ignorada no MySQL 8, mas existe em tabelas antigas. O campo
  // fica desabilitado no formulário; validar não pode bloquear a tabela.
  if (
    ['tinyint', 'smallint', 'mediumint', 'int', 'bigint'].includes(nome)
  ) {
    if (!valor) return null
    return /^\d{1,3}$/.test(valor)
      ? null
      : `${nome} só aceita largura de exibição numérica (ex.: 11).`
  }

  if (valor) return `${nome} não aceita parâmetro.`
  return null
}

/** JSON só existe no MySQL 5.7+/MariaDB 10.2+; fora disso não é oferecido. */
export function tiposDisponiveis(versao: string | null | undefined): string[] {
  const texto = String(versao ?? '')
  const encontrado = /(\d+)\.(\d+)\.(\d+)/.exec(texto)
  if (!encontrado) return [...TIPOS_COLUNA]
  const maior = Number(encontrado[1])
  const menor = Number(encontrado[2])
  const maria = /mariadb/i.test(texto)
  const temJson = maria
    ? maior > 10 || (maior === 10 && menor >= 2)
    : maior > 5 || (maior === 5 && menor >= 7)
  if (temJson) return [...TIPOS_COLUNA]
  return TIPOS_COLUNA.filter((tipo) => tipo !== 'json')
}

/**
 * Valores de ENUM/SET a partir do parâmetro do tipo (`'a','b'`): aceita aspas
 * duplicadas (`''`) e backslash (como o servidor devolve em COLUMN_TYPE) e
 * ignora espaços/vírgulas extras. Tolerante: um trecho sem aspas vira valor
 * literal também.
 */
export function separarValoresEnum(parametro: string): string[] {
  const texto = parametro ?? ''
  const valores: string[] = []
  let i = 0

  while (i < texto.length) {
    while (i < texto.length && /[\s,]/.test(texto[i])) i++
    if (i >= texto.length) break

    if (texto[i] !== "'") {
      const proxima = texto.indexOf(',', i)
      const bruto = (proxima < 0 ? texto.slice(i) : texto.slice(i, proxima)).trim()
      if (bruto) valores.push(bruto)
      i = proxima < 0 ? texto.length : proxima + 1
      continue
    }

    i++
    let valor = ''
    while (i < texto.length) {
      const atual = texto[i]
      if (atual === '\\' && i + 1 < texto.length) {
        valor += texto[i + 1]
        i += 2
        continue
      }
      if (atual === "'") {
        if (texto[i + 1] === "'") {
          valor += "'"
          i += 2
          continue
        }
        i++
        break
      }
      valor += atual
      i++
    }
    valores.push(valor)
  }

  return valores
}

/** Monta o parâmetro do ENUM/SET com cada valor entre aspas simples. */
export function montarParametroEnum(valores: string[]): string {
  return valores
    .map(
      (valor) => `'${valor.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`
    )
    .join(',')
}
