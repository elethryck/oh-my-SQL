/** Move um item de `origem` para `destino`, preservando a ordem dos demais. */
export function moverItem<T>(lista: T[], origem: number, destino: number): T[] {
  if (
    origem === destino ||
    origem < 0 ||
    destino < 0 ||
    origem >= lista.length ||
    destino >= lista.length
  ) {
    return lista
  }

  const copia = [...lista]
  const [item] = copia.splice(origem, 1)
  copia.splice(destino, 0, item)
  return copia
}
