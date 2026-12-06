/** Traduções da interface. Inglês é o padrão; português fica como opção. */

export type Idioma = 'en' | 'pt-BR'

export const IDIOMAS: Array<{ id: Idioma; nome: string }> = [
  { id: 'en', nome: 'English' },
  { id: 'pt-BR', nome: 'Português (Brasil)' }
]

export const IDIOMA_PADRAO: Idioma = 'en'

const en = {
  'app.name': 'oh-my-SQL',
  'app.tagline': 'SQL client for MySQL and MariaDB',
  'app.newConnection': 'New connection',
  'app.openConnection': 'Open connection',
  'app.connections': 'Connections',

  'status.disconnected': 'Disconnected',
  'status.noDatabase': 'no database',
  'status.tabOne': '1 tab',
  'status.tabMany': '{n} tabs',
  'status.connOne': '1 connection',
  'status.connMany': '{n} connections',
  'status.thread': 'thread {n}',

  'menu.file': 'File',
  'menu.quit': 'Quit',
  'menu.edit': 'Edit',
  'menu.undo': 'Undo',
  'menu.redo': 'Redo',
  'menu.cut': 'Cut',
  'menu.copy': 'Copy',
  'menu.paste': 'Paste',
  'menu.selectAll': 'Select all',
  'menu.view': 'View',
  'menu.reload': 'Reload',
  'menu.devTools': 'Developer tools',
  'menu.zoomIn': 'Zoom in',
  'menu.zoomOut': 'Zoom out',
  'menu.resetZoom': 'Actual size',
  'menu.fullscreen': 'Toggle full screen',

  'initial.shortcutHint': 'to see saved connections',

  'conn.title': 'Connections',
  'conn.subtitle': 'Double-click opens the connection in a tab',
  'conn.search': 'Filter by name, server, user or database…',
  'conn.emptyNone': 'No saved connections yet.',
  'conn.emptyFilter': 'No connection matches the filter.',
  'conn.badgeOpen': 'open',
  'conn.connecting': 'Connecting…',
  'conn.closed': 'Connection closed',
  'conn.reconnect': 'Reconnect',
  'conn.edit': 'Edit connection',
  'conn.remove': 'Remove connection',
  'conn.navigate': 'navigate',
  'conn.open': 'open',
  'conn.new': 'New connection',

  'form.newTitle': 'New connection',
  'form.editTitle': 'Edit connection',
  'form.name': 'Connection name',
  'form.namePlaceholder': 'Production, Staging, Local…',
  'form.host': 'Host',
  'form.port': 'Port',
  'form.user': 'User',
  'form.password': 'Password',
  'form.passwordKeep': 'keep current',
  'form.database': 'Initial database (optional)',
  'form.ssl': 'SSL/TLS',
  'form.color': 'Color',
  'form.test': 'Test connection',
  'form.cancel': 'Cancel',
  'form.save': 'Save',
  'form.saving': 'Saving…',
  'form.connected': 'Connected · {version} · thread {n}',
  'form.errName': 'Enter a name for the connection.',
  'form.errHost': 'Enter the host.',
  'form.errUser': 'Enter the user.',
  'form.errPassword': 'Enter the password (leave empty only if the server does not require one).',

  'theme.title': 'Theme: {name} ({origin})',
  'theme.native': 'Built-in',
  'theme.imported': 'Imported',
  'theme.found': 'Found in VSCodium',
  'theme.importFile': 'Import .json/.vsix file',
  'theme.remove': 'Remove imported theme',

  'lang.title': 'Language',
  'settings.title': 'Settings',
  'settings.language': 'Language',
  'settings.appearance': 'Appearance',
  'settings.uiFont': 'Interface font',
  'settings.editorFont': 'SQL editor font',
  'settings.size': 'Size',
  'settings.uiSample': 'The quick brown fox jumps over the lazy dog.',
  'settings.editorSample': 'SELECT * FROM produtos WHERE id = 1;',
  'settings.workspace': 'Workspace',
  'settings.saveOnExit': 'Save workspace when closing',
  'settings.saveOnExitHint':
    'Saves open connections, the selected database and the tabs with their scripts.',
  'settings.restoreOnStart': 'Restore workspace on startup',
  'settings.restoreOnStartHint': 'Reconnects and recreates the tabs from the last session.',
  'settings.clearWorkspace': 'Saved workspace',
  'settings.clearWorkspaceHint':
    'Removes the saved workspace file. The current session is not affected.',
  'settings.clearWorkspaceAction': 'Discard',
  'settings.cleared': 'Saved workspace discarded.',
  'settings.close': 'Close',

  'sidebar.objects': 'Objects',
  'sidebar.empty': 'No connection open. Open a connection to browse databases and tables.',

  'tree.filter': 'Filter objects',
  'tree.none': 'No database found.',
  'tree.loading': 'Loading…',
  'tree.expand': 'Expand database',
  'tree.collapse': 'Collapse database',
  'tree.use': 'Use {database} in statements',
  'tree.data': 'double-click to view data',
  'tree.definition': 'double-click to view definition',
  'tree.refresh': 'Reload databases',
  'tree.group.tables': 'Tables',
  'tree.group.views': 'Views',
  'tree.group.procedures': 'Procedures',
  'tree.group.functions': 'Functions',
  'tree.group.triggers': 'Triggers',
  'tree.group.events': 'Events',

  'ctx.selectDatabase': 'Select database',
  'ctx.newQuery': 'New query',
  'ctx.refresh': 'Refresh',
  'ctx.create': 'Create',
  'ctx.createTable': 'Create table',
  'ctx.createView': 'Create view',
  'ctx.createProcedure': 'Create procedure',
  'ctx.createFunction': 'Create function',
  'ctx.createTrigger': 'Create trigger',
  'ctx.createEvent': 'Create event',
  'ctx.viewData': 'View data',
  'ctx.viewDefinition': 'View definition',
  'ctx.edit': 'Edit',
  'ctx.copyName': 'Copy name',

  'query.new': 'New query',
  'query.execute': 'Run',
  'query.runSelection': 'Run selection',
  'query.runStatement': 'Run statement',
  'query.runAll': 'Run script',
  'query.cancel': 'Cancel',
  'query.none': 'No query open in this connection.',
  'query.noneHint': 'Run the query to see the result.',
  'query.running': 'Running…',
  'query.error': 'Error',
  'query.autocomplete': 'Database used for editor autocomplete',
  'query.noDatabase': 'no database',
  'query.export': 'Export result as CSV',
  'query.resize': 'Drag to resize',
  'query.closeTab': 'Close tab (Ctrl+W)',
  'query.newTab': 'New query (Ctrl+T)',
  'query.name': 'Query {n}',
  'query.commandsNoRows': '{n} statements executed, no rows returned.',
  'query.truncated': 'Result limited to {n} rows.',
  'tab.closeConnection': 'Close connection',

  'grade.resizeColumn': 'Drag to resize, double-click to reset',
  'grade.noRows': 'Statement executed without returning rows.',
  'grade.rowOne': '1 row',
  'grade.rowMany': '{n} rows',
  'grade.colOne': '1 column',
  'grade.colMany': '{n} columns',
  'grade.affectedOne': '1 affected row',
  'grade.affectedMany': '{n} affected rows',
  'grade.truncated': 'Result limited to {n} rows.',

  'toast.csvSaved': 'CSV saved to {path}',
  'toast.nothingToCancel': 'Nothing to cancel.',
  'toast.themeImported': 'Theme "{name}" imported.',
  'toast.reconnectFailed': 'Connection updated, but did not reconnect: {error}',
  'toast.restoreFailed': 'Could not reconnect: {names}',

  'confirm.removeConnection': 'Remove connection "{name}"?',

  'csv.dialogTitle': 'Export result as CSV',
  'csv.filter': 'CSV',

  'error.sessionClosed': 'Connection is not open. Connect again.',
  'error.connectTimeout':
    'Connection timed out after {seconds}s. Check if the host is reachable (firewall/VPN).',
  'error.hostTimeout':
    'No response from {host}:{port}. Check firewall/VPN and whether the server is running.',
  'error.hostRefused':
    'Connection refused by {host}:{port}. Is the server accepting network connections?',
  'error.hostNotFound': 'Host {host} not found. Check the name or IP.',
  'error.noDefinition': 'No definition returned for {name}.',
  'error.definitionNotFound': 'Definition not found for {name}.'
} as const

export type ChaveI18n = keyof typeof en

const ptBR: Record<ChaveI18n, string> = {
  'app.name': 'oh-my-SQL',
  'app.tagline': 'Cliente SQL para MySQL e MariaDB',
  'app.newConnection': 'Nova conexão',
  'app.openConnection': 'Abrir conexão',
  'app.connections': 'Conexões',

  'status.disconnected': 'Desconectado',
  'status.noDatabase': 'sem banco',
  'status.tabOne': '1 aba',
  'status.tabMany': '{n} abas',
  'status.connOne': '1 conexão',
  'status.connMany': '{n} conexões',
  'status.thread': 'thread {n}',

  'menu.file': 'Arquivo',
  'menu.quit': 'Sair',
  'menu.edit': 'Editar',
  'menu.undo': 'Desfazer',
  'menu.redo': 'Refazer',
  'menu.cut': 'Recortar',
  'menu.copy': 'Copiar',
  'menu.paste': 'Colar',
  'menu.selectAll': 'Selecionar tudo',
  'menu.view': 'Exibir',
  'menu.reload': 'Recarregar',
  'menu.devTools': 'Ferramentas do desenvolvedor',
  'menu.zoomIn': 'Ampliar',
  'menu.zoomOut': 'Reduzir',
  'menu.resetZoom': 'Tamanho normal',
  'menu.fullscreen': 'Tela cheia',

  'initial.shortcutHint': 'para ver as conexões salvas',

  'conn.title': 'Conexões',
  'conn.subtitle': 'Duplo clique abre a conexão em uma aba',
  'conn.search': 'Filtrar por nome, servidor, usuário ou banco…',
  'conn.emptyNone': 'Nenhuma conexão salva ainda.',
  'conn.emptyFilter': 'Nenhuma conexão corresponde ao filtro.',
  'conn.badgeOpen': 'aberta',
  'conn.connecting': 'Conectando…',
  'conn.closed': 'Conexão fechada',
  'conn.reconnect': 'Reconectar',
  'conn.edit': 'Editar conexão',
  'conn.remove': 'Remover conexão',
  'conn.navigate': 'navegar',
  'conn.open': 'abrir',
  'conn.new': 'Nova conexão',

  'form.newTitle': 'Nova conexão',
  'form.editTitle': 'Editar conexão',
  'form.name': 'Nome da conexão',
  'form.namePlaceholder': 'Produção, Homologação, Local…',
  'form.host': 'Servidor',
  'form.port': 'Porta',
  'form.user': 'Usuário',
  'form.password': 'Senha',
  'form.passwordKeep': 'manter a atual',
  'form.database': 'Banco inicial (opcional)',
  'form.ssl': 'SSL/TLS',
  'form.color': 'Cor',
  'form.test': 'Testar conexão',
  'form.cancel': 'Cancelar',
  'form.save': 'Salvar',
  'form.saving': 'Salvando…',
  'form.connected': 'Conectado · {version} · thread {n}',
  'form.errName': 'Informe um nome para a conexão.',
  'form.errHost': 'Informe o servidor.',
  'form.errUser': 'Informe o usuário.',
  'form.errPassword': 'Informe a senha (deixe vazia apenas se o servidor não exigir).',

  'theme.title': 'Tema: {name} ({origin})',
  'theme.native': 'Nativos',
  'theme.imported': 'Importados',
  'theme.found': 'Encontrados no VSCodium',
  'theme.importFile': 'Importar arquivo .json/.vsix',
  'theme.remove': 'Remover tema importado',

  'lang.title': 'Idioma',
  'settings.title': 'Configurações',
  'settings.language': 'Idioma',
  'settings.appearance': 'Aparência',
  'settings.uiFont': 'Fonte da interface',
  'settings.editorFont': 'Fonte do editor SQL',
  'settings.size': 'Tamanho',
  'settings.uiSample': 'Um texto de exemplo para conferir a fonte escolhida.',
  'settings.editorSample': 'SELECT * FROM produtos WHERE id = 1;',
  'settings.workspace': 'Workspace',
  'settings.saveOnExit': 'Salvar workspace ao fechar',
  'settings.saveOnExitHint':
    'Grava conexões abertas, banco selecionado e abas com os scripts.',
  'settings.restoreOnStart': 'Restaurar workspace ao abrir',
  'settings.restoreOnStartHint': 'Reconecta e recria as abas da última sessão.',
  'settings.clearWorkspace': 'Workspace salvo',
  'settings.clearWorkspaceHint':
    'Remove o arquivo de workspace salvo. A sessão atual não é afetada.',
  'settings.clearWorkspaceAction': 'Descartar',
  'settings.cleared': 'Workspace salvo descartado.',
  'settings.close': 'Fechar',

  'sidebar.objects': 'Objetos',
  'sidebar.empty':
    'Nenhuma conexão aberta. Abra uma conexão para navegar pelas bases e tabelas.',

  'tree.filter': 'Filtrar objetos',
  'tree.none': 'Nenhum banco encontrado.',
  'tree.loading': 'Carregando…',
  'tree.expand': 'Expandir base',
  'tree.collapse': 'Recolher base',
  'tree.use': 'Usar {database} nas instruções',
  'tree.data': 'duplo clique para ver os dados',
  'tree.definition': 'duplo clique para ver a definição',
  'tree.refresh': 'Recarregar bancos',
  'tree.group.tables': 'Tabelas',
  'tree.group.views': 'Views',
  'tree.group.procedures': 'Procedimentos',
  'tree.group.functions': 'Funções',
  'tree.group.triggers': 'Triggers',
  'tree.group.events': 'Eventos',

  'ctx.selectDatabase': 'Selecionar banco',
  'ctx.newQuery': 'Nova consulta',
  'ctx.refresh': 'Atualizar',
  'ctx.create': 'Criar',
  'ctx.createTable': 'Criar tabela',
  'ctx.createView': 'Criar view',
  'ctx.createProcedure': 'Criar procedimento',
  'ctx.createFunction': 'Criar função',
  'ctx.createTrigger': 'Criar trigger',
  'ctx.createEvent': 'Criar evento',
  'ctx.viewData': 'Ver dados',
  'ctx.viewDefinition': 'Ver definição',
  'ctx.edit': 'Editar',
  'ctx.copyName': 'Copiar nome',

  'query.new': 'Nova consulta',
  'query.execute': 'Executar',
  'query.runSelection': 'Executar seleção',
  'query.runStatement': 'Executar instrução',
  'query.runAll': 'Executar script',
  'query.cancel': 'Cancelar',
  'query.none': 'Nenhuma consulta aberta nesta conexão.',
  'query.noneHint': 'Execute a consulta para ver o resultado.',
  'query.running': 'Executando…',
  'query.error': 'Erro',
  'query.autocomplete': 'Base usada para o autocomplete do editor',
  'query.noDatabase': 'sem base',
  'query.export': 'Exportar resultado como CSV',
  'query.resize': 'Arraste para redimensionar',
  'query.closeTab': 'Fechar aba (Ctrl+W)',
  'query.newTab': 'Nova consulta (Ctrl+T)',
  'query.name': 'Consulta {n}',
  'query.commandsNoRows': '{n} instruções executadas, sem linhas de retorno.',
  'query.truncated': 'Resultado limitado a {n} linhas.',
  'tab.closeConnection': 'Fechar conexão',

  'grade.resizeColumn': 'Arraste para redimensionar; duplo clique para restaurar',
  'grade.noRows': 'Instrução executada sem retorno de linhas.',
  'grade.rowOne': '1 linha',
  'grade.rowMany': '{n} linhas',
  'grade.colOne': '1 coluna',
  'grade.colMany': '{n} colunas',
  'grade.affectedOne': '1 linha afetada',
  'grade.affectedMany': '{n} linhas afetadas',
  'grade.truncated': 'Resultado limitado a {n} linhas.',

  'toast.csvSaved': 'CSV salvo em {path}',
  'toast.nothingToCancel': 'Nada para cancelar.',
  'toast.themeImported': 'Tema "{name}" importado.',
  'toast.reconnectFailed': 'Conexão atualizada, mas não reconectou: {error}',
  'toast.restoreFailed': 'Não foi possível reconectar: {names}',

  'confirm.removeConnection': 'Remover a conexão "{name}"?',

  'csv.dialogTitle': 'Exportar resultado como CSV',
  'csv.filter': 'CSV',

  'error.sessionClosed': 'Conexão não está aberta. Conecte-se novamente.',
  'error.connectTimeout':
    'Tempo esgotado ao conectar ({seconds}s). Verifique se o host está acessível (firewall/VPN).',
  'error.hostTimeout':
    'Sem resposta de {host}:{port}. Verifique firewall/VPN e se o servidor está rodando.',
  'error.hostRefused':
    'Conexão recusada por {host}:{port}. O servidor está aceitando conexões de rede?',
  'error.hostNotFound': 'Host {host} não encontrado. Verifique o nome ou IP.',
  'error.noDefinition': 'Nenhuma definição retornada para {name}.',
  'error.definitionNotFound': 'Definição não encontrada para {name}.'
}

export const DICIONARIOS: Record<Idioma, Record<ChaveI18n, string>> = {
  en,
  'pt-BR': ptBR
}

export type ParametrosTraducao = Record<string, string | number>

export function traduzir(idioma: Idioma, chave: ChaveI18n, parametros?: ParametrosTraducao): string {
  const dicionario = DICIONARIOS[idioma] ?? DICIONARIOS[IDIOMA_PADRAO]
  const texto = dicionario[chave] ?? DICIONARIOS[IDIOMA_PADRAO][chave] ?? chave

  if (!parametros) return texto

  return texto.replace(/\{(\w+)\}/g, (original, nome: string) =>
    parametros[nome] === undefined ? original : String(parametros[nome])
  )
}

export function normalizarIdioma(valor: string | null | undefined): Idioma {
  return valor === 'pt-BR' || valor === 'pt' ? 'pt-BR' : 'en'
}
