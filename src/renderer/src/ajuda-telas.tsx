import type { JSX } from 'react'
import {
  Activity,
  Bug,
  CircleHelp,
  Code2,
  Download,
  Eraser,
  History,
  ListTree,
  Palette,
  Server,
  Settings,
  Star,
  Stethoscope,
  Table2,
  Upload,
  Users,
  Wrench
} from 'lucide-react'
import type { ChaveI18n } from '@shared/i18n'

export type TelaAjudaId =
  | 'inicio'
  | 'conexoes'
  | 'favoritos'
  | 'configuracoes'
  | 'arvore'
  | 'editor'
  | 'grade'
  | 'designer'
  | 'importar'
  | 'backup'
  | 'usuarios'
  | 'diagnostico'
  | 'flush'
  | 'processos'
  | 'debug'
  | 'tema'
  | 'historico'

export interface TelaAjuda {
  id: TelaAjudaId
  titulo: ChaveI18n
  descricao: ChaveI18n
  casoUso: ChaveI18n
  icone: JSX.Element
}

export const TELAS_AJUDA: TelaAjuda[] = [
  {
    id: 'inicio',
    titulo: 'help.screen.inicio.title',
    descricao: 'help.screen.inicio.desc',
    casoUso: 'help.screen.inicio.use',
    icone: <CircleHelp size={14} />
  },
  {
    id: 'conexoes',
    titulo: 'help.screen.conexoes.title',
    descricao: 'help.screen.conexoes.desc',
    casoUso: 'help.screen.conexoes.use',
    icone: <Server size={14} />
  },
  {
    id: 'favoritos',
    titulo: 'help.screen.favoritos.title',
    descricao: 'help.screen.favoritos.desc',
    casoUso: 'help.screen.favoritos.use',
    icone: <Star size={14} />
  },
  {
    id: 'configuracoes',
    titulo: 'help.screen.configuracoes.title',
    descricao: 'help.screen.configuracoes.desc',
    casoUso: 'help.screen.configuracoes.use',
    icone: <Settings size={14} />
  },
  {
    id: 'arvore',
    titulo: 'help.screen.arvore.title',
    descricao: 'help.screen.arvore.desc',
    casoUso: 'help.screen.arvore.use',
    icone: <ListTree size={14} />
  },
  {
    id: 'editor',
    titulo: 'help.screen.editor.title',
    descricao: 'help.screen.editor.desc',
    casoUso: 'help.screen.editor.use',
    icone: <Code2 size={14} />
  },
  {
    id: 'grade',
    titulo: 'help.screen.grade.title',
    descricao: 'help.screen.grade.desc',
    casoUso: 'help.screen.grade.use',
    icone: <Table2 size={14} />
  },
  {
    id: 'designer',
    titulo: 'help.screen.designer.title',
    descricao: 'help.screen.designer.desc',
    casoUso: 'help.screen.designer.use',
    icone: <Wrench size={14} />
  },
  {
    id: 'importar',
    titulo: 'help.screen.importar.title',
    descricao: 'help.screen.importar.desc',
    casoUso: 'help.screen.importar.use',
    icone: <Upload size={14} />
  },
  {
    id: 'backup',
    titulo: 'help.screen.backup.title',
    descricao: 'help.screen.backup.desc',
    casoUso: 'help.screen.backup.use',
    icone: <Download size={14} />
  },
  {
    id: 'usuarios',
    titulo: 'help.screen.usuarios.title',
    descricao: 'help.screen.usuarios.desc',
    casoUso: 'help.screen.usuarios.use',
    icone: <Users size={14} />
  },
  {
    id: 'diagnostico',
    titulo: 'help.screen.diagnostico.title',
    descricao: 'help.screen.diagnostico.desc',
    casoUso: 'help.screen.diagnostico.use',
    icone: <Stethoscope size={14} />
  },
  {
    id: 'flush',
    titulo: 'help.screen.flush.title',
    descricao: 'help.screen.flush.desc',
    casoUso: 'help.screen.flush.use',
    icone: <Eraser size={14} />
  },
  {
    id: 'processos',
    titulo: 'help.screen.processos.title',
    descricao: 'help.screen.processos.desc',
    casoUso: 'help.screen.processos.use',
    icone: <Activity size={14} />
  },
  {
    id: 'debug',
    titulo: 'help.screen.debug.title',
    descricao: 'help.screen.debug.desc',
    casoUso: 'help.screen.debug.use',
    icone: <Bug size={14} />
  },
  {
    id: 'tema',
    titulo: 'help.screen.tema.title',
    descricao: 'help.screen.tema.desc',
    casoUso: 'help.screen.tema.use',
    icone: <Palette size={14} />
  },
  {
    id: 'historico',
    titulo: 'help.screen.historico.title',
    descricao: 'help.screen.historico.desc',
    casoUso: 'help.screen.historico.use',
    icone: <History size={14} />
  }
]
