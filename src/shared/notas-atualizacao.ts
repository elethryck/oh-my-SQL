/**
 * Notas de atualização do GitHub chegam ora como Markdown (corpo da release),
 * ora como HTML (renderizado pela API/feed). Este módulo normaliza os dois para
 * uma lista de blocos que o diálogo renderiza com títulos, bullets e código —
 * sem `dangerouslySetInnerHTML`.
 */

export interface TrechoInline {
  texto: string
  forte?: boolean
  codigo?: boolean
  href?: string
}

export type BlocoNotas =
  | { tipo: 'titulo'; nivel: number; trechos: TrechoInline[] }
  | { tipo: 'paragrafo'; trechos: TrechoInline[] }
  | { tipo: 'item'; nivel: number; trechos: TrechoInline[] }
  | { tipo: 'codigo'; texto: string }

const ENTIDADES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bull: '•'
}

export function decodificar(texto: string): string {
  return texto.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (todo, codigo: string) => {
    if (codigo.startsWith('#')) {
      const numero = codigo[1].toLowerCase() === 'x'
        ? Number.parseInt(codigo.slice(2), 16)
        : Number.parseInt(codigo.slice(1), 10)
      return Number.isFinite(numero) ? String.fromCodePoint(numero) : todo
    }
    const achado = ENTIDADES[codigo.toLowerCase()]
    return achado ?? todo
  })
}

/** Converte o HTML das notas num Markdown mínimo que o parser entende. */
export function htmlParaTexto(html: string): string {
  let texto = html

  // 1) Código primeiro: preserva a indentação e protege o conteúdo das
  //    conversões seguintes.
  texto = texto.replace(
    /<pre\b[^>]*>([\s\S]*?)<\/pre>/gi,
    (_todo, dentro: string) =>
      `\n\`\`\`\n${decodificar(dentro.replace(/<[^>]+>/g, ''))}\n\`\`\`\n`
  )

  // 2) Links antes da ênfase (o rótulo pode ter <strong>).
  texto = texto.replace(
    /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi,
    (_todo, href: string, rotulo: string) => {
      const limpo = decodificar(rotulo.replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim()
      return !limpo || limpo === href ? href : `[${limpo}](${href})`
    }
  )

  // 3) Ênfase e código inline viram marcadores ANTES de achatar as tags de
  //    bloco — senão um <strong> dentro de <li> seria perdido.
  texto = texto
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')

  // 4) Blocos: títulos e itens de lista.
  texto = texto.replace(
    /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi,
    (_todo, nivel: string, corpo: string) =>
      `\n${'#'.repeat(Number(nivel))} ${limparInline(corpo)}\n`
  )

  texto = texto.replace(
    /<li\b[^>]*>([\s\S]*?)<\/li>/gi,
    (_todo, corpo: string) => `\n- ${limparInline(corpo)}`
  )

  texto = texto
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|blockquote|tr|ul|ol)>/gi, '\n')
    .replace(/<(p|div|blockquote|tr|ul|ol)\b[^>]*>/gi, '\n')

  // 5) Sobras.
  return decodificar(texto.replace(/<[^>]+>/g, ''))
}

/** Texto inline de dentro de uma tag, sem quebras. */
function limparInline(valor: string): string {
  return decodificar(valor.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\([^)]+\))/g

/** Divide um trecho em partes com ênfase, código e link. */
export function inline(trecho: string): TrechoInline[] {
  const partes: TrechoInline[] = []
  let ultimo = 0

  for (const achado of trecho.matchAll(INLINE)) {
    const indice = achado.index ?? 0
    if (indice > ultimo) {
      partes.push({ texto: trecho.slice(ultimo, indice) })
    }
    const bruto = achado[0]
    if (bruto.startsWith('**') || bruto.startsWith('__')) {
      partes.push({ texto: bruto.slice(2, -2), forte: true })
    } else if (bruto.startsWith('`')) {
      partes.push({ texto: bruto.slice(1, -1), codigo: true })
    } else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(bruto)
      if (link) {
        partes.push({ texto: link[1], href: link[2] })
      } else {
        partes.push({ texto: bruto })
      }
    }
    ultimo = indice + bruto.length
  }

  if (ultimo < trecho.length) {
    partes.push({ texto: trecho.slice(ultimo) })
  }
  // Junta sequências de espaços sem apagar o começo/fim do trecho original.
  return partes.filter((parte) => parte.texto.length > 0)
}

export function analisarNotas(bruto: string): BlocoNotas[] {
  const original = (bruto ?? '').trim()
  if (!original) return []

  const texto = /<(h[1-6]|ul|ol|li|p|pre|br|div|strong|b|code)\b/i.test(original)
    ? htmlParaTexto(original)
    : decodificar(original)

  const blocos: BlocoNotas[] = []
  const linhas = texto.replace(/\r\n?/g, '\n').split('\n')
  let paragrafo: string[] = []
  let codigo: string[] | null = null
  // Bullet aberto: linhas indentadas na sequência continuam o mesmo item (como
  // no Markdown do CHANGELOG), em vez de virarem parágrafos soltos.
  let itemAberto: { nivel: number; texto: string } | null = null

  const fecharParagrafo = (): void => {
    if (paragrafo.length === 0) return
    const junto = paragrafo.join(' ').replace(/\s+/g, ' ').trim()
    if (junto) blocos.push({ tipo: 'paragrafo', trechos: inline(junto) })
    paragrafo = []
  }

  const fecharItem = (): void => {
    if (!itemAberto) return
    blocos.push({
      tipo: 'item',
      nivel: itemAberto.nivel,
      trechos: inline(itemAberto.texto)
    })
    itemAberto = null
  }

  for (const linha of linhas) {
    const semEspaco = linha.trim()

    if (codigo) {
      if (semEspaco.startsWith('```')) {
        blocos.push({ tipo: 'codigo', texto: codigo.join('\n') })
        codigo = null
      } else {
        codigo.push(linha)
      }
      continue
    }

    if (semEspaco.startsWith('```')) {
      fecharParagrafo()
      fecharItem()
      codigo = []
      continue
    }

    if (!semEspaco) {
      fecharParagrafo()
      fecharItem()
      continue
    }

    const titulo = /^(#{1,6})\s+(.*)$/.exec(semEspaco)
    if (titulo) {
      fecharParagrafo()
      fecharItem()
      blocos.push({
        tipo: 'titulo',
        nivel: titulo[1].length,
        trechos: inline(titulo[2].trim())
      })
      continue
    }

    const item = /^(\s*)(?:[-*+•])\s+(.*)$/.exec(linha)
    if (item) {
      fecharParagrafo()
      fecharItem()
      const nivel = Math.min(3, Math.floor(item[1].replace(/\t/g, '  ').length / 2))
      itemAberto = { nivel, texto: item[2].trim() }
      continue
    }

    // Continuação indentada (2+ espaços) do bullet anterior.
    if (itemAberto && /^[ \t]+/.test(linha)) {
      itemAberto.texto = `${itemAberto.texto} ${semEspaco}`.trim()
      continue
    }

    fecharItem()
    paragrafo.push(semEspaco)
  }

  if (codigo) blocos.push({ tipo: 'codigo', texto: codigo.join('\n') })
  fecharItem()
  fecharParagrafo()

  return blocos
}
