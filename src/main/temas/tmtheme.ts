import { lerPlist } from '../../shared/plist'
import { tmThemeParaVSCode, type TmThemeBruto } from '../../shared/tmtheme'
import type { Tema } from '../../shared/temas'
import {
  converterTemaVSCode,
  type MetaTema,
  type TemaVSCodeBruto
} from './conversor'

/** Converte o conteúdo XML de um `.tmTheme` no tema do app. */
export function converterTmTheme(
  xml: string,
  nome: string,
  meta: MetaTema
): Tema {
  const dados = lerPlist(xml) as TmThemeBruto
  const json = tmThemeParaVSCode(dados ?? {})
  const rotulo = nome || json.name || 'Tema TextMate'
  return converterTemaVSCode(
    { ...json, name: json.name ?? rotulo } as TemaVSCodeBruto,
    rotulo,
    meta
  )
}
