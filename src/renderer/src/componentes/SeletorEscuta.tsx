import type { JSX } from 'react'
import { useI18n } from '../i18n'

export type ModoEscuta = 'local' | 'g' | 'ip'

/** Modo de escuta a partir do host salvo (loopback / wildcard / específico). */
export function modoDeEscuta(host: string | undefined): ModoEscuta {
  const limpo = (host ?? '').trim().toLowerCase()
  if (limpo === '0.0.0.0' || limpo === '::') return 'g'
  if (limpo === '' || limpo === '127.0.0.1' || limpo === 'localhost') return 'local'
  return 'ip'
}

/** Host de escuta efetivo do modo (o IP específico volta digitado). */
export function hostDeEscuta(modo: ModoEscuta, ip: string): string {
  if (modo === 'g') return '0.0.0.0'
  if (modo === 'ip') return ip.trim()
  return '127.0.0.1'
}

interface Props {
  modo: ModoEscuta
  aoMudar: (modo: ModoEscuta) => void
}

/**
 * Seletor do modo de escuta do encaminhamento: loopback (só esta máquina),
 * `-g` (todas as interfaces) ou IP específico (o campo do IP aparece ao lado).
 */
export default function SeletorEscuta({ modo, aoMudar }: Props): JSX.Element {
  const { t } = useI18n()
  const opcoes: Array<{ id: ModoEscuta; rotulo: string }> = [
    { id: 'local', rotulo: t('form.listenLocal') },
    { id: 'g', rotulo: t('form.listenAll') },
    { id: 'ip', rotulo: t('form.listenSpecific') }
  ]
  return (
    <div
      className="flex gap-0.5 rounded-md border border-borda bg-painel2 p-0.5"
      role="tablist"
      aria-label={t('form.listenMode')}
    >
      {opcoes.map((opcao) => (
        <button
          key={opcao.id}
          type="button"
          role="tab"
          aria-selected={modo === opcao.id}
          onClick={() => aoMudar(opcao.id)}
          title={opcao.rotulo}
          className={`flex-1 whitespace-nowrap rounded px-2 py-1.5 text-[11px] transition ${
            modo === opcao.id
              ? `bg-fundo font-semibold shadow-sm ${opcao.id === 'g' ? 'text-erro' : 'text-texto'}`
              : 'text-suave hover:text-texto'
          }`}
        >
          {opcao.rotulo}
        </button>
      ))}
    </div>
  )
}
