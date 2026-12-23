import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  ApiOhMySql,
  ConexaoPerdida,
  EntradaFavorito,
  EntradaPastaConexao,
  PedidoCopiarBanco,
  PedidoDumpBanco,
  PedidoDiagnosticoBanco,
  ProgressoLoteConsulta,
  PedidoManutencaoTabelas,
  PedidoFlushServidor,
  PedidoKillProcesso,
  ProgressoDiagnostico,
  PedidoImportacao,
  PedidoImportarCsv,
  PedidoPreviaCsv,
  ProgressoImportacaoCsv,
  PedidoInsertsResultado,
  EntradaPastaFavorito,
  ProgressoImportacao,
  ProgressoDump,
  EstadoAtualizacao,
  PedidoConsulta,
  PedidoTrace,
  PedidoInicioDebug,
  AcaoDebug,
  BreakpointDebug,
  HistoricoOperacao,
  LinhaChave,
  PedidoEdicao,
  PedidoExportacao,
  PedidoMensagemApp,
  SalvarUsuarioBancoPedido,
  PedidoSeletorArquivo,
  PedidoSalvarArquivo,
  Perfil,
  Preferencias,
  WorkspaceSalvo
} from '../shared/tipos'
import type { Tema } from '../shared/temas'

const api: ApiOhMySql = {
  perfis: {
    listar: () => ipcRenderer.invoke('perfis:listar'),
    salvar: (perfil: Perfil) => ipcRenderer.invoke('perfis:salvar', perfil),
    remover: (id: string) => ipcRenderer.invoke('perfis:remover', id),
    duplicar: (id: string) => ipcRenderer.invoke('perfis:duplicar', id),
    pastas: () => ipcRenderer.invoke('perfis:pastas'),
    salvarPasta: (entrada: EntradaPastaConexao) =>
      ipcRenderer.invoke('perfis:salvarPasta', entrada),
    removerPasta: (id: string) => ipcRenderer.invoke('perfis:removerPasta', id),
    mover: (id: string, pastaId: string | null) =>
      ipcRenderer.invoke('perfis:mover', id, pastaId)
  },
  conexoes: {
    testar: (perfil: Perfil) => ipcRenderer.invoke('conexoes:testar', perfil),
    escolherPem: () => ipcRenderer.invoke('conexoes:escolherPem'),
    diagnosticoTls: (perfil: Perfil) =>
      ipcRenderer.invoke('conexoes:diagnosticoTls', perfil),
    bancos: (perfil: Perfil) => ipcRenderer.invoke('conexoes:bancos', perfil),
    abrir: (perfil: Perfil, conexaoId?: string) =>
      ipcRenderer.invoke('conexoes:abrir', perfil, conexaoId),
    fechar: (perfilId: string) => ipcRenderer.invoke('conexoes:fechar', perfilId),
    ativas: () => ipcRenderer.invoke('conexoes:ativas'),
    aoPerder: (callback) => {
      const ouvinte = (_evento: IpcRendererEvent, dados: ConexaoPerdida): void =>
        callback(dados)
      ipcRenderer.on('conexao:perdida', ouvinte)
      return () => ipcRenderer.removeListener('conexao:perdida', ouvinte)
    }
  },
  designer: {
    estrutura: (perfilId: string, banco: string, tabela: string) =>
      ipcRenderer.invoke('designer:estrutura', perfilId, banco, tabela)
  },
  schema: {
    bancos: (perfilId: string) => ipcRenderer.invoke('schema:bancos', perfilId),
    criarBanco: (perfilId: string, nome: string) =>
      ipcRenderer.invoke('schema:criarBanco', perfilId, nome),
    objetos: (perfilId: string, banco: string, forcar?: boolean) =>
      ipcRenderer.invoke('schema:objetos', perfilId, banco, forcar),
    prefetch: (perfilId: string, bancos: string[]) =>
      ipcRenderer.invoke('schema:prefetch', perfilId, bancos),
    invalidar: (perfilId: string) => ipcRenderer.invoke('schema:invalidar', perfilId),
    parametrosRotinas: (perfilId: string, banco: string) =>
      ipcRenderer.invoke('schema:parametrosRotinas', perfilId, banco),
    complementos: (perfilId: string, banco: string, forcar = false) =>
      ipcRenderer.invoke('schema:complementos', perfilId, banco, forcar),
    eventScheduler: (perfilId: string) =>
      ipcRenderer.invoke('schema:eventScheduler', perfilId),
    contagens: (perfilId: string, banco: string, forcar = false) =>
      ipcRenderer.invoke('schema:contagens', perfilId, banco, forcar),
    colunas: (perfilId: string, banco: string, tabela: string) =>
      ipcRenderer.invoke('schema:colunas', perfilId, banco, tabela),
    completacao: (perfilId: string, banco: string) =>
      ipcRenderer.invoke('schema:completacao', perfilId, banco),
    detalhes: (perfilId: string, banco: string, tabela: string) =>
      ipcRenderer.invoke('schema:detalhes', perfilId, banco, tabela),
    definicao: (perfilId: string, banco: string, tipo: string, nome: string) =>
      ipcRenderer.invoke('schema:definicao', perfilId, banco, tipo, nome),
    rotina: (perfilId: string, banco: string, nome: string) =>
      ipcRenderer.invoke('schema:rotina', perfilId, banco, nome)
  },
  debug: {
    preparar: (perfilId: string) => ipcRenderer.invoke('debug:preparar', perfilId),
    converterTrigger: (perfilId: string, banco: string, rotina: string) =>
      ipcRenderer.invoke('debug:converterTrigger', perfilId, banco, rotina),
    lerLinhaTrigger: (
      perfilId: string,
      banco: string,
      tabela: string,
      where: string,
      sets: Array<{ coluna: string; expressao: string }>
    ) =>
      ipcRenderer.invoke(
        'debug:lerLinhaTrigger',
        perfilId,
        banco,
        tabela,
        where,
        sets
      ),
    executar: (pedido: PedidoTrace) => ipcRenderer.invoke('debug:executar', pedido),
    iniciar: (pedido: PedidoInicioDebug) => ipcRenderer.invoke('debug:iniciar', pedido),
    estado: (sessaoId: string, depoisDe = 0) =>
      ipcRenderer.invoke('debug:estado', sessaoId, depoisDe),
    comando: (
      sessaoId: string,
      acao: AcaoDebug,
      linha?: number,
      modulo?: string,
      ocorrencia?: number
    ) => ipcRenderer.invoke('debug:comando', sessaoId, acao, linha, modulo, ocorrencia),
    breakpoints: (sessaoId: string, breakpoints: BreakpointDebug[]) =>
      ipcRenderer.invoke('debug:breakpoints', sessaoId, breakpoints),
    blackbox: (sessaoId: string, padroes: string[]) =>
      ipcRenderer.invoke('debug:blackbox', sessaoId, padroes),
    avaliar: (sessaoId: string, expressao: string) =>
      ipcRenderer.invoke('debug:avaliar', sessaoId, expressao),
    editar: (sessaoId: string, nome: string, expressao: string) =>
      ipcRenderer.invoke('debug:editar', sessaoId, nome, expressao),
    dado: (sessaoId: string, modulo: string, variavel: string, ativo: boolean) =>
      ipcRenderer.invoke('debug:dado', sessaoId, modulo, variavel, ativo),
    leituraNaoConfirmada: (perfilId: string, ativo: boolean) =>
      ipcRenderer.invoke('debug:leituraNaoConfirmada', perfilId, ativo),
    restaurar: (
      perfilId: string,
      banco: string,
      rotina: string,
      tipo?: 'procedimento' | 'funcao' | 'trigger' | 'evento'
    ) => ipcRenderer.invoke('debug:restaurar', perfilId, banco, rotina, tipo),
    encerrar: (sessaoId: string) => ipcRenderer.invoke('debug:encerrar', sessaoId),
    abrirJanela: (pedido) => ipcRenderer.invoke('debug:abrirJanela', pedido),
    pedidoJanela: () => ipcRenderer.invoke('debug:pedidoJanela'),
    aoPedidoJanela: (ouvinte) => {
      const manipulador = (
        _evento: IpcRendererEvent,
        pedido: import('../shared/tipos').PedidoJanelaDebug
      ): void => ouvinte(pedido)
      ipcRenderer.on('debug:janela-pedido', manipulador)
      return () => ipcRenderer.removeListener('debug:janela-pedido', manipulador)
    },
    janelaSessao: (sessaoId) =>
      ipcRenderer.send('debug:janelaSessao', sessaoId),
    fecharJanela: () => ipcRenderer.send('debug:fecharJanela'),
    focarPrincipal: () => ipcRenderer.send('debug:focarPrincipal'),
    focarJanela: () => ipcRenderer.send('debug:focarJanela'),
    janelaStatus: (status) => ipcRenderer.send('debug:janelaStatus', status),
    statusJanela: () => ipcRenderer.invoke('debug:statusJanela'),
    aoStatusJanela: (ouvinte) => {
      const manipulador = (
        _evento: IpcRendererEvent,
        status: import('../shared/tipos').StatusJanelaDebug | null
      ): void => ouvinte(status)
      ipcRenderer.on('debug:janela-status', manipulador)
      return () =>
        ipcRenderer.removeListener('debug:janela-status', manipulador)
    },
    aoVoltarPrincipal: (ouvinte) => {
      const manipulador = (
        _evento: IpcRendererEvent,
        status: import('../shared/tipos').StatusJanelaDebug
      ): void => ouvinte(status)
      ipcRenderer.on('debug:voltar-principal', manipulador)
      return () =>
        ipcRenderer.removeListener('debug:voltar-principal', manipulador)
    },
    aoJanelaMostrada: (ouvinte) => {
      const manipulador = (): void => ouvinte()
      ipcRenderer.on('debug:janela-mostrada', manipulador)
      return () =>
        ipcRenderer.removeListener('debug:janela-mostrada', manipulador)
    },
    salvarBreakpointsJanela: (chave, breakpoints) =>
      ipcRenderer.send('debug:breakpointsJanela', chave, breakpoints),
    aoBreakpointsJanela: (ouvinte) => {
      const manipulador = (
        _evento: IpcRendererEvent,
        dados: { chave: string; breakpoints: import('../shared/tipos').BreakpointDebug[] }
      ): void => ouvinte(dados)
      ipcRenderer.on('debug:breakpoints-atualizados', manipulador)
      return () =>
        ipcRenderer.removeListener('debug:breakpoints-atualizados', manipulador)
    }
  },
  consulta: {
    executar: (pedido: PedidoConsulta) => ipcRenderer.invoke('consulta:executar', pedido),
    executarScriptSeguro: (pedido: PedidoConsulta) =>
      ipcRenderer.invoke('consulta:executarScriptSeguro', pedido),
    cancelar: (perfilId: string, abaId?: string) =>
      ipcRenderer.invoke('consulta:cancelar', perfilId, abaId),
    fecharAba: (perfilId: string, abaId: string) =>
      ipcRenderer.invoke('consulta:fecharAba', perfilId, abaId),
    aoProgressoLote: (ouvinte: (progresso: ProgressoLoteConsulta) => void) => {
      const manipulador = (
        _evento: IpcRendererEvent,
        progresso: ProgressoLoteConsulta
      ): void => ouvinte(progresso)
      ipcRenderer.on('consulta:lote-progresso', manipulador)
      return () =>
        ipcRenderer.removeListener('consulta:lote-progresso', manipulador)
    }
  },
  ssh: {
    escolherChave: () => ipcRenderer.invoke('ssh:escolherChave'),
    iniciarEncaminhamento: (
      conexaoId: string,
      pedido: {
        id?: string
        host: string
        porta: number
        destinoHost?: string
        destinoPorta?: number
      }
    ) =>
      ipcRenderer.invoke('ssh:iniciarEncaminhamento', conexaoId, pedido),
    pararEncaminhamento: (conexaoId: string) =>
      ipcRenderer.invoke('ssh:pararEncaminhamento', conexaoId),
    iniciarEncaminhamentoRegistrado: (conexaoId: string, id: string) =>
      ipcRenderer.invoke('ssh:iniciarEncaminhamentoRegistrado', conexaoId, id),
    pararEncaminhamentoRegistrado: (conexaoId: string, id: string) =>
      ipcRenderer.invoke('ssh:pararEncaminhamentoRegistrado', conexaoId, id),
    abrirTerminal: (conexaoId: string, perfilId?: string) =>
      ipcRenderer.invoke('ssh:abrirTerminal', conexaoId, perfilId),
    comandoTerminal: (conexaoId: string, perfilId?: string) =>
      ipcRenderer.invoke('ssh:comandoTerminal', conexaoId, perfilId),
    estadoEncaminhamento: (conexaoId: string) =>
      ipcRenderer.invoke('ssh:estadoEncaminhamento', conexaoId)
  },
  atualizacoes: {
    estado: () => ipcRenderer.invoke('atualizacoes:estado'),
    verificar: () => ipcRenderer.invoke('atualizacoes:verificar'),
    baixar: () => ipcRenderer.invoke('atualizacoes:baixar'),
    instalar: () => ipcRenderer.invoke('atualizacoes:instalar'),
    pular: (versao: string) => ipcRenderer.invoke('atualizacoes:pular', versao),
    abrirPagina: () => ipcRenderer.invoke('atualizacoes:abrirPagina'),
    novidades: () => ipcRenderer.invoke('atualizacoes:novidades'),
    aoAbrirNovidades: (ouvinte) => {
      const manipulador = (): void => ouvinte()
      ipcRenderer.on('atualizacoes:novidades-abrir', manipulador)
      return () =>
        ipcRenderer.removeListener('atualizacoes:novidades-abrir', manipulador)
    },
    aoMudar: (ouvinte: (estado: EstadoAtualizacao) => void) => {
      const manipulador = (_evento: unknown, estado: EstadoAtualizacao): void =>
        ouvinte(estado)
      ipcRenderer.on('atualizacoes:estado', manipulador)
      return () => ipcRenderer.removeListener('atualizacoes:estado', manipulador)
    }
  },
  usuarios: {
    listar: (perfilId: string) => ipcRenderer.invoke('usuarios:listar', perfilId),
    detalhes: (perfilId: string, usuario: string, host: string) =>
      ipcRenderer.invoke('usuarios:detalhes', perfilId, usuario, host),
    salvar: (perfilId: string, pedido: SalvarUsuarioBancoPedido) =>
      ipcRenderer.invoke('usuarios:salvar', perfilId, pedido),
    remover: (perfilId: string, usuario: string, host: string) =>
      ipcRenderer.invoke('usuarios:remover', perfilId, usuario, host)
  },
  seletorArquivo: {
    aoPedir: (callback: (pedido: PedidoSeletorArquivo) => void) => {
      const ouvinte = (_evento: IpcRendererEvent, pedido: PedidoSeletorArquivo): void =>
        callback(pedido)
      ipcRenderer.on('seletorArquivo:pedir', ouvinte)
      return () => ipcRenderer.removeListener('seletorArquivo:pedir', ouvinte)
    },
    responder: (id: string, caminho: string | null) =>
      ipcRenderer.invoke('seletorArquivo:responder', id, caminho),
    listar: (diretorio: string) =>
      ipcRenderer.invoke('seletorArquivo:listar', diretorio),
    existe: (caminho: string) => ipcRenderer.invoke('seletorArquivo:existe', caminho),
    resolver: (caminho: string, diretorio: string) =>
      ipcRenderer.invoke('seletorArquivo:resolver', caminho, diretorio),
    criarPasta: (diretorio: string, nome: string) =>
      ipcRenderer.invoke('seletorArquivo:criarPasta', diretorio, nome)
  },
  mensagem: {
    aoPedir: (callback: (pedido: PedidoMensagemApp) => void) => {
      const ouvinte = (_evento: IpcRendererEvent, pedido: PedidoMensagemApp): void =>
        callback(pedido)
      ipcRenderer.on('mensagem:pedir', ouvinte)
      return () => ipcRenderer.removeListener('mensagem:pedir', ouvinte)
    },
    responder: (id: string, indice: number) =>
      ipcRenderer.invoke('mensagem:responder', id, indice)
  },
  exportar: {
    grade: (pedido: PedidoExportacao) => ipcRenderer.invoke('exportar:grade', pedido)
  },
  importar: {
    escolherArquivo: () => ipcRenderer.invoke('importar:escolherArquivo'),
    sql: (pedido: PedidoImportacao) => ipcRenderer.invoke('importar:sql', pedido),
    cancelar: (perfilId: string) => ipcRenderer.invoke('importar:cancelar', perfilId),
    aoProgresso: (ouvinte: (progresso: ProgressoImportacao) => void) => {
      const manipulador = (_evento: unknown, progresso: ProgressoImportacao): void =>
        ouvinte(progresso)
      ipcRenderer.on('importar:progresso', manipulador)
      return () => ipcRenderer.removeListener('importar:progresso', manipulador)
    },
    escolherArquivoCsv: () =>
      ipcRenderer.invoke('importar:escolherArquivoCsv'),
    previaCsv: (pedido: PedidoPreviaCsv) =>
      ipcRenderer.invoke('importar:previaCsv', pedido),
    csv: (pedido: PedidoImportarCsv) =>
      ipcRenderer.invoke('importar:csv', pedido),
    cancelarCsv: (perfilId: string) =>
      ipcRenderer.invoke('importar:cancelarCsv', perfilId),
    aoProgressoCsv: (ouvinte: (progresso: ProgressoImportacaoCsv) => void) => {
      const manipulador = (
        _evento: unknown,
        progresso: ProgressoImportacaoCsv
      ): void => ouvinte(progresso)
      ipcRenderer.on('importar:csv-progresso', manipulador)
      return () =>
        ipcRenderer.removeListener('importar:csv-progresso', manipulador)
    }
  },
  copiar: {
    banco: (pedido: PedidoCopiarBanco) => ipcRenderer.invoke('copiar:banco', pedido),
    cancelar: () => ipcRenderer.invoke('copiar:cancelar'),
    aoProgresso: (ouvinte: (progresso: ProgressoDump) => void) => {
      const manipulador = (_evento: unknown, progresso: ProgressoDump): void => ouvinte(progresso)
      ipcRenderer.on('copiar:progresso', manipulador)
      return () => ipcRenderer.removeListener('copiar:progresso', manipulador)
    }
  },
  dump: {
    banco: (pedido: PedidoDumpBanco) => ipcRenderer.invoke('dump:banco', pedido),
    insercoes: (pedido: PedidoInsertsResultado) =>
      ipcRenderer.invoke('dump:insercoes', pedido),
    cancelar: () => ipcRenderer.invoke('dump:cancelar'),
    aoProgresso: (ouvinte: (progresso: ProgressoDump) => void) => {
      const manipulador = (_evento: unknown, progresso: ProgressoDump): void => ouvinte(progresso)
      ipcRenderer.on('dump:progresso', manipulador)
      return () => ipcRenderer.removeListener('dump:progresso', manipulador)
    }
  },
  diagnostico: {
    banco: (pedido: PedidoDiagnosticoBanco) =>
      ipcRenderer.invoke('diagnostico:banco', pedido),
    manutencao: (pedido: PedidoManutencaoTabelas) =>
      ipcRenderer.invoke('diagnostico:manutencao', pedido),
    cancelar: () => ipcRenderer.invoke('diagnostico:cancelar'),
    aoProgresso: (ouvinte: (progresso: ProgressoDiagnostico) => void) => {
      const manipulador = (
        _evento: unknown,
        progresso: ProgressoDiagnostico
      ): void => ouvinte(progresso)
      ipcRenderer.on('diagnostico:progresso', manipulador)
      return () => ipcRenderer.removeListener('diagnostico:progresso', manipulador)
    }
  },
  flush: {
    estado: (conexaoId: string) =>
      ipcRenderer.invoke('flush:estado', conexaoId),
    executar: (pedido: PedidoFlushServidor) =>
      ipcRenderer.invoke('flush:executar', pedido),
    destravar: (conexaoId: string) =>
      ipcRenderer.invoke('flush:destravar', conexaoId),
    cancelar: () => ipcRenderer.invoke('flush:cancelar')
  },
  processos: {
    listar: (conexaoId: string) =>
      ipcRenderer.invoke('processos:listar', conexaoId),
    matar: (pedido: PedidoKillProcesso) =>
      ipcRenderer.invoke('processos:matar', pedido)
  },
  edicao: {
    estrutura: (perfilId: string, banco: string, tabela: string) =>
      ipcRenderer.invoke('edicao:estrutura', perfilId, banco, tabela),
    aplicar: (pedido: PedidoEdicao) => ipcRenderer.invoke('edicao:aplicar', pedido),
    previa: (pedido: PedidoEdicao) => ipcRenderer.invoke('edicao:previa', pedido),
    valorCelula: (
      perfilId: string,
      banco: string,
      tabela: string,
      coluna: string,
      chave: LinhaChave,
      prefixoHex?: string
    ) =>
      ipcRenderer.invoke('edicao:valorCelula', perfilId, banco, tabela, coluna, chave, prefixoHex)
  },
  historico: {
    listar: (perfilId: string) => ipcRenderer.invoke('historico:listar', perfilId),
    anexar: (perfilId: string, item: HistoricoOperacao) =>
      ipcRenderer.invoke('historico:anexar', perfilId, item),
    limpar: (perfilId: string) => ipcRenderer.invoke('historico:limpar', perfilId)
  },
  favoritos: {
    listar: () => ipcRenderer.invoke('favoritos:listar'),
    salvar: (entrada: EntradaFavorito) => ipcRenderer.invoke('favoritos:salvar', entrada),
    atualizarSql: (id: string, sql: string) =>
      ipcRenderer.invoke('favoritos:atualizarSql', id, sql),
    remover: (id: string) => ipcRenderer.invoke('favoritos:remover', id),
    pastas: () => ipcRenderer.invoke('favoritos:pastas'),
    salvarPasta: (entrada: EntradaPastaFavorito) =>
      ipcRenderer.invoke('favoritos:salvarPasta', entrada),
    removerPasta: (id: string) => ipcRenderer.invoke('favoritos:removerPasta', id),
    mover: (favoritoId: string, pastaId: string | null) =>
      ipcRenderer.invoke('favoritos:mover', favoritoId, pastaId)
  },
  app: {
    versao: ipcRenderer.sendSync('app:versao') as string,
    pronto: () => ipcRenderer.send('app:pronto'),
    zoom: (tamanhoInterface: number) => ipcRenderer.send('ui:zoom', tamanhoInterface),
    reiniciar: () => ipcRenderer.send('app:reiniciar')
  },
  backup: {
    exportar: (senha: string) => ipcRenderer.invoke('backup:exportar', senha),
    escolherArquivoRestaurar: () =>
      ipcRenderer.invoke('backup:escolherArquivoRestaurar'),
    importarArquivo: (caminho: string, senha: string) =>
      ipcRenderer.invoke('backup:importarArquivo', caminho, senha),
    escolherPasta: () => ipcRenderer.invoke('backup:escolherPasta'),
    automaticoObter: () => ipcRenderer.invoke('backup:automaticoObter'),
    automaticoDefinir: (parcial) =>
      ipcRenderer.invoke('backup:automaticoDefinir', parcial),
    automaticoExecutarAgora: () =>
      ipcRenderer.invoke('backup:automaticoExecutarAgora'),
    preRestauracoesObter: () =>
      ipcRenderer.invoke('backup:preRestauracoesObter'),
    preRestauracaoVoltar: () =>
      ipcRenderer.invoke('backup:preRestauracaoVoltar')
  },
  arquivo: {
    abrir: () => ipcRenderer.invoke('arquivo:abrir'),
    salvar: (pedido: PedidoSalvarArquivo) => ipcRenderer.invoke('arquivo:salvar', pedido)
  },
  areaTransferencia: {
    lerTexto: () => ipcRenderer.invoke('area:lerTexto'),
    escreverTexto: (texto: string) =>
      ipcRenderer.invoke('area:escreverTexto', texto)
  },
  abasConexao: {
    obter: (perfilId: string) => ipcRenderer.invoke('abasConexao:obter', perfilId),
    salvar: (perfilId: string, dados) =>
      ipcRenderer.invoke('abasConexao:salvar', perfilId, dados),
    limpar: (perfilId: string) => ipcRenderer.invoke('abasConexao:limpar', perfilId),
    resumo: () => ipcRenderer.invoke('abasConexao:resumo')
  },
  workspace: {
    salvar: (estado: WorkspaceSalvo) => ipcRenderer.send('workspace:salvar', estado),
    salvarAgora: (estado: WorkspaceSalvo) =>
      ipcRenderer.sendSync('workspace:salvarAgora', estado),
    carregar: () => ipcRenderer.invoke('workspace:carregar'),
    limpar: () => ipcRenderer.invoke('workspace:limpar')
  },
  idioma: {
    obter: () => ipcRenderer.invoke('idioma:obter'),
    definir: (idioma: string) => ipcRenderer.invoke('idioma:definir', idioma)
  },
  config: {
    obter: () => ipcRenderer.invoke('config:obter'),
    definir: (parcial: Partial<Preferencias>) => ipcRenderer.invoke('config:definir', parcial)
  },
  temas: {
    listar: () => ipcRenderer.invoke('temas:listar'),
    carregar: (caminho: string, nome?: string) => ipcRenderer.invoke('temas:carregar', caminho, nome),
    importarArquivo: () => ipcRenderer.invoke('temas:importarArquivo'),
    salvar: (tema: Tema) => ipcRenderer.invoke('temas:salvar', tema),
    remover: (id: string) => ipcRenderer.invoke('temas:remover', id)
  }
}

contextBridge.exposeInMainWorld('ohMySql', api)
