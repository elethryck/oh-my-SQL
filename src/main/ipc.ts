import { app, clipboard, ipcMain } from 'electron'
import { abrirDialogoNativo } from './dialogo-nativo-electron'
import {
  caminhoExisteSeletor,
  criarPastaSeletor,
  resolverCaminhoSeletor,
  listarDiretorioSeletor
} from './seletor-arquivo'
import * as perfis from './perfis'
import * as sessoes from './db/sessoes'
import * as metadados from './db/metadados'
import * as edicao from './db/edicao'
import * as designer from './db/designer'
import * as usuarios from './db/usuarios'
import * as diagnostico from './db/diagnostico'
import * as flush from './db/flush'
import * as processos from './db/processos'
import { cancelarDump, exportarBanco } from './dump/banco'
import { lembrarPasta, pastaInicial } from './pastas'
import { cancelarCopia, copiarBanco } from './dump/copiar'
import { analisarInicioDoArquivo, cancelarImportacao, importarSql } from './importar/sql'
import {
  cancelarImportacaoCsv,
  importarCsv,
  preverCsv
} from './importar/csv'
import { exportarInserts } from './exportar/insercoes'
import * as consulta from './db/consulta'
import * as debug from './db/debug'
import * as arquivo from './arquivo'
import * as backup from './backup'
import {
  reiniciarAplicacao,
  saveWorkspaceSuprimido
} from './reinicio'
import {
  definirConfigBackupAutomatico,
  executarBackupAutomatico,
  obterConfigBackupAutomatico
} from './backup-automatico'
import { escolherPastaDialogo } from './dialogo-nativo-electron'
import { exportarGrade } from './exportar/grade'
import * as temas from './temas/repositorio'
import * as favoritos from './favoritos'
import * as atualizacoes from './atualizacoes'
import { lerNovidades } from './novidades'
import { anexarHistorico, limparHistorico, listarHistorico } from './historico'
import { definirIdioma, definirPreferencias, idiomaAtual, preferencias } from './config'
import {
  carregarWorkspace,
  gravarWorkspaceAgora,
  limparWorkspace,
  salvarWorkspace
} from './workspace'
import {
  limparAbasConexao,
  obterAbasConexao,
  resumoAbasConexao,
  salvarAbasConexao
} from './abas-conexao'
import { montarMenu } from './menu'
import { traduzir, type Idioma } from '../shared/i18n'
import type { Tema } from '../shared/temas'
import { stat } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import type {
  ArquivoImportacao,
  EntradaFavorito,
  EntradaPastaConexao,
  EntradaPastaFavorito,
  PedidoConsulta,
  PedidoTrace,
  PedidoInicioDebug,
  AcaoDebug,
  BreakpointDebug,
  PedidoSalvarArquivo,
  PedidoCopiarBanco,
  PedidoDumpBanco,
  PedidoDiagnosticoBanco,
  PedidoManutencaoTabelas,
  PedidoFlushServidor,
  PedidoKillProcesso,
  PedidoEdicao,
  ArquivoCsv,
  PedidoImportacao,
  PedidoImportarCsv,
  PedidoPreviaCsv,
  PedidoInsertsResultado,
  PedidoExportacao,
  Perfil,
  Resposta,
  SessaoInfo,
  Preferencias,
  TipoObjeto,
  WorkspaceSalvo,
  AbasConexaoSalvas,
  DefinirConfigBackupAutomatico,
  SalvarUsuarioBancoPedido
} from '../shared/tipos'

/** Executa o handler e transforma exceções em resposta de erro legível pela UI. */
async function responder<T>(acao: () => Promise<T> | T): Promise<Resposta<T>> {
  try {
    return { ok: true, dados: await acao() }
  } catch (erro) {
    return { ok: false, erro: erro instanceof Error ? erro.message : String(erro) }
  }
}

async function exigirSenha(perfil: Perfil): Promise<Perfil> {
  // Perfis recém-editados chegam com senha/chave; perfis salvos são relidos do
  // cofre. O formulário pode desligar o SSH com sshAtivo: false.
  return perfis.completarSegredos(perfil)
}

export function registrarIpc(): void {
  ipcMain.handle('seletorArquivo:listar', (_evento, diretorio: string) =>
    responder(() => listarDiretorioSeletor(diretorio))
  )
  ipcMain.handle('seletorArquivo:existe', (_evento, caminho: string) =>
    responder(() => caminhoExisteSeletor(caminho))
  )
  ipcMain.handle(
    'seletorArquivo:resolver',
    (_evento, caminho: string, diretorio: string) =>
      responder(() => resolverCaminhoSeletor(caminho, diretorio))
  )
  ipcMain.handle(
    'seletorArquivo:criarPasta',
    (_evento, diretorio: string, nome: string) =>
      responder(() => criarPastaSeletor(diretorio, nome))
  )

  ipcMain.handle('perfis:listar', () => responder(() => perfis.listarPublicos()))

  ipcMain.handle('perfis:salvar', (_evento, perfil: Perfil) =>
    responder(() => perfis.salvar(perfil))
  )

  ipcMain.handle('perfis:duplicar', (_evento, id: string) =>
    responder(() => perfis.duplicar(id))
  )

  ipcMain.handle('perfis:remover', (_evento, id: string) =>
    responder(async () => {
      await sessoes.fechar(id)
      await limparAbasConexao(id)
      perfis.remover(id)
    })
  )

  ipcMain.handle('perfis:pastas', () => responder(() => perfis.listarPastas()))

  ipcMain.handle('perfis:salvarPasta', (_evento, entrada: EntradaPastaConexao) =>
    responder(() => perfis.salvarPasta(entrada))
  )

  ipcMain.handle('perfis:removerPasta', (_evento, id: string) =>
    responder(() => perfis.removerPasta(id))
  )

  ipcMain.handle(
    'perfis:mover',
    (_evento, id: string, pastaId: string | null) =>
      responder(() => perfis.mover(id, pastaId))
  )

  ipcMain.handle('conexoes:testar', (_evento, perfil: Perfil) =>
    responder(async () => {
      const alvo = await exigirSenha(perfil)
      const info = await sessoes.abrir({ ...alvo, id: `teste:${alvo.id}` }, undefined, {
        expor: false
      })
      await sessoes.fechar(`teste:${alvo.id}`)
      return info
    })
  )

  ipcMain.handle('conexoes:escolherPem', () =>
    responder<{ caminho: string; nome: string } | null>(async () => {
      const { canceled, filePaths } = await abrirDialogoNativo({
        title: 'TLS (PEM)',
        defaultPath: pastaInicial('tls'),
        properties: ['openFile'],
        filters: [
          { name: 'PEM', extensions: ['pem', 'crt', 'cer', 'key', 'txt'] },
          { name: 'Todos', extensions: ['*'] }
        ]
      })
      if (canceled || filePaths.length === 0) return null
      const caminho = filePaths[0]
      lembrarPasta('tls', caminho)
      return { caminho, nome: basename(caminho) }
    })
  )

  ipcMain.handle('conexoes:diagnosticoTls', (_evento, perfil: Perfil) =>
    responder(async () => {
      const alvo = await exigirSenha(perfil)
      const id = `tls:${alvo.id}:${randomUUID()}`
      const sessaoInfo = await sessoes.abrir(
        { ...alvo, id },
        undefined,
        { expor: false }
      )
      try {
        const conexao = sessoes.obter(id).conexao
        const [linhas] = await conexao.query("SHOW STATUS LIKE 'Ssl_%'")
        const status = new Map(
          (linhas as Array<{ Variable_name?: string; Value?: string }>).map(
            (linha) => [
              String(linha.Variable_name ?? ''),
              String(linha.Value ?? '')
            ]
          )
        )
        const versao = status.get('Ssl_version') || null
        const cifra = status.get('Ssl_cipher') || null

        const socket = (
          conexao as unknown as {
            connection?: {
              stream?: { getPeerCertificate?: () => Record<string, unknown> }
            }
          }
        ).connection?.stream
        let certificado: Record<string, unknown> | null = null
        try {
          certificado =
            typeof socket?.getPeerCertificate === 'function'
              ? socket.getPeerCertificate()
              : null
        } catch {
          certificado = null
        }

        const texto = (valor: unknown): string | null => {
          if (!valor || typeof valor !== 'object') return null
          const partes = Object.entries(valor as Record<string, unknown>)
            .filter(([, item]) => item !== undefined && item !== null && item !== '')
            .map(([chave, item]) => `${chave}=${String(item)}`)
          return partes.length > 0 ? partes.join(', ') : null
        }

        return {
          modo: alvo.tls?.modo ?? (alvo.ssl ? 'exigir' : 'desligado'),
          versao,
          cifra,
          sujeito: texto(certificado?.subject),
          emissor: texto(certificado?.issuer),
          validoAte: (certificado?.valid_to as string | undefined) ?? null,
          aviso: versao ? undefined : traduzir(idiomaAtual(), 'tls.noTls')
        }
      } finally {
        await sessoes.fechar(id).catch(() => undefined)
        void sessaoInfo
      }
    })
  )

  ipcMain.handle('conexoes:bancos', (_evento, perfil: Perfil) =>
    responder(async () => {
      const alvo = await exigirSenha(perfil)
      const id = `bancos:${alvo.id}:${randomUUID()}`

      await sessoes.abrir({ ...alvo, id, base: undefined }, undefined, {
        expor: false
      })
      try {
        const bancos = await metadados.listarBancos(id)
        return bancos.sort((a, b) => a.localeCompare(b))
      } finally {
        await sessoes.fechar(id)
      }
    })
  )

  ipcMain.handle(
    'conexoes:abrir',
    (_evento, perfil: Perfil, conexaoId?: string) =>
      responder<SessaoInfo>(async () => {
        // Senha digitada para uma conexão sem senha salva: fica só na memória.
        if (perfil.senha !== undefined) perfis.guardarSenhaSessao(perfil.id, perfil.senha)
        return sessoes.abrir(await exigirSenha(perfil), conexaoId)
      })
  )

  ipcMain.handle('conexoes:fechar', (_evento, perfilId: string) =>
    responder(() => sessoes.fechar(perfilId))
  )

  ipcMain.handle('conexoes:ativas', () => responder(() => sessoes.ativas()))

  ipcMain.handle('schema:bancos', (_evento, perfilId: string) =>
    responder(() => metadados.listarBancos(perfilId))
  )

  ipcMain.handle('schema:criarBanco', (_evento, perfilId: string, nome: string) =>
    responder(() => metadados.criarBanco(perfilId, nome))
  )

  ipcMain.handle('usuarios:listar', (_evento, perfilId: string) =>
    responder(() => usuarios.listar(perfilId))
  )

  ipcMain.handle(
    'usuarios:detalhes',
    (_evento, perfilId: string, usuario: string, host: string) =>
      responder(() => usuarios.detalhes(perfilId, usuario, host))
  )

  ipcMain.handle(
    'usuarios:salvar',
    (_evento, perfilId: string, pedido: SalvarUsuarioBancoPedido) =>
      responder(() => usuarios.salvar(perfilId, pedido))
  )

  ipcMain.handle(
    'usuarios:remover',
    (_evento, perfilId: string, usuario: string, host: string) =>
      responder(() => usuarios.remover(perfilId, usuario, host))
  )

  ipcMain.handle('designer:estrutura', (_evento, perfilId: string, banco: string, tabela: string) =>
    responder(() => designer.estruturaTabela(perfilId, banco, tabela))
  )

  ipcMain.handle(
    'schema:objetos',
    (_evento, perfilId: string, banco: string, forcar?: boolean) =>
      responder(() => metadados.listarObjetos(perfilId, banco, forcar === true))
  )

  ipcMain.handle('schema:prefetch', (_evento, perfilId: string, bancos: string[]) => {
    void metadados.prefetcharObjetos(
      perfilId,
      Array.isArray(bancos) ? bancos : []
    )
    return { ok: true, dados: true }
  })

  ipcMain.handle('schema:colunas', (_evento, perfilId: string, banco: string, tabela: string) =>
    responder(() => metadados.listarColunas(perfilId, banco, tabela))
  )

  ipcMain.handle(
    'schema:complementos',
    (_evento, perfilId: string, banco: string, forcar = false) =>
      responder(() => metadados.listarComplementos(perfilId, banco, forcar))
  )

  ipcMain.handle(
    'schema:parametrosRotinas',
    (_evento, perfilId: string, banco: string) =>
      responder(() => metadados.listarParametrosRotinas(perfilId, banco))
  )

  ipcMain.handle('schema:eventScheduler', (_evento, perfilId: string) =>
    responder(() => metadados.estadoEventScheduler(perfilId))
  )

  ipcMain.handle(
    'schema:rotina',
    (_evento, perfilId: string, banco: string, nome: string) =>
      responder(() => metadados.localizarRotina(perfilId, banco, nome))
  )

  ipcMain.handle(
    'schema:contagens',
    (_evento, perfilId: string, banco: string, forcar = false) =>
      responder(() => metadados.contagensTabelas(perfilId, banco, forcar))
  )

  ipcMain.handle('schema:invalidar', (_evento, perfilId: string) =>
    responder(() => {
      metadados.invalidarObjetos(perfilId)
      return null
    })
  )

  ipcMain.handle('schema:completacao', (_evento, perfilId: string, banco: string) =>
    responder(() => metadados.listarEsquemaCompleto(perfilId, banco))
  )

  ipcMain.handle('schema:detalhes', (_evento, perfilId: string, banco: string, tabela: string) =>
    responder(() => metadados.detalhesTabela(perfilId, banco, tabela))
  )

  ipcMain.handle(
    'schema:definicao',
    (_evento, perfilId: string, banco: string, tipo: TipoObjeto, nome: string) =>
      responder(() => metadados.obterDefinicao(perfilId, banco, tipo, nome))
  )

  ipcMain.handle('debug:preparar', (_evento, perfilId: string) =>
    responder(() => debug.prepararAmbienteDebug(perfilId))
  )

  ipcMain.handle(
    'debug:converterTrigger',
    (_evento, perfilId: string, banco: string, rotina: string) =>
      responder(() => debug.converterTriggerDebug(perfilId, banco, rotina))
  )

  ipcMain.handle(
    'debug:lerLinhaTrigger',
    (
      _evento,
      perfilId: string,
      banco: string,
      tabela: string,
      where: string,
      sets: Array<{ coluna: string; expressao: string }>
    ) =>
      responder(() =>
        debug.lerLinhaTriggerDml(perfilId, banco, tabela, where, sets)
      )
  )

  ipcMain.handle('debug:executar', (_evento, pedido: PedidoTrace) =>
    responder(() => debug.executarTrace(pedido))
  )

  ipcMain.handle('debug:iniciar', (_evento, pedido: PedidoInicioDebug) =>
    responder(() => debug.iniciarTraceInterativo(pedido))
  )

  ipcMain.handle(
    'debug:estado',
    (_evento, sessaoId: string, depoisDe = 0) =>
      responder(() => debug.estadoTrace(sessaoId, depoisDe))
  )

  ipcMain.handle(
    'debug:comando',
    (
      _evento,
      sessaoId: string,
      acao: AcaoDebug,
      linha?: number,
      modulo?: string,
      ocorrencia?: number
    ) => responder(() => debug.comandoTrace(sessaoId, acao, linha, modulo, ocorrencia))
  )

  ipcMain.handle(
    'debug:breakpoints',
    (_evento, sessaoId: string, breakpoints: BreakpointDebug[]) =>
      responder(() => debug.atualizarBreakpoints(sessaoId, breakpoints))
  )

  ipcMain.handle(
    'debug:blackbox',
    (_evento, sessaoId: string, padroes: string[]) =>
      responder(() => debug.atualizarBlackbox(sessaoId, padroes))
  )

  ipcMain.handle(
    'debug:avaliar',
    (_evento, sessaoId: string, expressao: string) =>
      responder(() => debug.avaliarExpressao(sessaoId, expressao))
  )

  ipcMain.handle(
    'debug:editar',
    (_evento, sessaoId: string, nome: string, expressao: string) =>
      responder(() => debug.editarVariavel(sessaoId, nome, expressao))
  )

  ipcMain.handle(
    'debug:dado',
    (
      _evento,
      sessaoId: string,
      modulo: string,
      variavel: string,
      ativo: boolean
    ) =>
      responder(() =>
        debug.observarVariavel(sessaoId, modulo, variavel, ativo)
      )
  )

  ipcMain.handle(
    'debug:leituraNaoConfirmada',
    (_evento, perfilId: string, ativo: boolean) =>
      responder(() => sessoes.definirLeituraNaoConfirmada(perfilId, ativo))
  )

  ipcMain.handle(
    'debug:restaurar',
    (
      _evento,
      perfilId: string,
      banco: string,
      rotina: string,
      tipo?: 'procedimento' | 'funcao' | 'trigger' | 'evento'
    ) =>
      responder(() =>
        debug.restaurarRotinaManual(perfilId, banco, rotina, tipo)
      )
  )

  ipcMain.handle('debug:encerrar', (_evento, sessaoId: string) =>
    responder(() => debug.encerrarTrace(sessaoId))
  )

  ipcMain.handle('consulta:executar', (evento, pedido: PedidoConsulta) =>
    responder(() =>
      consulta.executar(pedido.perfilId, pedido.sql, {
        limite: pedido.limite,
        banco: pedido.banco,
        abaId: pedido.abaId,
        execucaoId: pedido.execucaoId,
        aoProgressoLote: (progresso) => {
          if (!evento.sender.isDestroyed()) {
            evento.sender.send('consulta:lote-progresso', progresso)
          }
        }
      })
    )
  )

  ipcMain.handle('consulta:executarScriptSeguro', (evento, pedido: PedidoConsulta) =>
    responder(() =>
      consulta.executarScriptSeguro(pedido.perfilId, pedido.sql, {
        limite: pedido.limite,
        banco: pedido.banco,
        abaId: pedido.abaId,
        execucaoId: pedido.execucaoId,
        aoProgressoLote: (progresso) => {
          if (!evento.sender.isDestroyed()) {
            evento.sender.send('consulta:lote-progresso', progresso)
          }
        }
      })
    )
  )

  ipcMain.handle(
    'consulta:cancelar',
    (_evento, conexaoId: string, abaId?: string) =>
      responder(() =>
        abaId ? sessoes.cancelarAba(conexaoId, abaId) : sessoes.cancelar(conexaoId)
      )
  )

  ipcMain.handle('consulta:fecharAba', (_evento, conexaoId: string, abaId: string) =>
    responder(() => sessoes.fecharConexaoAba(conexaoId, abaId))
  )

  ipcMain.handle('backup:exportar', (_evento, senha: string) =>
    responder(() => backup.exportar(senha))
  )

  ipcMain.handle('backup:escolherPasta', () =>
    responder(async () => {
      const resultado = await escolherPastaDialogo({
        title: traduzir(idiomaAtual(), 'filePicker.selectFolder'),
        defaultPath: pastaInicial('backup')
      })
      return resultado.canceled ? null : resultado.caminho
    })
  )

  ipcMain.handle('backup:automaticoObter', () =>
    responder(() => obterConfigBackupAutomatico())
  )

  ipcMain.handle(
    'backup:automaticoDefinir',
    (_evento, parcial: DefinirConfigBackupAutomatico) =>
      responder(() => definirConfigBackupAutomatico(parcial ?? {}))
  )

  ipcMain.handle('backup:automaticoExecutarAgora', () =>
    responder(async () => {
      const caminho = await executarBackupAutomatico()
      return { caminho }
    })
  )

  ipcMain.handle('backup:escolherArquivoRestaurar', () =>
    responder(() => backup.escolherArquivoRestaurar())
  )

  ipcMain.handle('backup:preRestauracoesObter', () =>
    responder(() => backup.listarPreRestauracoes())
  )

  ipcMain.handle('backup:preRestauracaoVoltar', () =>
    responder(() => backup.voltarPreRestauracao())
  )

  ipcMain.handle(
    'backup:importarArquivo',
    (_evento, caminho: string, senha: string) =>
      responder(() => backup.importarDeArquivo(caminho, senha))
  )

  // Versão única: o Electron lê `package.json`; o renderer não mantém cópia.
  ipcMain.on('app:versao', (evento) => {
    evento.returnValue = app.getVersion()
  })

  ipcMain.on('app:reiniciar', () => {
    reiniciarAplicacao()
  })

  ipcMain.handle('arquivo:abrir', () => responder(() => arquivo.abrirArquivo()))

  ipcMain.handle('area:lerTexto', () => clipboard.readText())
  // Escrita no processo principal: funciona mesmo com a janela de debug em
  // segundo plano (navigator.clipboard exige foco na janela).
  ipcMain.handle('area:escreverTexto', (_evento, texto: string) => {
    clipboard.writeText(typeof texto === 'string' ? texto : '')
    return true
  })

  ipcMain.handle('arquivo:salvar', (_evento, pedido: PedidoSalvarArquivo) =>
    responder(() => arquivo.salvarArquivo(pedido))
  )

  ipcMain.handle('exportar:grade', (_evento, pedido: PedidoExportacao) =>
    responder(() => exportarGrade(pedido))
  )

  ipcMain.handle('dump:banco', (evento, pedido: PedidoDumpBanco) =>
    responder(() =>
      exportarBanco(pedido, (progresso) => {
        if (!evento.sender.isDestroyed()) evento.sender.send('dump:progresso', progresso)
      })
    )
  )

  ipcMain.handle('dump:insercoes', (_evento, pedido: PedidoInsertsResultado) =>
    responder(() => exportarInserts(pedido))
  )

  ipcMain.handle('dump:cancelar', () => responder(async () => cancelarDump()))

  ipcMain.handle('copiar:banco', (evento, pedido: PedidoCopiarBanco) =>
    responder(() =>
      copiarBanco(pedido, (progresso) => {
        if (!evento.sender.isDestroyed()) evento.sender.send('copiar:progresso', progresso)
      })
    )
  )

  ipcMain.handle('copiar:cancelar', () => responder(async () => cancelarCopia()))

  ipcMain.handle(
    'diagnostico:banco',
    (evento, pedido: PedidoDiagnosticoBanco) =>
      responder(() =>
        diagnostico.diagnosticarBanco(pedido, (progresso) => {
          if (!evento.sender.isDestroyed()) {
            evento.sender.send('diagnostico:progresso', progresso)
          }
        })
      )
  )

  ipcMain.handle(
    'diagnostico:manutencao',
    (evento, pedido: PedidoManutencaoTabelas) =>
      responder(() =>
        diagnostico.executarManutencaoTabelas(pedido, (progresso) => {
          if (!evento.sender.isDestroyed()) {
            evento.sender.send('diagnostico:progresso', progresso)
          }
        })
      )
  )

  ipcMain.handle('diagnostico:cancelar', () =>
    responder(async () => diagnostico.cancelarDiagnostico())
  )

  ipcMain.handle('flush:estado', (_evento, conexaoId: string) =>
    responder(() => flush.estadoFlush(conexaoId))
  )

  ipcMain.handle(
    'flush:executar',
    (_evento, pedido: PedidoFlushServidor) =>
      responder(() => flush.executarFlush(pedido))
  )

  ipcMain.handle('flush:destravar', (_evento, conexaoId: string) =>
    responder(() => flush.destravarFlush(conexaoId))
  )

  ipcMain.handle('flush:cancelar', () =>
    responder(async () => flush.cancelarFlush())
  )

  ipcMain.handle('processos:listar', (_evento, conexaoId: string) =>
    responder(() => processos.listarProcessos(conexaoId))
  )

  ipcMain.handle(
    'processos:matar',
    (_evento, pedido: PedidoKillProcesso) =>
      responder(() => processos.matarProcesso(pedido))
  )

  ipcMain.handle('importar:escolherArquivo', () =>
    responder<ArquivoImportacao | null>(async () => {
      const { canceled, filePaths } = await abrirDialogoNativo({
        title: 'Import SQL',
        defaultPath: pastaInicial('importarSql'),
        properties: ['openFile'],
        filters: [{ name: 'SQL', extensions: ['sql', 'txt'] }]
      })

      if (canceled || filePaths.length === 0) return null

      const caminho = filePaths[0]
      lembrarPasta('importarSql', caminho)
      const informacao = await stat(caminho)
      const analise = await analisarInicioDoArquivo(caminho).catch(() => undefined)
      return {
        caminho,
        nome: basename(caminho),
        tamanho: informacao.size,
        modificadoEm: informacao.mtime.toISOString(),
        analise
      }
    })
  )

  ipcMain.handle('importar:sql', (evento, pedido: PedidoImportacao) =>
    responder(() =>
      importarSql(pedido, (progresso) => {
        if (!evento.sender.isDestroyed()) evento.sender.send('importar:progresso', progresso)
      })
    )
  )

  ipcMain.handle('importar:cancelar', (_evento, conexaoId: string) =>
    responder(async () => {
      cancelarImportacao()
      await sessoes.cancelar(conexaoId)
    })
  )

  ipcMain.handle('importar:escolherArquivoCsv', () =>
    responder<ArquivoCsv | null>(async () => {
      const { canceled, filePaths } = await abrirDialogoNativo({
        title: 'Import CSV',
        defaultPath: pastaInicial('importarCsv'),
        properties: ['openFile'],
        filters: [
          { name: 'CSV/TSV', extensions: ['csv', 'tsv', 'txt'] },
          { name: 'Todos', extensions: ['*'] }
        ]
      })

      if (canceled || filePaths.length === 0) return null

      const caminho = filePaths[0]
      lembrarPasta('importarCsv', caminho)
      const informacao = await stat(caminho)
      return { caminho, nome: basename(caminho), tamanho: informacao.size }
    })
  )

  ipcMain.handle('importar:previaCsv', (_evento, pedido: PedidoPreviaCsv) =>
    responder(() => preverCsv(pedido))
  )

  ipcMain.handle('importar:csv', (evento, pedido: PedidoImportarCsv) =>
    responder(() =>
      importarCsv(pedido, (progresso) => {
        if (!evento.sender.isDestroyed()) {
          evento.sender.send('importar:csv-progresso', progresso)
        }
      })
    )
  )

  ipcMain.handle('importar:cancelarCsv', (_evento, perfilId: string) =>
    responder(async () => {
      cancelarImportacaoCsv()
      // A KILL já é feita na conexão dedicada; o retorno é só confirmação.
      void perfilId
      return true
    })
  )

  ipcMain.handle('edicao:estrutura', (_evento, perfilId: string, banco: string, tabela: string) =>
    responder(() => edicao.estrutura(perfilId, banco, tabela))
  )

  ipcMain.handle('edicao:aplicar', (_evento, pedido: PedidoEdicao) =>
    responder(() => edicao.aplicar(pedido))
  )

  ipcMain.handle(
    'edicao:valorCelula',
    (
      _evento,
      perfilId: string,
      banco: string,
      tabela: string,
      coluna: string,
      chave: import('../shared/tipos').LinhaChave,
      prefixoHex?: string
    ) =>
      responder(() =>
        edicao.valorCelulaGrande(perfilId, banco, tabela, coluna, chave, prefixoHex)
      )
  )

  ipcMain.handle('edicao:previa', (_evento, pedido: PedidoEdicao) =>
    responder(() => edicao.previa(pedido))
  )

  ipcMain.handle('temas:listar', () => responder(() => temas.listarDisponiveis()))

  ipcMain.handle('temas:carregar', (_evento, caminho: string, nome?: string) =>
    responder(() => temas.importarDeArquivo(caminho, nome))
  )

  ipcMain.handle('temas:importarArquivo', () => responder(() => temas.importarComDialogo()))

  ipcMain.handle('temas:remover', (_evento, id: string) =>
    responder(() => temas.removerImportado(id))
  )

  ipcMain.handle('temas:salvar', (_evento, tema: Tema) =>
    responder(() => temas.salvarPersonalizado(tema))
  )

  ipcMain.handle('favoritos:listar', () => responder(() => favoritos.listar()))

  ipcMain.handle('favoritos:salvar', (_evento, entrada: EntradaFavorito) =>
    responder(() => favoritos.salvar(entrada))
  )

  ipcMain.handle('favoritos:atualizarSql', (_evento, id: string, sql: string) =>
    responder(() => favoritos.atualizarSql(id, sql))
  )

  ipcMain.handle('favoritos:pastas', () => responder(() => favoritos.listarPastas()))

  ipcMain.handle('favoritos:salvarPasta', (_evento, entrada: EntradaPastaFavorito) =>
    responder(() => favoritos.salvarPasta(entrada))
  )

  ipcMain.handle('favoritos:removerPasta', (_evento, id: string) =>
    responder(() => favoritos.removerPasta(id))
  )

  ipcMain.handle('favoritos:mover', (_evento, favoritoId: string, pastaId: string | null) =>
    responder(() => favoritos.mover(favoritoId, pastaId))
  )

  ipcMain.handle('favoritos:remover', (_evento, id: string) =>
    responder(() => favoritos.remover(id))
  )

  ipcMain.on('workspace:salvar', (_evento, estado: WorkspaceSalvo) => {
    if (saveWorkspaceSuprimido()) return
    salvarWorkspace(estado)
  })

  // Usado no beforeunload: grava de forma síncrona para não perder a última
  // conexão/aba ativa se a janela fechar antes do debounce.
  ipcMain.on('workspace:salvarAgora', (evento, estado: WorkspaceSalvo) => {
    if (!saveWorkspaceSuprimido()) gravarWorkspaceAgora(estado)
    evento.returnValue = true
  })

  ipcMain.handle('workspace:carregar', () => responder(() => carregarWorkspace()))

  ipcMain.handle('workspace:limpar', () => responder(() => limparWorkspace()))

  ipcMain.handle('abasConexao:obter', (_evento, perfilId: string) =>
    responder(() => obterAbasConexao(perfilId))
  )

  ipcMain.handle(
    'abasConexao:salvar',
    (_evento, perfilId: string, dados: Omit<AbasConexaoSalvas, 'salvoEm'>) =>
      responder(() => salvarAbasConexao(perfilId, dados))
  )

  ipcMain.handle('abasConexao:limpar', (_evento, perfilId: string) =>
    responder(() => limparAbasConexao(perfilId))
  )

  ipcMain.handle('abasConexao:resumo', () => responder(() => resumoAbasConexao()))

  ipcMain.handle('config:obter', () => responder(() => preferencias()))

  ipcMain.handle('config:definir', (_evento, parcial: Partial<Preferencias>) =>
    responder(() => definirPreferencias(parcial))
  )

  ipcMain.handle('ssh:escolherChave', () =>
    responder(async () => {
      const resultado = await abrirDialogoNativo({
        title: traduzir(idiomaAtual(), 'form.sshKeyDialog'),
        defaultPath: pastaInicial('chaveSsh'),
        properties: ['openFile'],
        filters: [
          { name: 'SSH keys', extensions: ['*'] }
        ]
      })

      const caminho = resultado.canceled ? undefined : resultado.filePaths[0]
      if (!caminho) return null
      lembrarPasta('chaveSsh', caminho)
      return { caminho, nome: basename(caminho) }
    })
  )

  ipcMain.handle(
    'ssh:iniciarEncaminhamento',
    (
      _evento,
      conexaoId: string,
      pedido: {
        id?: string
        host: string
        porta: number
        destinoHost?: string
        destinoPorta?: number
      }
    ) =>
      responder(() =>
        sessoes.iniciarEncaminhamento(
          conexaoId,
          pedido.host,
          pedido.porta,
          pedido.destinoHost,
          pedido.destinoPorta,
          pedido.id
        )
      )
  )

  ipcMain.handle('ssh:pararEncaminhamento', (_evento, conexaoId: string) =>
    responder(() => sessoes.pararEncaminhamento(conexaoId))
  )

  ipcMain.handle(
    'ssh:iniciarEncaminhamentoRegistrado',
    (_evento, conexaoId: string, id: string) =>
      responder(() => sessoes.iniciarEncaminhamentoRegistrado(conexaoId, id))
  )

  ipcMain.handle(
    'ssh:pararEncaminhamentoRegistrado',
    (_evento, conexaoId: string, id: string) =>
      responder(() => sessoes.pararEncaminhamentoRegistrado(conexaoId, id))
  )

  ipcMain.handle(
    'ssh:abrirTerminal',
    (_evento, conexaoId: string, perfilId?: string) =>
      responder(() => sessoes.abrirTerminalSshSessao(conexaoId, perfilId))
  )

  ipcMain.handle(
    'ssh:comandoTerminal',
    (_evento, conexaoId: string, perfilId?: string) =>
      responder(() => sessoes.comandoTerminalSsh(conexaoId, perfilId))
  )

  ipcMain.handle('ssh:estadoEncaminhamento', (_evento, conexaoId: string) =>
    responder(() => sessoes.estadoEncaminhamento(conexaoId))
  )

  ipcMain.handle('atualizacoes:estado', () => responder(() => atualizacoes.estadoAtualizacoes()))

  ipcMain.handle('atualizacoes:verificar', () =>
    responder(() => atualizacoes.verificarAtualizacoes(true))
  )

  ipcMain.handle('atualizacoes:baixar', () => responder(() => atualizacoes.baixarAtualizacao()))

  ipcMain.handle('atualizacoes:instalar', () =>
    responder(() => atualizacoes.instalarAtualizacao())
  )

  ipcMain.handle('atualizacoes:pular', (_evento, versao: string) =>
    responder(() => atualizacoes.pularVersao(versao))
  )

  ipcMain.handle('historico:listar', (_evento, perfilId: string) =>
    responder(() => listarHistorico(perfilId))
  )

  ipcMain.handle(
    'historico:anexar',
    (_evento, perfilId: string, item: import('../shared/tipos').HistoricoOperacao) =>
      responder(() => anexarHistorico(perfilId, item))
  )

  ipcMain.handle('historico:limpar', (_evento, perfilId: string) =>
    responder(() => limparHistorico(perfilId))
  )

  ipcMain.handle('atualizacoes:novidades', () =>
    responder(() => lerNovidades())
  )

  ipcMain.handle('atualizacoes:abrirPagina', () =>
    responder(() => atualizacoes.abrirPaginaAtualizacao())
  )

  ipcMain.handle('idioma:obter', () => responder(() => idiomaAtual()))

  ipcMain.handle('idioma:definir', (_evento, idioma: Idioma) =>
    responder(() => {
      definirIdioma(idioma)
      montarMenu(idioma)
    })
  )
}
