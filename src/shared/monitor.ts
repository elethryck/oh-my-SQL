import type { MonitorSalvo } from './tipos'

export interface Retangulo {
  x: number
  y: number
  width: number
  height: number
}

export interface MonitorLike {
  id: number
  bounds: Retangulo
  workArea?: Retangulo
  scaleFactor?: number
}

/** Saneia o monitor salvo no config.json; inválido vira undefined. */
export function sanearMonitorSalvo(valor: unknown): MonitorSalvo | undefined {
  if (!valor || typeof valor !== 'object') return undefined
  const bruto = valor as Record<string, unknown>
  const largura = Number(bruto.width)
  const altura = Number(bruto.height)
  const x = Number(bruto.x)
  const y = Number(bruto.y)
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isInteger(largura) ||
    !Number.isInteger(altura) ||
    largura <= 0 ||
    altura <= 0
  ) {
    return undefined
  }
  const id = Number(bruto.id)
  return {
    ...(Number.isInteger(id) ? { id } : {}),
    x: Math.round(x),
    y: Math.round(y),
    width: largura,
    height: altura,
    ...(Number.isFinite(Number(bruto.scaleFactor)) && Number(bruto.scaleFactor) > 0
      ? { scaleFactor: Number(bruto.scaleFactor) }
      : {})
  }
}

export function monitorSalvoDe(monitor: MonitorLike): MonitorSalvo {
  return {
    id: monitor.id,
    x: Math.round(monitor.bounds.x),
    y: Math.round(monitor.bounds.y),
    width: Math.round(monitor.bounds.width),
    height: Math.round(monitor.bounds.height),
    ...(monitor.scaleFactor ? { scaleFactor: monitor.scaleFactor } : {})
  }
}

function mesmaGeometria(a: Retangulo, b: Retangulo): boolean {
  return (
    Math.abs(a.x - b.x) <= 2 &&
    Math.abs(a.y - b.y) <= 2 &&
    Math.abs(a.width - b.width) <= 2 &&
    Math.abs(a.height - b.height) <= 2
  )
}

function contemPonto(r: Retangulo, px: number, py: number): boolean {
  return px >= r.x && px < r.x + r.width && py >= r.y && py < r.y + r.height
}

/**
 * Escolhe o monitor para abrir a janela: primeiro pelo id (se ainda existe),
 * depois pela geometria exata (id muda entre sessões/reboots em alguns
 * sistemas) e por fim pelo centro salvo dentro de algum monitor. Se nenhum
 * casar, cai na tela principal.
 */
export function escolherMonitor<T extends MonitorLike>(
  salvo: MonitorSalvo | undefined,
  monitores: T[],
  principal: T
): T {
  if (!salvo || monitores.length === 0) return principal

  if (salvo.id !== undefined) {
    const porId = monitores.find((monitor) => monitor.id === salvo.id)
    if (porId) return porId
  }

  const porGeometria = monitores.find((monitor) =>
    mesmaGeometria(monitor.bounds, salvo)
  )
  if (porGeometria) return porGeometria

  const centroX = salvo.x + salvo.width / 2
  const centroY = salvo.y + salvo.height / 2
  const porCentro = monitores.find((monitor) =>
    contemPonto(monitor.bounds, centroX, centroY)
  )
  if (porCentro) return porCentro

  return principal
}
