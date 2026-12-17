import type { JSX } from 'react'
import { FileKey2 } from 'lucide-react'
import type { SshAutenticacao } from '@shared/tipos'
import { useI18n } from '../i18n'
import SeletorPesquisavel from './SeletorPesquisavel'

export interface SshHopForm {
  host: string
  porta: string
  usuario: string
  autenticacao: SshAutenticacao
  senha: string
  passphrase: string
  chaveCaminho: string
  chaveNome: string
  temSenha: boolean
  temChave: boolean
  temPassphrase: boolean
}

export function hopVazio(): SshHopForm {
  return {
    host: '',
    porta: '22',
    usuario: '',
    autenticacao: 'chave',
    senha: '',
    passphrase: '',
    chaveCaminho: '',
    chaveNome: '',
    temSenha: false,
    temChave: false,
    temPassphrase: false
  }
}

interface Props {
  id: string
  titulo: string
  valor: SshHopForm
  aoMudar: (valor: SshHopForm) => void
  aoEscolherChave: () => void
}

export default function CamposSsh({
  id,
  titulo,
  valor,
  aoMudar,
  aoEscolherChave
}: Props): JSX.Element {
  const { t } = useI18n()

  const campo =
    'w-full rounded-md border border-borda bg-fundo px-2.5 py-1.5 text-sm text-texto outline-none transition focus:border-marca'
  const rotulo = 'mb-1 block text-[10px] font-medium uppercase tracking-wide text-suave'

  function mudar(mudanca: Partial<SshHopForm>): void {
    aoMudar({ ...valor, ...mudanca })
  }

  return (
    <div className="rounded-md border border-borda/70 bg-painel2/30 p-3">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-suave/80">
        {titulo}
      </p>

      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2">
          <label className={rotulo} htmlFor={`${id}-host`}>
            {t('form.sshHost')}
          </label>
          <input
            id={`${id}-host`}
            className={campo}
            value={valor.host}
            onChange={(evento) => mudar({ host: evento.target.value })}
            placeholder="bastion.exemplo.com"
          />
        </div>

        <div>
          <label className={rotulo} htmlFor={`${id}-porta`}>
            {t('form.sshPort')}
          </label>
          <input
            id={`${id}-porta`}
            className={campo}
            value={valor.porta}
            onChange={(evento) => mudar({ porta: evento.target.value })}
            inputMode="numeric"
            placeholder="22"
          />
        </div>

        <div>
          <label className={rotulo} htmlFor={`${id}-usuario`}>
            {t('form.sshUser')}
          </label>
          <input
            id={`${id}-usuario`}
            className={campo}
            value={valor.usuario}
            onChange={(evento) => mudar({ usuario: evento.target.value })}
            placeholder="root"
          />
        </div>

        <div className="col-span-2">
          <label className={rotulo} htmlFor={`${id}-auth`}>
            {t('form.sshAuth')}
          </label>
          <SeletorPesquisavel
            id={`${id}-auth`}
            className={campo}
            valor={valor.autenticacao}
            opcoes={[
              { valor: 'chave', rotulo: t('form.sshAuthKey') },
              { valor: 'senha', rotulo: t('form.sshAuthPassword') },
              { valor: 'agente', rotulo: t('form.sshAuthAgent') }
            ]}
            aoMudar={(valorNovo) =>
              mudar({ autenticacao: valorNovo as SshAutenticacao })
            }
          />
        </div>

        {valor.autenticacao === 'chave' ? (
          <>
            <div className="col-span-2">
              <label className={rotulo}>{t('form.sshKey')}</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={aoEscolherChave}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-borda bg-fundo px-2.5 py-1.5 text-left text-sm text-texto transition hover:border-marca"
                >
                  <FileKey2 size={14} className="shrink-0 text-suave" />
                  <span className="truncate">
                    {valor.chaveNome ||
                      (valor.temChave ? t('form.sshKeyStored') : t('form.sshChooseKey'))}
                  </span>
                </button>
              </div>
            </div>

            <div className="col-span-2">
              <label className={rotulo} htmlFor={`${id}-passphrase`}>
                {t('form.sshPassphrase')}
              </label>
              <input
                id={`${id}-passphrase`}
                type="password"
                className={campo}
                value={valor.passphrase}
                onChange={(evento) => mudar({ passphrase: evento.target.value })}
                placeholder={valor.temPassphrase ? t('form.sshStored') : ''}
                autoComplete="new-password"
              />
            </div>
          </>
        ) : valor.autenticacao === 'senha' ? (
          <div className="col-span-2">
            <label className={rotulo} htmlFor={`${id}-senha`}>
              {t('form.sshPassword')}
            </label>
            <input
              id={`${id}-senha`}
              type="password"
              className={campo}
              value={valor.senha}
              onChange={(evento) => mudar({ senha: evento.target.value })}
              placeholder={valor.temSenha ? t('form.sshStored') : ''}
              autoComplete="new-password"
            />
          </div>
        ) : (
          <p className="col-span-2 text-[10px] leading-relaxed text-suave/80">
            {t('form.sshAgentHint')}
          </p>
        )}
      </div>
    </div>
  )
}
