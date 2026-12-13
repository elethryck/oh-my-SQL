/**
 * Leitor mínimo de plist XML (formato dos temas `.tmTheme` do TextMate/
 * Sublime). Aceita `<dict>`, `<array>`, `<string>`, `<integer>`, `<real>`,
 * `<true/>`, `<false/>`, `<data>` e `<date>`. Não valida o XML: entradas
 * inválidas caem no valor mais próximo (string vazia / objeto vazio).
 */

type Texto = { tipo: 'texto'; valor: string }
type Tag = { tipo: 'abre' | 'fecha' | 'vazia'; nome: string }

function decodificarXml(texto: string): string {
  return texto
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10))
    )
}

function tokenizar(xml: string): Array<Tag | Texto> {
  const tokens: Array<Tag | Texto> = []
  let indice = 0

  while (indice < xml.length) {
    const abre = xml.indexOf('<', indice)
    if (abre < 0) {
      const resto = xml.slice(indice)
      if (resto.trim()) tokens.push({ tipo: 'texto', valor: resto })
      break
    }
    if (abre > indice) {
      const texto = xml.slice(indice, abre)
      if (texto.trim()) tokens.push({ tipo: 'texto', valor: texto })
    }

    if (xml.startsWith('<!--', abre)) {
      const fim = xml.indexOf('-->', abre)
      indice = fim < 0 ? xml.length : fim + 3
      continue
    }
    if (xml.startsWith('<?', abre)) {
      const fim = xml.indexOf('?>', abre)
      indice = fim < 0 ? xml.length : fim + 2
      continue
    }
    if (xml.startsWith('<!', abre)) {
      const fim = xml.indexOf('>', abre)
      indice = fim < 0 ? xml.length : fim + 1
      continue
    }

    const fecha = xml.indexOf('>', abre)
    if (fecha < 0) break
    const bruto = xml.slice(abre + 1, fecha).trim()
    indice = fecha + 1

    if (!bruto) continue
    if (bruto.startsWith('/')) {
      tokens.push({ tipo: 'fecha', nome: bruto.slice(1).trim().toLowerCase() })
      continue
    }

    const vazia = bruto.endsWith('/')
    const nome = bruto.replace(/\/$/, '').split(/\s+/)[0].toLowerCase()
    tokens.push({ tipo: vazia ? 'vazia' : 'abre', nome })
  }

  return tokens
}

class Leitor {
  private posicao = 0
  private readonly tokens: Array<Tag | Texto>

  constructor(tokens: Array<Tag | Texto>) {
    this.tokens = tokens
  }

  ler(): unknown {
    while (this.posicao < this.tokens.length) {
      const token = this.tokens[this.posicao]
      if (token && 'nome' in token) {
        if (token.tipo === 'abre') {
          this.posicao += 1
          return this.valor(token.nome)
        }
        if (token.tipo === 'vazia') {
          this.posicao += 1
          return token.nome === 'true'
        }
      }
      this.posicao += 1
    }
    return null
  }

  private textoAte(nome: string): string {
    let texto = ''
    while (this.posicao < this.tokens.length) {
      const token = this.tokens[this.posicao]
      this.posicao += 1
      if (!token) break
      if ('valor' in token) {
        texto += token.valor
      } else if (token.tipo === 'fecha' && token.nome === nome) {
        break
      }
    }
    return texto.trim()
  }

  private valor(nome: string): unknown {
    switch (nome) {
      case 'dict':
        return this.dicionario()
      case 'array':
        return this.lista()
      case 'true':
      case 'false':
        return nome === 'true'
      case 'plist':
        // Container raiz: lê o primeiro valor de dentro.
        return this.ler()
      case 'integer': {
        const texto = decodificarXml(this.textoAte(nome))
        const numero = Number.parseInt(texto || '0', 10)
        return Number.isFinite(numero) ? numero : 0
      }
      case 'real': {
        const texto = decodificarXml(this.textoAte(nome))
        const numero = Number.parseFloat(texto || '0')
        return Number.isFinite(numero) ? numero : 0
      }
      default:
        // string, data, date: tudo vira texto.
        return decodificarXml(this.textoAte(nome))
    }
  }

  private dicionario(): Record<string, unknown> {
    const resultado: Record<string, unknown> = {}

    while (this.posicao < this.tokens.length) {
      const token = this.tokens[this.posicao]
      if (!token) break
      if ('tipo' in token && token.tipo === 'fecha' && token.nome === 'dict') {
        this.posicao += 1
        break
      }
      if ('tipo' in token && token.tipo === 'abre' && token.nome === 'key') {
        this.posicao += 1
        const chave = decodificarXml(this.textoAte('key'))
        resultado[chave] = this.ler()
        continue
      }
      this.posicao += 1
    }

    return resultado
  }

  private lista(): unknown[] {
    const resultado: unknown[] = []

    while (this.posicao < this.tokens.length) {
      const token = this.tokens[this.posicao]
      if (!token) break
      if ('tipo' in token && token.tipo === 'fecha' && token.nome === 'array') {
        this.posicao += 1
        break
      }
      if ('tipo' in token && token.tipo === 'abre') {
        if (token.nome === 'dict' || token.nome === 'array') {
          this.posicao += 1
          resultado.push(this.valor(token.nome))
        } else {
          this.posicao += 1
          resultado.push(this.valor(token.nome))
        }
        continue
      }
      if ('tipo' in token && token.tipo === 'vazia') {
        this.posicao += 1
        resultado.push(token.nome === 'true')
        continue
      }
      this.posicao += 1
    }

    return resultado
  }
}

/** Converte o plist XML em objeto/array/string/número. */
export function lerPlist(xml: string): unknown {
  const tokens = tokenizar(xml)
  return new Leitor(tokens).ler()
}
