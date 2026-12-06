import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type JSX,
  type ReactNode
} from 'react'
import {
  normalizarIdioma,
  traduzir,
  type ChaveI18n,
  type Idioma,
  type ParametrosTraducao
} from '@shared/i18n'

interface ContextoIdioma {
  idioma: Idioma
  definirIdioma: (idioma: Idioma) => void
  t: (chave: ChaveI18n, parametros?: ParametrosTraducao) => string
}

const Contexto = createContext<ContextoIdioma | null>(null)

export function ProvedorIdioma({ children }: { children: ReactNode }): JSX.Element {
  const [idioma, setIdioma] = useState<Idioma>(() =>
    normalizarIdioma(localStorage.getItem('oh-my-sql:idioma'))
  )

  useEffect(() => {
    localStorage.setItem('oh-my-sql:idioma', idioma)
    document.documentElement.lang = idioma
    void window.ohMySql?.idioma.definir(idioma)
  }, [idioma])

  const t = useCallback(
    (chave: ChaveI18n, parametros?: ParametrosTraducao) => traduzir(idioma, chave, parametros),
    [idioma]
  )

  return (
    <Contexto.Provider value={{ idioma, definirIdioma: setIdioma, t }}>{children}</Contexto.Provider>
  )
}

export function useI18n(): ContextoIdioma {
  const contexto = useContext(Contexto)
  if (!contexto) throw new Error('useI18n precisa estar dentro de ProvedorIdioma')
  return contexto
}
