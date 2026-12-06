import type { JSX } from 'react'
import { Loader2, Pencil, Plus, Server, Trash2 } from 'lucide-react'
import type { PerfilPublico, SessaoInfo } from '@shared/tipos'
import type { Tema, TemaEncontrado } from '@shared/temas'
import { marca } from '../marca'
import ArvoreObjetos from './ArvoreObjetos'
import Logo from './Logo'
import SeletorTema from './SeletorTema'

interface Props {
  perfis: PerfilPublico[]
  perfilAtivo: PerfilPublico | null
  sessao: SessaoInfo | null
  bancos: string[]
  tema: Tema
  temasImportados: Tema[]
  temasEncontrados: TemaEncontrado[]
  conectando: boolean
  aoEscolherTema: (id: string) => void
  aoImportarTema: () => void
  aoCarregarTemaEncontrado: (encontrado: TemaEncontrado) => void
  aoRemoverTema: (id: string) => void
  aoConectar: (perfil: PerfilPublico) => void
  aoDesconectar: () => void
  aoNovoPerfil: () => void
  aoEditarPerfil: (perfil: PerfilPublico) => void
  aoRemoverPerfil: (perfil: PerfilPublico) => void
  aoAbrirTabela: (banco: string, tabela: string) => void
  aoRecarregarBancos: () => void
}

export default function BarraLateral({
  perfis,
  perfilAtivo,
  sessao,
  bancos,
  tema,
  temasImportados,
  temasEncontrados,
  conectando,
  aoEscolherTema,
  aoImportarTema,
  aoCarregarTemaEncontrado,
  aoRemoverTema,
  aoConectar,
  aoDesconectar,
  aoNovoPerfil,
  aoEditarPerfil,
  aoRemoverPerfil,
  aoAbrirTabela,
  aoRecarregarBancos
}: Props): JSX.Element {
  return (
    <aside className="flex w-[290px] shrink-0 flex-col border-r border-borda bg-painel">
      <header className="flex items-center gap-2.5 px-3 py-3">
        <span className="text-marca">
          <Logo tamanho={24} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">{marca.nome}</p>
          <p className="truncate text-[10px] text-suave">{marca.descricao}</p>
        </div>
        <SeletorTema
          tema={tema}
          importados={temasImportados}
          encontrados={temasEncontrados}
          aoEscolher={aoEscolherTema}
          aoImportarArquivo={aoImportarTema}
          aoCarregarEncontrado={aoCarregarTemaEncontrado}
          aoRemover={aoRemoverTema}
        />
      </header>

      <div className="flex items-center justify-between px-3 pb-1 pt-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-suave">Conexões</span>
        <button
          onClick={aoNovoPerfil}
          className="rounded-md p-1 text-suave transition hover:bg-painel2 hover:text-texto"
          title="Nova conexão"
        >
          <Plus size={14} />
        </button>
      </div>

      <div className="max-h-[38%] overflow-y-auto px-2 pb-2">
        {perfis.length === 0 && (
          <p className="px-1 py-2 text-[11px] leading-relaxed text-suave">
            Nenhuma conexão salva. Crie a primeira para começar.
          </p>
        )}

        {perfis.map((perfil) => {
          const ativo = perfilAtivo?.id === perfil.id
          const conectado = ativo && sessao !== null

          return (
            <div
              key={perfil.id}
              className={`group flex items-center gap-2 rounded-md px-2 py-1.5 transition ${
                ativo ? 'bg-selecao' : 'hover:bg-painel2'
              }`}
            >
              <button
                onClick={() => aoConectar(perfil)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                title={`${perfil.host}:${perfil.porta} — ${perfil.usuario}`}
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: conectado ? 'var(--ok)' : perfil.cor }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">{perfil.nome}</span>
                  <span className="block truncate text-[10px] text-suave">
                    {conectando && ativo ? 'conectando…' : `${perfil.host}:${perfil.porta}`}
                  </span>
                </span>
                {conectando && ativo && <Loader2 size={12} className="animate-spin text-suave" />}
              </button>

              <div className="flex items-center opacity-0 transition group-hover:opacity-100">
                <button
                  onClick={() => aoEditarPerfil(perfil)}
                  className="rounded p-1 text-suave hover:text-texto"
                  title="Editar conexão"
                >
                  <Pencil size={12} />
                </button>
                <button
                  onClick={() => aoRemoverPerfil(perfil)}
                  className="rounded p-1 text-suave hover:text-erro"
                  title="Remover conexão"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex items-center justify-between border-t border-borda px-3 py-1.5">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-suave">
          <Server size={11} /> Objetos
        </span>
        {sessao && (
          <button
            onClick={aoDesconectar}
            className="rounded px-1.5 py-0.5 text-[10px] text-suave transition hover:bg-painel2 hover:text-erro"
            title="Desconectar"
          >
            desconectar
          </button>
        )}
      </div>

      {sessao && perfilAtivo ? (
        <ArvoreObjetos
          key={perfilAtivo.id}
          perfilId={perfilAtivo.id}
          bancos={bancos}
          aoAbrirTabela={aoAbrirTabela}
          aoRecarregarBancos={aoRecarregarBancos}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-6 pb-10 text-center">
          <Server size={22} className="text-suave/40" />
          <p className="text-[11px] leading-relaxed text-suave/70">
            Selecione uma conexão para navegar pelas bases e tabelas.
          </p>
        </div>
      )}
    </aside>
  )
}
