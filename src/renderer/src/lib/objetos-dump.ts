import { useEffect, useState } from 'react'
import type { ObjetoBanco, TipoObjeto } from '@shared/tipos'
import { desembrulhar, mensagemDe } from './api'

/**
 * Lista única de objetos para dump e cópia de banco. `schema.objetos` só traz
 * tabelas/views (SHOW FULL TABLES); rotinas, functions, triggers e eventos
 * vêm dos complementos. Sem o union as duas telas listavam só tabelas — foi o
 * bug que fez a cópia perder as rotinas depois que o dump foi corrigido.
 */

const SEPARADOR = '\u0001'

export function chaveDeObjeto(objeto: ObjetoBanco): string {
  return `${objeto.tipo}${SEPARADOR}${objeto.nome}`
}

export function separarChaveObjeto(chave: string): {
  tipo: TipoObjeto
  nome: string
} {
  const indice = chave.indexOf(SEPARADOR)
  return { tipo: chave.slice(0, indice) as TipoObjeto, nome: chave.slice(indice + 1) }
}

/** União tabelas/views + complementos, sem duplicar tipo:nome. */
export function unirObjetos(
  tabelasViews: ObjetoBanco[],
  complementos: ObjetoBanco[]
): ObjetoBanco[] {
  const vistos = new Set<string>()
  return [...tabelasViews, ...complementos].filter((objeto) => {
    const chave = chaveDeObjeto(objeto)
    if (vistos.has(chave)) return false
    vistos.add(chave)
    return true
  })
}

interface OpcoesListaObjetos {
  /**
   * Seleção inicial. O dump marca tudo; a cópia deixa triggers desmarcados
   * (o caminho padrão é a caixa "copiar triggers associados").
   */
  selecionar?: (objeto: ObjetoBanco) => boolean
}

/** Carrega e seleciona os objetos do banco para dump/cópia. */
export function useListaObjetosDump(
  perfilId: string,
  banco: string,
  opcoes: OpcoesListaObjetos = {}
): {
  objetos: ObjetoBanco[]
  selecionados: Set<string>
  setSelecionados: React.Dispatch<React.SetStateAction<Set<string>>>
  carregando: boolean
  erro: string | null
  /** Erros de operação das telas (cópia/exportação) vão para a mesma faixa. */
  setErro: React.Dispatch<React.SetStateAction<string | null>>
} {
  const [objetos, setObjetos] = useState<ObjetoBanco[]>([])
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const selecionar = opcoes.selecionar

  useEffect(() => {
    let ativo = true
    setCarregando(true)
    setErro(null)

    Promise.all([
      desembrulhar(window.ohMySql.schema.objetos(perfilId, banco)),
      desembrulhar(window.ohMySql.schema.complementos(perfilId, banco)).catch(
        () => [] as ObjetoBanco[]
      )
    ])
      .then(([tabelasViews, complementos]) => {
        if (!ativo) return
        const lista = unirObjetos(tabelasViews, complementos)
        setObjetos(lista)
        setSelecionados(
          new Set(
            lista
              .filter((objeto) => (selecionar ? selecionar(objeto) : true))
              .map(chaveDeObjeto)
          )
        )
      })
      .catch((falha) => {
        if (ativo) setErro(mensagemDe(falha))
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })

    return () => {
      ativo = false
    }
    // `selecionar` é estável nos chamadores (predicado por tipo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfilId, banco])

  return { objetos, selecionados, setSelecionados, carregando, erro, setErro }
}
