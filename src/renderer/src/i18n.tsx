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
  const [hidratado, setHidratado] = useState(false)

  /*
   * O config.json do processo principal é a fonte da verdade no arranque.
   * A gravação só começa depois da hidratação, senão o valor do localStorage
   * sobrescreveria o config antes de ser lido.
   */
  useEffect(() => {
    void (async () => {
      try {
        const resposta = await window.ohMySql?.idioma.obter()
        if (resposta?.ok && resposta.dados !== idioma) setIdioma(resposta.dados as Idioma)
      } catch {
        // Sem config acessível: segue com o valor local.
      } finally {
        setHidratado(true)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!hidratado) return

    localStorage.setItem('oh-my-sql:idioma', idioma)
    document.documentElement.lang = idioma
    void window.ohMySql?.idioma.definir(idioma)
  }, [hidratado, idioma])

  // Outra janela (debug) pode trocar o idioma; acompanha sem recarregar.
  useEffect(() => {
    function aoMudar(evento: StorageEvent): void {
      if (evento.key !== 'oh-my-sql:idioma' || !evento.newValue) return
      const novo = normalizarIdioma(evento.newValue)
      setIdioma((atual) => (atual === novo ? atual : novo))
    }

    window.addEventListener('storage', aoMudar)
    return () => window.removeEventListener('storage', aoMudar)
  }, [])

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
