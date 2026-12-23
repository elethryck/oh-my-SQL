import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { IDIOMA_PADRAO, normalizarIdioma, type Idioma } from '../shared/i18n'
import { normalizarListaCores } from '../shared/cores'
import type { MonitorSalvo, Preferencias, PreferenciasDump } from '../shared/tipos'
import { sanearMonitorSalvo } from '../shared/monitor'
import { FONTES_EDITOR, FONTES_INTERFACE, TAMANHO_EDITOR, TAMANHO_INTERFACE } from '../shared/fontes'

interface Config extends Preferencias {
  idioma: Idioma
  /** Versão que o usuário pediu para não avisar novamente. */
  versaoIgnorada?: string
  /** Monitor onde a janela principal abriu/maximizou por último. */
  ultimoMonitor?: MonitorSalvo
}

const PADRAO: Preferencias = {
  salvarWorkspace: true,
  restaurarWorkspace: true,
  confirmarSaida: false,
  fonteInterface: FONTES_INTERFACE[0].valor,
  tamanhoInterface: TAMANHO_INTERFACE.padrao,
  fonteEditor: FONTES_EDITOR[0].valor,
  tamanhoEditor: TAMANHO_EDITOR.padrao,
  limiteResultados: 500,
  conexoesLateral: false,
  atalhosDebug: 'classico',
  coresPersonalizadas: [],
  dumpOpcoes: {
    modo: 'ambos',
    insercoes: 'bulk',
    incluirUse: true,
    incluirDrop: true,
    fkChecks: true,
    ignorarDefiner: false,
    converterBlobHex: false,
    incluirVersao: true,
    usarMaxPacket: true,
    maxPacketMb: '64'
  },
  ultimasPastas: {}
}

/** Aceita só o que o diálogo de dump sabe usar; o resto volta ao padrão. */
function normalizarDump(
  entrada: Partial<PreferenciasDump> | undefined,
  atual: PreferenciasDump
): PreferenciasDump {
  const base = { ...atual, ...entrada }
  const modo = base.modo
  const insercoes = base.insercoes
  const mb = String(base.maxPacketMb ?? '').trim()
  return {
    modo:
      modo === 'estrutura' || modo === 'dados' || modo === 'ambos'
        ? modo
        : atual.modo,
    insercoes: insercoes === 'linha' || insercoes === 'bulk' ? insercoes : atual.insercoes,
    incluirUse: base.incluirUse !== false,
    incluirDrop: base.incluirDrop !== false,
    fkChecks: base.fkChecks !== false,
    ignorarDefiner: base.ignorarDefiner === true,
    converterBlobHex: base.converterBlobHex === true,
    incluirVersao: base.incluirVersao !== false,
    usarMaxPacket: base.usarMaxPacket !== false,
    maxPacketMb: /^\d{1,6}$/.test(mb) ? mb : atual.maxPacketMb
  }
}

/** Só guarda pares operação → caminho absoluto em texto. */
function normalizarPastas(valor: unknown): Record<string, string> {
  const saida: Record<string, string> = {}
  if (!valor || typeof valor !== 'object') return saida
  for (const [chave, caminho] of Object.entries(
    valor as Record<string, unknown>
  )) {
    if (typeof chave !== 'string' || typeof caminho !== 'string') continue
    if (!chave || !caminho.trim()) continue
    saida[chave] = caminho
  }
  return saida
}

function numero(valor: unknown, padrao: number, minimo: number, maximo: number): number {
  const bruto = typeof valor === 'number' && Number.isFinite(valor) ? valor : padrao
  return Math.min(maximo, Math.max(minimo, Math.round(bruto)))
}

let cache: Config | null = null

function arquivo(): string {
  return join(app.getPath('userData'), 'config.json')
}

/** Descarta o cache em memória (a restauração de backup grava o arquivo direto). */
export function invalidarCacheConfig(): void {
  cache = null
}

export function lerConfig(): Config {
  if (cache) return cache

  try {
    if (existsSync(arquivo())) {
      const bruto = JSON.parse(readFileSync(arquivo(), 'utf8')) as Partial<Config>
      cache = {
        idioma: normalizarIdioma(bruto.idioma),
        salvarWorkspace: bruto.salvarWorkspace !== false,
        restaurarWorkspace: bruto.restaurarWorkspace !== false,
        confirmarSaida: bruto.confirmarSaida === true,
        fonteInterface: bruto.fonteInterface || PADRAO.fonteInterface,
        tamanhoInterface: numero(
          bruto.tamanhoInterface,
          PADRAO.tamanhoInterface,
          TAMANHO_INTERFACE.minimo,
          TAMANHO_INTERFACE.maximo
        ),
        fonteEditor: bruto.fonteEditor || PADRAO.fonteEditor,
        tamanhoEditor: numero(
          bruto.tamanhoEditor,
          PADRAO.tamanhoEditor,
          TAMANHO_EDITOR.minimo,
          TAMANHO_EDITOR.maximo
        ),
        limiteResultados: numero(bruto.limiteResultados, PADRAO.limiteResultados, 0, 10_000_000),
        conexoesLateral: bruto.conexoesLateral === true,
        atalhosDebug: bruto.atalhosDebug === 'vs' ? 'vs' : 'classico',
        coresPersonalizadas: normalizarListaCores(bruto.coresPersonalizadas),
        dumpOpcoes: normalizarDump(bruto.dumpOpcoes, PADRAO.dumpOpcoes),
        ultimasPastas: normalizarPastas(bruto.ultimasPastas),
        versaoNovidadesVista:
          typeof bruto.versaoNovidadesVista === 'string'
            ? bruto.versaoNovidadesVista
            : undefined,
        versaoIgnorada:
          typeof bruto.versaoIgnorada === 'string' ? bruto.versaoIgnorada : undefined,
        ultimoMonitor: sanearMonitorSalvo(bruto.ultimoMonitor)
      }
    } else {
      cache = { idioma: IDIOMA_PADRAO, ...PADRAO }
    }
  } catch {
    cache = { idioma: IDIOMA_PADRAO, ...PADRAO }
  }

  return cache
}

export function ultimoMonitor(): MonitorSalvo | undefined {
  return lerConfig().ultimoMonitor
}

export function definirUltimoMonitor(monitor: MonitorSalvo | null): void {
  const atual = lerConfig()
  const salvo = atual.ultimoMonitor
  const igual =
    (monitor === null && salvo === undefined) ||
    (monitor !== null &&
      salvo !== undefined &&
      monitor.id === salvo.id &&
      monitor.x === salvo.x &&
      monitor.y === salvo.y &&
      monitor.width === salvo.width &&
      monitor.height === salvo.height &&
      monitor.scaleFactor === salvo.scaleFactor)
  if (igual) return
  cache = { ...atual, ultimoMonitor: monitor ?? undefined }
  gravar()
}

export function idiomaAtual(): Idioma {
  return lerConfig().idioma
}

let timerGravacao: ReturnType<typeof setTimeout> | null = null

function gravarAgora(): void {
  if (timerGravacao) {
    clearTimeout(timerGravacao)
    timerGravacao = null
  }
  const caminho = arquivo()
  mkdirSync(dirname(caminho), { recursive: true })
  writeFileSync(caminho, JSON.stringify(cache, null, 2), 'utf8')
}

/**
 * Grava com debounce: a roda de zoom emite uma mudança por tick, e cada uma
 * era uma escrita síncrona na thread principal. O `cache` em memória já é a
 * fonte da verdade para leitura; `gravarConfigAgora` força no encerramento.
 */
function gravar(): void {
  if (timerGravacao) clearTimeout(timerGravacao)
  timerGravacao = setTimeout(() => {
    timerGravacao = null
    try {
      gravarAgora()
    } catch {
      // A próxima mudança tenta de novo; leitura segue pelo cache.
    }
  }, 250)
}

export function gravarConfigAgora(): void {
  if (!timerGravacao || !cache) return
  gravarAgora()
}

export function definirIdioma(idioma: Idioma): void {
  cache = { ...lerConfig(), idioma: normalizarIdioma(idioma) }
  gravar()
}

export function preferencias(): Preferencias {
  const atual = lerConfig()
  return {
    salvarWorkspace: atual.salvarWorkspace,
    restaurarWorkspace: atual.restaurarWorkspace,
    confirmarSaida: atual.confirmarSaida,
    fonteInterface: atual.fonteInterface,
    tamanhoInterface: atual.tamanhoInterface,
    fonteEditor: atual.fonteEditor,
    tamanhoEditor: atual.tamanhoEditor,
    limiteResultados: atual.limiteResultados,
    conexoesLateral: atual.conexoesLateral,
    atalhosDebug: atual.atalhosDebug,
    coresPersonalizadas: atual.coresPersonalizadas,
    dumpOpcoes: atual.dumpOpcoes,
    ultimasPastas: atual.ultimasPastas ?? {},
    versaoNovidadesVista: atual.versaoNovidadesVista
  }
}

export function versaoIgnorada(): string | null {
  return lerConfig().versaoIgnorada ?? null
}

export function ignorarVersao(versao: string | null): void {
  cache = { ...lerConfig(), versaoIgnorada: versao ?? undefined }
  gravar()
}

export function definirPreferencias(parcial: Partial<Preferencias>): void {
  const atual = lerConfig()
  cache = {
    ...atual,
    salvarWorkspace: parcial.salvarWorkspace ?? atual.salvarWorkspace,
    restaurarWorkspace: parcial.restaurarWorkspace ?? atual.restaurarWorkspace,
    confirmarSaida: parcial.confirmarSaida ?? atual.confirmarSaida,
    fonteInterface: parcial.fonteInterface ?? atual.fonteInterface,
    tamanhoInterface: numero(
      parcial.tamanhoInterface ?? atual.tamanhoInterface,
      atual.tamanhoInterface,
      TAMANHO_INTERFACE.minimo,
      TAMANHO_INTERFACE.maximo
    ),
    fonteEditor: parcial.fonteEditor ?? atual.fonteEditor,
    tamanhoEditor: numero(
      parcial.tamanhoEditor ?? atual.tamanhoEditor,
      atual.tamanhoEditor,
      TAMANHO_EDITOR.minimo,
      TAMANHO_EDITOR.maximo
    ),
    limiteResultados: numero(
      parcial.limiteResultados ?? atual.limiteResultados,
      atual.limiteResultados,
      0,
      10_000_000
    ),
    conexoesLateral: parcial.conexoesLateral ?? atual.conexoesLateral,
    atalhosDebug:
      parcial.atalhosDebug === 'vs'
        ? 'vs'
        : parcial.atalhosDebug === 'classico'
          ? 'classico'
          : atual.atalhosDebug,
    coresPersonalizadas: normalizarListaCores(
      parcial.coresPersonalizadas ?? atual.coresPersonalizadas
    ),
    dumpOpcoes: normalizarDump(parcial.dumpOpcoes, atual.dumpOpcoes),
    ultimasPastas: normalizarPastas(
      parcial.ultimasPastas ?? atual.ultimasPastas
    ),
    versaoNovidadesVista:
      parcial.versaoNovidadesVista ?? atual.versaoNovidadesVista
  }
  gravar()
}
