import { useCallback, useState } from 'react'

/**
 * Preferência de exibição compacta das listas (conexões, favoritos), guardada
 * no `localStorage` para sobreviver a reaberturas do app.
 */
export function useVistaCompacta(chave: string): [boolean, () => void] {
  const [compacta, setCompacta] = useState<boolean>(() => {
    try {
      return localStorage.getItem(chave) === '1'
    } catch {
      return false
    }
  })

  const alternar = useCallback(() => {
    setCompacta((atual) => {
      const proxima = !atual
      try {
        localStorage.setItem(chave, proxima ? '1' : '0')
      } catch {
        // Sem armazenamento: vale só nesta execução.
      }
      return proxima
    })
  }, [chave])

  return [compacta, alternar]
}
