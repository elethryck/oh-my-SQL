/** Tipos compartilhados entre o processo principal, o preload e a interface. */

import type { Tema, TemasDisponiveis } from './temas'
import type { NotasVersao } from './novidades'
import type {
  PontoInstrumentacao,
  TipoRotina,
  TriggerConvertida
} from './instrumentador-procedure'

export interface MonitorSalvo {
  /** Id do display no Electron (pode mudar entre sessões). */
  id?: number
  x: number
  y: number
  width: number
  height: number
  scaleFactor?: number
}

export type SshAutenticacao = 'senha' | 'chave' | 'agente'

/**
 * Encaminhamento SSH pré-cadastrado no perfil:
 * - `L` (como `ssh -L`): escuta local -> destino visto do servidor SSH
 *   (o destino típico é o próprio banco, no host do perfil);
 * - `R` (como `ssh -R`): escuta no servidor SSH -> destino local
 *   (ex.: um serviço na máquina do usuário acessível pelo bastion);
 *   `escutaPorta` 0 pede ao servidor que escolha a porta.
 */
export interface EncaminhamentoSsh {
  id: string
  tipo: 'L' | 'R'
  escutaHost: string
  escutaPorta: number
  destinoHost: string
  destinoPorta: number
}

/** Encaminhamento ativo no túnel, com a escuta já vinculada. */
export interface EncaminhamentoAtivo extends EncaminhamentoSsh {
  /** Porta de escuta efetiva (a do servidor, quando pedido 0 num `-R`). */
  portaEscuta: number
}

export interface SshConfig {
  host: string
  porta: number
  usuario: string
  autenticacao: SshAutenticacao
  /** Abre a porta exposta automaticamente ao conectar (só no SSH principal). */
  exporAoConectar?: boolean
  /** Endereço de escuta da porta exposta; ausente usa 0.0.0.0. */
  exposicaoHost?: string
  /** Porta exposta; ausente usa 13306. */
  exposicaoPorta?: number
  /** Encaminhamentos pré-cadastrados (múltiplos `-L`/`-R`); ausente usa o legado de porta única. */
  encaminhamentos?: EncaminhamentoSsh[]
  /** Jump host (ProxyJump); o app conecta nele primeiro e dele no SSH host. */
  jump?: SshConfig
  /** Usado só pelo formulário: indica que o jump foi desligado. */
  jumpAtivo?: boolean
  /** Caminho escolhido no formulário; o main lê e cifra o conteúdo. */
  chaveCaminho?: string
  chaveNome?: string
  /** Conteúdo da chave; só existe no processo principal. */
  chave?: string
  senha?: string
  passphrase?: string
}

export interface SshConfigPublico {
  host: string
  porta: number
  usuario: string
  autenticacao: SshAutenticacao
  chaveNome?: string
  temSenha: boolean
  temChave: boolean
  temPassphrase: boolean
  /** Abre a porta exposta automaticamente ao conectar. */
  exporAoConectar?: boolean
  exposicaoHost?: string
  exposicaoPorta?: number
  encaminhamentos?: EncaminhamentoSsh[]
  jump?: SshConfigPublico
}

/** Como o TLS é negociado com o servidor. */
export type ModoTls =
  | 'desligado'
  | 'preferir'
  | 'exigir'
  | 'verificar_ca'
  | 'verificar_identidade'

/**
 * TLS do MySQL: `exigir` criptografa sem validar o certificado (comportamento
 * antigo do checkbox); `verificar_ca` valida a cadeia; `verificar_identidade`
 * valida a cadeia e o nome do servidor (SNI). Certificado/chave habilitam mTLS.
 */
export interface TlsConfig {
  modo: ModoTls
  /** Conteúdo PEM da CA; vazio usa as CAs do sistema. */
  ca?: string
  /** Certificado do cliente (PEM) para `REQUIRE X509`. */
  certificado?: string
  /** Chave do cliente (PEM); no disco fica cifrada. */
  chave?: string
  senhaChave?: string
  /** Nome usado na verificação quando o host é IP/túnel (ex.: db.cliente.com). */
  nomeServidor?: string
  /** Caminhos escolhidos no formulário: o main lê e guarda o conteúdo. */
  caCaminho?: string
  certificadoCaminho?: string
  chaveCaminho?: string
  caNome?: string
  certificadoNome?: string
  chaveNome?: string
}

export interface TlsPublico {
  modo: ModoTls
  caNome?: string
  certificadoNome?: string
  chaveNome?: string
  temCa: boolean
  temCertificado: boolean
  temChave: boolean
  temSenhaChave: boolean
  nomeServidor?: string
}

/** Resultado do "Testar TLS": o que foi negociado e o certificado do servidor. */
export interface DiagnosticoTls {
  modo: ModoTls
  versao: string | null
  cifra: string | null
  sujeito: string | null
  emissor: string | null
  validoAte: string | null
  aviso?: string
}

export interface Perfil {
  id: string
  nome: string
  host: string
  porta: number
  usuario: string
  base?: string
  /** Compatibilidade: `true` equivale a `tls.modo = 'exigir'`. */
  ssl: boolean
  tls?: TlsConfig
  /** Usuários com mysql_old_password (hash pré-4.1). */
  senhaAntiga: boolean
  cor: string
  /** Pasta da tela de conexões; ausente = sem pasta. */
  pastaId?: string
  /** Só existe no processo principal. O renderer nunca recebe a senha. */
  senha?: string
  /** Falso quando o usuário opta por não gravar a senha no disco. */
  salvarSenha?: boolean
  /**
   * Ambiente de produção/cliente: faixa de alerta nas abas de script e
   * confirmação antes de instruções destrutivas (TRUNCATE/DROP/DELETE/
   * UPDATE sem WHERE).
   */
  producao?: boolean
  /** Cor de fundo da árvore de objetos desta conexão (hex); ausente = tema. */
  arvoreFundo?: string
  /** Cor do texto da árvore desta conexão (hex); ausente = tema. */
  arvoreCor?: string
  /** Túnel SSH com jump host opcional. Segredos só no processo principal. */
  ssh?: SshConfig
  /** Transitório: o formulário envia false quando o SSH foi desligado. */
  sshAtivo?: boolean
}

export type PerfilPublico = Omit<
  Perfil,
  'senha' | 'salvarSenha' | 'ssh' | 'sshAtivo' | 'tls'
> & {
  temSenha: boolean
  salvarSenha: boolean
  ssh?: SshConfigPublico
  tls?: TlsPublico
}

export interface SessaoInfo {
  perfilId: string
  versao: string
  bancoAtual: string | null
  threadId: number
  caracteres: string
  /** Porta local exposta pelo túnel SSH, quando ativa. */
  encaminhamentoLocal?: { host: string; porta: number }
  /** Motivo quando o túnel automático não pôde expor a porta (a sessão segue viva). */
  encaminhamentoErro?: string
  /** Encaminhamentos pré-cadastrados ativos no túnel (L e R). */
  encaminhamentosAtivos?: EncaminhamentoAtivo[]
  /** Falhas por encaminhamento pré-cadastrado (a sessão segue viva). */
  encaminhamentosErros?: Array<{ id: string; mensagem: string }>
}

/** Evento emitido quando a sessão cai por rede/túnel fechado. */
export interface ConexaoPerdida {
  conexaoId: string
  erro: string
}

export interface ColunaResultado {
  nome: string
  tipo: string
  /** Origem da coluna quando ela vem direto de uma tabela (ausente em expressões). */
  banco?: string
  tabela?: string
  nomeOriginal?: string
}

export type ValorCelula = string | number | null

export interface ErroInstrucao {
  /** Índice da instrução no lote executado (0-based, na ordem do SQL). */
  indice: number
  /** Prévia da instrução que falhou. */
  declaracao: string
  mensagem: string
}

/** Progresso emitido pelo processo principal durante um lote de instruções. */
export interface ProgressoLoteConsulta {
  /** Id da conexão (o `perfilId` do protocolo de consulta) e da aba de origem. */
  perfilId: string
  abaId?: string
  /** Token da execução no renderer, para ignorar eventos de execuções substituídas. */
  execucaoId?: string
  total: number
  /** Índice 0-based da instrução atual (na ordem do lote). */
  indice: number
  /** Prévia em uma linha da instrução. */
  declaracao: string
  /** `inicio` ao começar a instrução; `fim` ao concluí-la. */
  etapa: 'inicio' | 'fim'
  /** Presente em `fim`: a instrução concluiu sem erro. */
  sucesso?: boolean
  /** Duração da instrução em `fim`. */
  duracaoMs?: number
  /** Tempo decorrido desde o início do lote. */
  tempoTotalMs: number
  /** Instruções já concluídas (sucessos + falhas). */
  executadas: number
  sucessos: number
  falhas: number
}

/** Instrução concluída no painel de progresso do lote. */
export interface ItemProgressoLote {
  indice: number
  declaracao: string
  sucesso: boolean
  duracaoMs: number
}

/** Estado na aba para o painel de progresso ao vivo do lote. */
export interface ProgressoLoteAba {
  execucaoId?: string
  total: number
  executadas: number
  sucessos: number
  falhas: number
  /** Instrução executando agora (ausente entre uma instrução e outra / no fim). */
  atual?: {
    indice: number
    declaracao: string
    /** `performance.now()` do renderer quando o `inicio` chegou. */
    iniciadoEm: number
  }
  /** Últimas instruções concluídas, em ordem. */
  itens: ItemProgressoLote[]
  /** Quantas instruções concluídas ficaram fora de `itens` (limite de memória). */
  itensOcultos: number
  /** Último tempo total informado pelo main + instante local da medição. */
  tempoTotalBaseMs: number
  tempoTotalMedidoEm: number
}

export interface ResultadoConsulta {
  colunas: ColunaResultado[]
  linhas: ValorCelula[][]
  linhasAfetadas: number | null
  aviso?: string
  tempoMs: number
  comandos: number
  truncado: boolean
  /** Índice da instrução que gerou o conjunto no script executado. */
  indiceComando?: number
  /** Falhas de instruções individuais num lote que continuou executando. */
  erros?: ErroInstrucao[]
  /** Instruções não tentadas após cancelamento/queda de conexão no lote. */
  restantes?: number
  /**
   * Todos os conjuntos com linhas, na ordem do script, quando a execução
   * retornou mais de um (vários SELECTs ou um CALL com vários result sets).
   * O topo continua sendo o último conjunto, por compatibilidade.
   */
  resultados?: ResultadoConsulta[]
}

export type TipoObjeto = 'tabela' | 'view' | 'procedimento' | 'funcao' | 'trigger' | 'evento'

/** Mapa tabela → colunas, usado pelo autocomplete do editor. */
export type EsquemaCompletacao = Record<string, string[]>

export interface RotinaLocalizada {
  nome: string
  tipo: 'funcao' | 'procedimento'
  permiteEditar: boolean
}

/** Nome/tipo para completar chamadas no editor (CALL e funções). */
export type RotinaCompletacao = Pick<RotinaLocalizada, 'nome' | 'tipo'>

export interface ObjetoBanco {
  nome: string
  tipo: TipoObjeto
  motor?: string
  linhasAproximadas?: number
  /** `false` quando o número veio da estimativa do InnoDB (`TABLE_ROWS`). */
  linhasExatas?: boolean
  comentario?: string
  /** Status do evento (`ENABLED`, `DISABLED`, `SLAVESIDE_DISABLED`…). */
  status?: string
}

/** Contagem de linhas de uma tabela: exata (MyISAM/MEMORY) ou estimativa (InnoDB). */
export interface ContagemTabela {
  linhas: number
  exata: boolean
}

export interface ColunaTabela {
  nome: string
  tipo: string
  nulo: boolean
  chave: string
  padrao: string | null
  extra: string
  comentario: string
}

export type Resposta<T> = { ok: true; dados: T } | { ok: false; erro: string }

/** Uma operação executada (editor ou edição inline), com resultado. */
export interface HistoricoOperacao {
  id: string
  em: string
  origem: 'editor' | 'edicao'
  banco?: string
  sql: string
  sucesso: boolean
  tempoMs?: number
  linhas?: number | null
  erro?: string
  aviso?: string
  avisos?: string[]
  /** Instruções SQL individuais (usado pela edição inline). */
  comandos?: string[]
}

export interface ResultadoCancelamento {
  /** `true` quando o KILL não pôde ser enviado e a sessão local foi encerrada. */
  forcado: boolean
}

export interface InfoAtualizacao {
  versao: string
  notas?: string
  data?: string
  /** Tamanho do download em bytes, quando informado. */
  tamanho?: number
  /** Instalação que não consegue se atualizar sozinha (ex.: .deb). */
  manual?: boolean
}

export type FaseAtualizacao =
  | 'ocioso'
  | 'verificando'
  | 'disponivel'
  | 'baixando'
  | 'pronta'
  | 'atualizado'
  | 'erro'

export interface ProgressoAtualizacao {
  percentual: number
  transferido: number
  total: number
}

export interface EstadoAtualizacao {
  fase: FaseAtualizacao
  info?: InfoAtualizacao
  progresso?: ProgressoAtualizacao
  erro?: string
  /** A verificação foi pedida pelo usuário (mostra o resultado mesmo sem update). */
  manual?: boolean
}

export interface PedidoConsulta {
  perfilId: string
  sql: string
  limite?: number
  /** Banco em que a instrução deve rodar (vira `USE` antes da query). */
  banco?: string
  /** Aba de script; quando presente, usa a conexão própria da aba. */
  abaId?: string
  /** Token da execução no renderer (correlaciona o progresso do lote). */
  execucaoId?: string
}

export interface EventoTrace {
  id: number
  sessaoId: string
  frameId?: string | null
  evento: string
  modulo: string
  instrucao?: number | null
  linha?: number | null
  linhas?: number | null
  variaveis?: string | null
  mensagem?: string | null
  /** Código numérico do erro MySQL (errno), quando o evento é de exceção. */
  erroCodigo?: number | null
  /** SQLSTATE do erro (5 caracteres), quando o evento é de exceção. */
  sqlState?: string | null
  em: string
}

export interface PedidoTrace {
  perfilId: string
  banco: string
  rotina: string
  tipo?: TipoRotina
  ddlOriginal: string
  ddlInstrumentado: string
  /** Faz ROLLBACK no fim; padrão true. */
  rollback?: boolean
}

export interface ResultadoTrace {
  sessaoId: string
  eventos: EventoTrace[]
  restaurada: boolean
  erro?: string
  erroRestauracao?: string
}

export type AcaoDebug =
  | 'step'
  | 'step_over'
  | 'step_out'
  | 'continue'
  | 'run_cursor'
  | 'stop'
export type EstadoSessaoDebug = 'running' | 'paused' | 'done' | 'error' | 'cancelled'


export interface BreakpointDebug {
  modulo: string
  linha: number
  /** Condição SQL avaliada no frame; vazio = sempre. */
  condicao?: string | null
  /** Só pausa a partir da N-ésima execução (hit count). */
  ignorarAte?: number | null
  /** Logpoint: grava a mensagem no evento e não pausa. */
  log?: string | null
  /** Breakpoint desativado (não pausa). */
  ativo?: boolean
  /** Remove o breakpoint depois da primeira vez que ele para. */
  temporario?: boolean
}

export interface ParametroDebug {
  nome: string
  modo: 'IN' | 'OUT' | 'INOUT'
  tipo: string
}

export interface FrameDebug {
  id: string
  modulo: string
  profundidade: number
  paiId: string | null
}

/** Pedido para abrir a janela separada do debugger. */
/** Estado exibido na janela principal enquanto o debugger está aberto. */
export interface StatusJanelaDebug {
  rotulo: string
  status: EstadoSessaoDebug | 'idle'
  perfilId?: string
  /** Conexão de onde o debug foi aberto (id da aba/sessão). */
  conexaoId?: string
  /** Banco e rotina originais, para o Monitor voltar ao contexto certo. */
  banco?: string
  rotina?: string
  /** Tipo da rotina (para o Monitor abrir a aba certa quando ela não existe). */
  tipo?: TipoRotina
  modulo?: string | null
  /** Linha atual (1-based) na rotina, para o editor principal destacar. */
  linhaAtual?: number | null
}

export interface PedidoJanelaDebug {
  perfilId: string
  banco: string
  rotina: string
  /** Tipo da rotina (procedimento, função, trigger ou evento). */
  tipo?: TipoRotina
  /** DDL já renomeada da cópia temporária; ausente no modo árvore. */
  ddlOriginal?: string
  /** Fonte original exibida no painel (sem o DROP do editor). */
  fonteExibicao?: string
  temporaria?: boolean
  rotuloOriginal?: string
  /** O servidor suporta exceções de runtime (SIGNAL/RESIGNAL). */
  capturarExcecoes?: boolean
  chaveBreakpoints: string
  breakpoints: BreakpointDebug[]
  tema: Tema
}

export interface PedidoInicioDebug {
  perfilId: string
  banco: string
  rotina: string
  tipo?: TipoRotina
  /** DDL original vinda do SHOW CREATE (ou a cópia temporária do editor). */
  ddlOriginal: string
  /**
   * Texto editado na janela de debug (edit & restart): vale como definição
   * a instrumentar em vez da do servidor, sem o guard de divergência. A
   * definição original do servidor continua sendo a restaurada no fim.
   */
  ddlEditado?: string
  /**
   * Valores de variáveis locais para injetar logo após os DECLAREs da
   * rotina raiz (replay de um evento histórico). Parâmetros vão em `valores`.
   */
  valoresIniciais?: Record<string, string | null>
  /** O runner cria uma cópia temporária e a dropa no final. */
  temporaria?: boolean
  /** Pausa antes de SIGNAL/RESIGNAL (break on exception limitado). */
  pararEmExcecao?: boolean
  breakpoints: BreakpointDebug[]
  /** Valores iniciais de IN/INOUT; OUT é ignorado. */
  valores?: Record<string, string | null>
  rollback?: boolean
  /** Instrumenta handlers de exceção de runtime (MySQL 5.6+). */
  capturarExcecoes?: boolean
  /** DML que dispara o trigger; obrigatório para trigger. */
  testeSql?: string
  /** Converte a function em procedure temporária para permitir passo a passo. */
  comoProcedimento?: boolean
  /** Padrões de rotinas que o F7 deve tratar como caixa-preta. */
  blackbox?: string[]
}

export interface EstadoBinlog {
  ligado: boolean
  suprimido: boolean
  erro?: string
}

export interface ResultadoInicioDebug {
  sessaoId: string
  /** Pontos de todos os módulos instrumentados (raiz + CALLs). */
  pontos: PontoInstrumentacao[]
  /** Fonte original por módulo (`banco.rotina`). */
  fontes: Record<string, string>
  variaveis: string[]
  parametros: ParametroDebug[]
  frameRaiz: string
  modulos: string[]
  /** Estado do binlog na conexão de debug (supressão por sessão). */
  binlog?: EstadoBinlog
}

export interface ResultadoRestauracaoDebug {
  restaurada: boolean
  temporaria: boolean
}

export interface ResultadoDebug {
  colunas: string[]
  linhas: string[][]
  truncado: boolean
}

export interface LinhaTriggerDml {
  linha: Record<string, string | null> | null
  novos: Record<string, string | null>
  erros: Array<{ coluna: string; erro: string }>
}

export interface AvaliacaoDebug {
  id: number
  status: 'idle' | 'pending' | 'done' | 'error'
  resultado: string | null
  erro: string | null
}

/** Módulo instrumentado depois do início (step into sob demanda). */
export interface ModuloDebugAdicionado {
  modulo: string
  /** Fonte original do módulo para o painel. */
  fonte: string
  pontos: PontoInstrumentacao[]
}

/** Variável observada com breakpoint de dados. */
export interface DadoDebug {
  modulo: string
  variavel: string
  habilitado: boolean
  hits: number
}

export interface EstadoDebug {
  sessaoId: string
  status: EstadoSessaoDebug
  eventos: EventoTrace[]
  avaliacao?: AvaliacaoDebug | null
  linhaAtual?: number | null
  instrucaoAtual?: number | null
  moduloAtual?: string | null
  frameAtual?: string | null
  frames: FrameDebug[]
  variaveis: Record<string, string | null> | null
  /** Último snapshot de variáveis de cada frame ativo. */
  variaveisPorFrame: Record<string, Record<string, string | null>>
  /** Result sets produzidos pela rotina (capturados ao final). */
  resultados: ResultadoDebug[]
  avisos: string[]
  parametrosFinais: Record<string, string | null> | null
  /** Breakpoints de dados da sessão. */
  dados: DadoDebug[]
  restaurada: boolean
  erro?: string
  /** errno do erro que encerrou a sessão, se houver. */
  erroCodigo?: number | null
  /** SQLSTATE do erro que encerrou a sessão, se houver. */
  erroSqlState?: string | null
  erroRestauracao?: string
  /** Módulos instrumentados sob demanda, entregues uma vez para a janela. */
  modulosNovos?: ModuloDebugAdicionado[]
}

export type ModoDump = 'estrutura' | 'dados' | 'ambos'
export type EstiloInsercao = 'linha' | 'bulk'

/** Profundidade do CHECK TABLE no Diagnóstico do banco. */
export type ProfundidadeCheck = 'rapido' | 'padrao' | 'completo'

/** Ações de manutenção por tabela (CHECK/REPAIR/OPTIMIZE/ANALYZE). */
export type AcaoManutencaoTabela = 'verificar' | 'reparar' | 'otimizar' | 'analisar'

/** Opção do REPAIR TABLE (MyISAM/Aria/CSV/ARCHIVE). */
export type OpcaoReparo = 'rapido' | 'completo' | 'use_frm'

export type SeveridadeDiagnostico = 'ok' | 'aviso' | 'erro'

export type CodigoAchadoDiagnostico =
  | 'crashed'
  | 'corrupt'
  | 'check_erro'
  | 'check_aviso'
  | 'acao_erro'
  | 'sem_pk'
  | 'engine_nao_transacional'
  | 'fragmentacao'

export interface AchadoDiagnosticoTabela {
  codigo: CodigoAchadoDiagnostico
  severidade: Exclude<SeveridadeDiagnostico, 'ok'>
  /** Texto bruto devolvido pelo servidor (CHECK TABLE/status), quando houver. */
  detalhe?: string
}

export interface VerificacaoTabelaDiagnostico {
  profundidade: ProfundidadeCheck
  achados: AchadoDiagnosticoTabela[]
  /** ISO da execução do CHECK TABLE. */
  executadoEm: string
}

/** Metadados de uma tabela + último CHECK TABLE (se já executado). */
export interface TabelaDiagnostico {
  nome: string
  engine: string | null
  linhas: number | null
  dataBytes: number
  indexBytes: number
  dataFree: number
  rowFormat: string | null
  collation: string | null
  comentarioStatus: string | null
  atualizadaEm: string | null
  /** null = não foi possível ler as chaves primárias (ex.: permissão). */
  temChavePrimaria: boolean | null
  verificacao: VerificacaoTabelaDiagnostico | null
}

export interface PedidoDiagnosticoBanco {
  conexaoId: string
  banco: string
}

export interface ResultadoDiagnosticoBanco {
  banco: string
  tabelas: TabelaDiagnostico[]
  versaoServidor: string
  avisos: string[]
  cancelado: boolean
}

export interface PedidoManutencaoTabelas {
  conexaoId: string
  banco: string
  tabelas: string[]
  acao: AcaoManutencaoTabela
  /** CHECK e verificação pós-REPAIR; padrão `padrao` (MEDIUM). */
  profundidade?: ProfundidadeCheck
  /** Opção do REPAIR TABLE; padrão `completo` (EXTENDED). */
  opcaoReparo?: OpcaoReparo
  /** Confirmação reforçada obrigatória quando a conexão é de produção. */
  confirmadoProducao?: boolean
}

export interface MensagemManutencaoTabela {
  tabela: string
  severidade: SeveridadeDiagnostico
  texto: string
}

export interface ResultadoManutencaoTabelas {
  banco: string
  acao: AcaoManutencaoTabela
  /** Metadados atualizados das tabelas processadas (verificação inclusa em CHECK/REPAIR). */
  tabelas: TabelaDiagnostico[]
  mensagens: MensagemManutencaoTabela[]
  avisos: string[]
  cancelado: boolean
}

export interface ProgressoDiagnostico {
  etapa: 'listando' | 'executando' | 'finalizando' | 'cancelado'
  acao?: AcaoManutencaoTabela
  tabela?: string
  indice?: number
  total?: number
}

/** ----- Ferramenta FLUSH do servidor ----- */

export type MarcaServidorFlush = 'mysql' | 'mariadb' | 'desconhecido'

export type OpcaoFlushServidor =
  | 'binary_logs'
  | 'engine_logs'
  | 'error_logs'
  | 'general_logs'
  | 'slow_logs'
  | 'logs'
  | 'privileges'
  | 'hosts'
  | 'status'
  | 'user_resources'
  | 'optimizer_costs'
  | 'query_cache'
  | 'des_key_file'
  | 'ssl'
  | 'relay_logs'
  | 'binary_logs_delete_domain_id'
  | 'client_statistics'
  | 'index_statistics'
  | 'table_statistics'
  | 'user_statistics'
  | 'user_variables'
  | 'query_response_time'
  | 'query_response_time_read'
  | 'query_response_time_write'
  | 'query_response_time_read_write'

export type ModoFlushTabelas =
  | 'todos'
  | 'selecionadas'
  | 'trava_global'
  | 'trava_selecionadas'
  | 'exportar_selecionadas'
  | 'trava_global_sem_checkpoint'

export interface EstadoFlushServidor {
  versao: string
  marca: MarcaServidorFlush
  /** Plugins ativos relevantes para FLUSH (ex.: QUERY_RESPONSE_TIME). */
  pluginsAtivos?: string[]
  travada: boolean
  travaSql?: string
  travaDesde?: string
}

export interface PedidoFlushServidor {
  conexaoId: string
  modo: 'opcoes' | 'tabelas'
  opcoes: OpcaoFlushServidor[]
  modoTabelas?: ModoFlushTabelas
  /** Tabelas para os modos que aceitam lista (o banco vem de `banco`). */
  tabelas?: string[]
  banco?: string
  /** Usa `FLUSH LOCAL` (não grava no binlog quando o servidor permite). */
  local?: boolean
  /** Canal específico para `FLUSH RELAY LOGS`. */
  canalRelay?: string
  /** IDs de domínio GTID para `BINARY LOGS DELETE_DOMAIN_ID` (MariaDB). */
  dominiosDelete?: number[]
  /** MariaDB 11.5+: `GLOBAL` ou `SESSION` em `FLUSH STATUS`. */
  escopoStatus?: 'global' | 'session'
  /** Confirmação reforçada obrigatória quando a conexão é de produção. */
  confirmadoProducao?: boolean
}

export interface ResultadoFlushServidor {
  sql: string
  inicio: string
  duracaoMs: number
  /** Mensagens devolvidas por SHOW WARNINGS depois do comando. */
  mensagens: string[]
  /** A instrução adquiriu trava que continua ativa até UNLOCK TABLES. */
  travou: boolean
  descricaoTrava?: string
  cancelado: boolean
}

export interface ResultadoDestravarFlush {
  liberada: boolean
  mensagens: string[]
}

/** ----- Lista de processos (SHOW FULL PROCESSLIST) e KILL ----- */

export type TipoKillProcesso = 'query' | 'conexao'

export interface ProcessoLista {
  id: number
  usuario: string
  host: string
  banco: string | null
  comando: string
  tempo: number
  estado: string
  info: string | null
  progresso: number | null
}

export interface PedidoKillProcesso {
  conexaoId: string
  id: number
  tipo: TipoKillProcesso
  /** Confirmação reforçada obrigatória quando a conexão é de produção. */
  confirmadoProducao?: boolean
}

export interface ResultadoKillProcesso {
  sql: string
  id: number
  tipo: TipoKillProcesso
  mensagens: string[]
}

export interface ObjetosDumpSelecionados {
  tipo: TipoObjeto
  nome: string
}

export interface OpcoesDumpBanco {
  modo: ModoDump
  selecionados: ObjetosDumpSelecionados[]
  incluirUse: boolean
  incluirDrop: boolean
  insercoes: EstiloInsercao
  fkChecks: boolean
  ignorarDefiner: boolean
  converterBlobHex: boolean
  incluirVersao: boolean
  /** Define SET GLOBAL max_allowed_packet no início do dump; null = não mexer. */
  maxAllowedPacketMb: number | null
}

export interface PedidoDumpBanco {
  perfilId: string
  banco: string
  opcoes: OpcoesDumpBanco
}

export interface ProgressoDump {
  etapa:
    | 'preparando'
    | 'objeto'
    | 'consultando'
    | 'linhas'
    | 'finalizando'
    | 'cancelado'
  objeto?: string
  tipo?: TipoObjeto
  indice?: number
  total?: number
  linhas?: number
  /** Bytes já gravados no arquivo (feedback de atividade). */
  bytes?: number
  /** Estimativa de linhas a exportar (soma de TABLE_ROWS das tabelas). */
  linhasTotal?: number
}

export interface ResultadoDump {
  caminho: string | null
  avisos: string[]
  cancelado?: boolean
  /** Cancelado, mas o usuário pediu para manter o arquivo parcial. */
  parcial?: boolean
}

export type AcaoReferencial = 'RESTRICT' | 'CASCADE' | 'SET NULL' | 'NO ACTION'

export interface ColunaDesign {
  nome: string
  /** Nome original quando a coluna veio de uma tabela existente. */
  original?: string
  tipo: string
  /**
   * Tipo separado vindo do `information_schema.COLUMNS` (fonte primária da
   * UI). `tipo` continua sendo a forma canônica usada no DDL.
   */
  tipoBase?: string
  tipoParametro?: string
  tipoModificador?: string
  nulo: boolean
  /** Valor padrão como texto; vazio = sem DEFAULT. */
  padrao: string
  autoIncremento: boolean
  comentario: string
  chavePrimaria: boolean
}

/**
 * Parte de um índice: coluna (com prefixo opcional em caracteres) ou
 * expressão SQL (MySQL 8.0.13+/MariaDB 10.2+).
 */
export interface ParteIndice {
  /** Nome da coluna; ausente quando a parte é expressão. */
  coluna?: string
  /** Expressão sem os parênteses externos, ex.: `lower(email)`. */
  expressao?: string
  /** Prefixo em caracteres (colunas CHAR/VARCHAR/BINARY/TEXT/BLOB). */
  prefixo?: number
}

export interface IndiceDesign {
  nome: string
  partes: ParteIndice[]
  unico: boolean
}

export interface ChaveEstrangeiraDesign {
  nome: string
  colunas: string[]
  tabelaRef: string
  colunasRef: string[]
  aoDeletar: AcaoReferencial
  aoAtualizar: AcaoReferencial
}

export interface OpcoesTabelaDesign {
  motor: string
  charset: string
  collation: string
  comentario: string
}

export interface ColunaArvore {
  nome: string
  tipo: string
  nulo: boolean
  chave: string
}

export interface IndiceArvore {
  nome: string
  colunas: string[]
  unico: boolean
  primario: boolean
}

export interface DetalhesTabela {
  colunas: ColunaArvore[]
  indices: IndiceArvore[]
  triggers: string[]
}

export interface EstruturaDesign {
  banco: string
  tabela: string
  colunas: ColunaDesign[]
  indices: IndiceDesign[]
  chaves: ChaveEstrangeiraDesign[]
  opcoes: OpcoesTabelaDesign
}

export interface PedidoCopiarBanco {
  perfilOrigem: string
  bancoOrigem: string
  perfilDestino: string
  bancoDestino: string
  selecionados: ObjetosDumpSelecionados[]
  modo: ModoDump
  incluirDrop: boolean
  insercoes: EstiloInsercao
  ignorarDefiner: boolean
  copiarTriggers: boolean
}

export interface ResultadoCopiaBanco {
  objetos: number
  linhas: number
  avisos: string[]
  cancelado?: boolean
}

export interface AnaliseImportacaoSql {
  /** Bancos citados em `USE` no início do arquivo, em ordem, sem repetir. */
  bancosUse: string[]
  /** Bancos citados em `CREATE DATABASE/SCHEMA`, em ordem. */
  bancosCriados: string[]
  /** Bancos citados em `DROP DATABASE/SCHEMA`, em ordem. */
  bancosApagados: string[]
  /** Bancos de nomes qualificados (`banco.tabela`) vistos na amostra. */
  bancosQualificados: string[]
  /** Charset de um `SET NAMES` no início, quando houver. */
  charset?: string
  /** Versão do servidor de origem, do cabeçalho do dump, quando houver. */
  versaoServidor?: string
  /** O arquivo usa a diretiva `DELIMITER`. */
  temDelimiter: boolean
}

export interface ArquivoImportacao {
  caminho: string
  nome: string
  tamanho: number
  /** Instante da última modificação do arquivo (ISO). */
  modificadoEm?: string
  /** Leitura do início do arquivo (bancos/charset/versão), quando possível. */
  analise?: AnaliseImportacaoSql
}

export interface PedidoImportacao {
  perfilId: string
  /**
   * Banco de destino escolhido: tem prioridade sobre os
   * `USE`/`CREATE DATABASE`/`DROP DATABASE` do arquivo (ignorados) e é
   * criado se não existir. Ausente: valem os comandos do próprio script.
   */
  banco?: string
  caminho: string
  pararNoErro: boolean
}

export interface ProgressoImportacao {
  etapa: 'lendo' | 'executando' | 'finalizando' | 'cancelado'
  bytes: number
  total: number
  comandos: number
}

export interface ResultadoImportacao {
  caminho: string
  comandos: number
  bytes: number
  duracaoMs: number
  erros: string[]
  cancelado?: boolean
  /** Banco onde a importação terminou (destino efetivo). */
  bancoUtilizado?: string
}

/** Arquivo escolhido para importação de CSV/TSV. */
export interface ArquivoCsv {
  caminho: string
  nome: string
  tamanho: number
}

export interface OpcoesCsv {
  /** Um caractere: `,` `;` tab ou `|`. */
  delimitador: string
  /** Primeira linha é o cabeçalho (nomes das colunas). */
  cabecalho: boolean
  /** Campo vazio vira NULL em vez de string vazia. */
  nuloVazio: boolean
  codificacao: 'utf8' | 'latin1'
  /** TRUNCATE na tabela de destino antes de inserir. */
  truncar: boolean
  /** Cria a tabela quando ela ainda não existe. */
  criarTabela: boolean
  /** Tipos inferidos da amostra; `false` cria tudo como TEXT/VARCHAR. */
  tipoAuto: boolean
  pararNoErro: boolean
}

export interface PedidoPreviaCsv {
  caminho: string
  codificacao: 'utf8' | 'latin1'
  /** Vazio = detectar. */
  delimitador?: string
  /** Ausente = heurística. */
  cabecalho?: boolean
  linhas?: number
}

export interface PreviaCsv {
  delimitador: string
  cabecalho: boolean
  colunas: string[]
  linhas: string[][]
  /** Quantidade de colunas lida do arquivo (sem o cabeçalho). */
  totalColunas: number
}

export interface PedidoImportarCsv {
  perfilId: string
  banco: string
  tabela: string
  caminho: string
  opcoes: OpcoesCsv
}

export interface ProgressoImportacaoCsv {
  etapa: 'lendo' | 'importando' | 'finalizando' | 'cancelado'
  bytes: number
  total: number
  linhas: number
}

export interface ResultadoImportacaoCsv {
  banco: string
  tabela: string
  linhas: number
  bytes: number
  duracaoMs: number
  erros: string[]
  cancelado?: boolean
  /** A tabela de destino foi criada nesta importação. */
  criada?: boolean
}

export interface PedidoInsertsResultado {
  perfilId: string
  banco: string
  tabela: string
  colunas: string[]
  linhas: ValorCelula[][]
  incluirEstrutura: boolean
  incluirDrop: boolean
  insercoes: EstiloInsercao
  nomeSugerido: string
}

export interface LinhaChave {
  [coluna: string]: ValorCelula
}

export interface AtualizacaoEdicao {
  /** Valores originais das colunas da chave primária, para localizar a linha. */
  chave: LinhaChave
  /** Somente as colunas alteradas. */
  valores: LinhaChave
}

export interface PedidoEdicao {
  perfilId: string
  banco: string
  tabela: string
  atualizacoes: AtualizacaoEdicao[]
  insercoes: LinhaChave[]
  exclusoes: LinhaChave[]
}

export interface ResultadoEdicao {
  atualizadas: number
  inseridas: number
  excluidas: number
  /** Avisos emitidos pelo servidor durante a gravação (ex.: valor truncado). */
  avisos?: string[]
  /** Instruções executadas, com valores já interpolados, para o histórico. */
  comandos?: string[]
}

export interface ComandoPreviaEdicao {
  tipo: 'update' | 'insert' | 'delete'
  sql: string
  colunas: string[]
  linhas: string[][]
}

export interface PreviaEdicao {
  linhas: number
  atualizacoes: number
  insercoes: number
  exclusoes: number
  comandos: ComandoPreviaEdicao[]
  omitidos: number
}

export interface EstruturaEdicao {
  banco: string
  tabela: string
  colunas: ColunaTabela[]
  chavePrimaria: string[]
  /** Colunas de cada índice único (PK e compostos inclusive). */
  indicesUnicos: string[][]
}

export type FormatoExportacao = 'csv' | 'txt' | 'xml' | 'xlsx'

export interface PedidoExportacao {
  formato: FormatoExportacao
  colunas: string[]
  linhas: ValorCelula[][]
  nomeSugerido: string
}

/** Pasta da tela de conexões. */
export interface PastaConexao {
  id: string
  nome: string
  /** Cor do marcador da pasta (hex). */
  cor: string
  criadoEm: string
  atualizadoEm: string
}

export interface EntradaPastaConexao {
  id?: string
  nome: string
  cor?: string
}

/** Pasta de favoritos. */
export interface PastaFavorito {
  id: string
  nome: string
  /** Cor da pasta (`#rrggbb`); ausente em pastas antigas. */
  cor?: string
  criadoEm: string
  atualizadoEm: string
}

export interface EntradaPastaFavorito {
  id?: string
  nome: string
  cor?: string
}

/** Script salvo nos favoritos. */
export interface Favorito {
  id: string
  titulo: string
  observacoes: string
  sql: string
  /** Pasta do favorito; ausente = sem pasta. */
  pastaId?: string
  criadoEm: string
  atualizadoEm: string
}

export interface EntradaFavorito {
  id?: string
  titulo: string
  observacoes?: string
  sql: string
  pastaId?: string | null
}

/** Preferências do usuário, guardadas no config.json do processo principal. */
/** Opções do diálogo de dump lembradas entre execuções. */
export interface PreferenciasDump {
  modo: ModoDump
  insercoes: EstiloInsercao
  incluirUse: boolean
  incluirDrop: boolean
  fkChecks: boolean
  ignorarDefiner: boolean
  converterBlobHex: boolean
  incluirVersao: boolean
  usarMaxPacket: boolean
  maxPacketMb: string
}

export interface Preferencias {
  salvarWorkspace: boolean
  restaurarWorkspace: boolean
  /** Pede confirmação antes de fechar a janela pelo X. */
  confirmarSaida: boolean
  fonteInterface: string
  tamanhoInterface: number
  fonteEditor: string
  tamanhoEditor: number
  /** Limite de linhas exibido; 0 desativa o truncamento. */
  limiteResultados: number
  /** Mostra as abas de conexão numa sidebar ao lado da árvore de objetos. */
  conexoesLateral: boolean
  /** Preset de atalhos da janela de debug. */
  atalhosDebug: 'classico' | 'vs'
  /** Cores personalizadas reutilizáveis nos seletores (hex). */
  coresPersonalizadas: string[]
  /** Última configuração usada no diálogo de dump. */
  dumpOpcoes: PreferenciasDump
  /** Última pasta usada por tipo de operação de arquivo (dump, backup, …). */
  ultimasPastas: Record<string, string>
  /** Última versão cujas notas já foram mostradas automaticamente. */
  versaoNovidadesVista?: string
}

/** Workspace salvo ao fechar o app: conexões, abas e scripts. */
export interface AbaSalva {
  tipo: 'consulta' | 'dados'
  titulo: string
  sql: string
  banco?: string
  /** Banco preso à aba (edição de objeto); não segue a seleção da árvore. */
  bancoFixo?: boolean
  tabela?: string
  /** Arquivo .sql associado (caminho absoluto), quando aberto/salvo no disco. */
  arquivo?: string
  /** Favorito de origem, para o Ctrl+S salvar de volta nele. */
  favoritoId?: string
}

export interface ConexaoSalva {
  perfilId: string
  bancoSelecionado: string | null
  abas: AbaSalva[]
  abaAtiva: number
}

export interface ArquivoSql {
  caminho: string
  nome: string
  conteudo: string
}

export interface ArquivoSalvo {
  caminho: string
  nome: string
}

export interface ResumoBackup {
  perfis: number
  favoritos: number
  pastas: number
  workspace: boolean
}

export interface PedidoSalvarArquivo {
  conteudo: string
  caminho?: string
  nomeSugerido?: string
}

export interface WorkspaceSalvo {
  versao: 1
  conexaoAtiva: number | null
  conexoes: ConexaoSalva[]
}

export interface WorkspaceCarregado {
  workspace: WorkspaceSalvo | null
  /** Verdadeiro quando a execução anterior não passou pelo encerramento normal. */
  fechamentoAbrupto: boolean
}

/**
 * Abas guardadas **por conexão** (snapshot explícito, pedido pelo usuário ao
 * fechar ou pelo menu da aba): separadas do workspace, para poder descartar/
 * desativar o workspace sem perder os scripts daquela conexão. Ao reabrir o
 * perfil (sem outra instância dele aberta), as abas voltam como estavam.
 */
export interface AbasConexaoSalvas {
  bancoSelecionado: string | null
  /** Índice da aba ativa dentro de `abas`. */
  abaAtiva: number
  abas: AbaSalva[]
  /** ISO da gravação. */
  salvoEm: string
}

/** Arquivo `abas-conexao.json`: perfilId → snapshot das abas da conexão. */
export interface ArquivoAbasConexao {
  versao: 1
  porPerfil: Record<string, AbasConexaoSalvas>
}

/** Canal exposto pelo preload em `window.ohMySql`. */
export interface PedidoEncaminhamento {
  /** Id do manual; ausente usa o legado `__exposicao__`. */
  id?: string
  host: string
  porta: number
  /** Destino do túnel manual; ausente usa o banco do perfil. */
  destinoHost?: string
  destinoPorta?: number
}

export type TipoMensagemApp = 'info' | 'question' | 'warning' | 'error'

export interface BotaoMensagemApp {
  rotulo: string
  perigo?: boolean
}

/** Pedido de diálogo temático vindo do processo principal (substitui o
 * `showMessageBox` nativo, que não segue o tema do app). */
export interface PedidoMensagemApp {
  id: string
  tipo?: TipoMensagemApp
  titulo?: string
  mensagem: string
  detalhe?: string
  botoes: BotaoMensagemApp[]
  /** Índice acionado por Enter (padrão seguro: cancelar). */
  padrao?: number
  /** Índice devolvido por Esc, X e clique no fundo. */
  cancelar?: number
}

export interface FiltroSeletorArquivo {
  nome: string
  extensoes: string[]
}

export interface EntradaSeletorArquivo {
  nome: string
  tipo: 'arquivo' | 'pasta'
  tamanho?: number
  /** Última modificação (ISO) para a coluna de data do seletor. */
  modificadoEm?: string
}

/** Listagem de um diretório para o seletor de arquivos próprio do app. */
export interface ListagemSeletorArquivo {
  diretorio: string
  pai: string | null
  entradas: EntradaSeletorArquivo[]
  inicio: string
  documentos: string
  downloads: string
  areaTrabalho: string
  raizes: string[]
}

/** Caminho informado manualmente no seletor (absoluto/relativo ou `~`). */
export interface CaminhoSeletorResolvido {
  caminho: string
  tipo: 'arquivo' | 'pasta'
}

/** Pedido de seletor de arquivos do processo principal para o renderer. */
export interface PedidoSeletorArquivo {
  id: string
  modo: 'abrir' | 'salvar' | 'pasta'
  titulo?: string
  rotuloBotao?: string
  diretorioInicial: string
  nomeSugerido?: string
  filtros: FiltroSeletorArquivo[]
}

/** Configuração pública do backup automático (a senha nunca cruza a ponte).
 * O backup roda sempre que o app fecha; esta é a configuração persistida em
 * `backup-automatico.json` (pasta + senha cifrada), fora do `config.json`. */
export interface ConfigBackupAutomatico {
  ativo: boolean
  pasta: string | null
  /** Quantidade de cópias automáticas mantidas na pasta (padrão 30). */
  manterCopias: number
  temSenha: boolean
  ultimaExecucao: string | null
  ultimoErro: string | null
}

export interface DefinirConfigBackupAutomatico {
  ativo?: boolean
  pasta?: string | null
  manterCopias?: number
  /** Nova senha a guardar cifrada; omitir mantém a atual. */
  senha?: string
  limparSenha?: boolean
}

export interface BackupParaRestaurar {
  caminho: string
  nome: string
  /** O envelope usa senha (`scrypt`); `false` quando `kdf: none`. */
  protegido: boolean
  criadoEm?: string
  versaoApp?: string
}

export interface PreRestauracaoInfo {
  nome: string
  criadoEm: string
}

/** ----- Gerenciador de usuários do banco ----- */

export interface PrivilegioServidor {
  /** Nome canônico maiúsculo (ex.: SELECT, BINLOG ADMIN, BACKUP_ADMIN). */
  nome: string
  /** Contexto original do SHOW PRIVILEGES (ex.: Tables, Databases). */
  contexto: string
  /** Comentário original do SHOW PRIVILEGES. */
  comentario: string
}

export interface ListasPrivilegios {
  /** Privilégios globais (todos, menos USAGE/PROXY). */
  globais: string[]
  /** Aplicáveis a `db.*`. */
  banco: string[]
  /** Aplicáveis a `db.tabela` (tabelas/views). */
  objeto: string[]
  /** Aplicáveis a `db.tabela.coluna` (SELECT/INSERT/UPDATE/REFERENCES). */
  coluna: string[]
  /** Aplicáveis a PROCEDURE/FUNCTION `db.rotina`. */
  rotina: string[]
}

export type TipoEscopoPrivilegio =
  | 'banco'
  | 'objeto'
  | 'coluna'
  | 'procedure'
  | 'function'

export interface EscopoPrivilegio {
  tipo: TipoEscopoPrivilegio
  banco: string
  objeto?: string
  coluna?: string
}

export interface PrivilegioEscopo {
  escopo: EscopoPrivilegio
  privilegios: string[]
}

export interface PrivilegiosUsuario {
  globais: string[]
  escopos: PrivilegioEscopo[]
}

export interface ContaUsuario {
  usuario: string
  host: string
}

export interface UsuarioBancoLista extends ContaUsuario {
  plugin: string
}

export interface ListaUsuariosBanco {
  usuarios: UsuarioBancoLista[]
  privilegios: PrivilegioServidor[]
  versao: string
  usuarioAtual: ContaUsuario | null
  plugins: string[]
  mariaDb: boolean
  /** Se o servidor aceita trocar plugin com senha em texto (MySQL 5.7+/MariaDB 10.4+). */
  suportaPlugin: boolean
}

export interface DadosContaUsuario extends ContaUsuario {
  plugin: string
  maxQueriesPorHora: number
  maxUpdatesPorHora: number
  maxConexoesPorHora: number
  maxConexoesUsuario: number
}

export interface DetalhesUsuarioBanco {
  conta: DadosContaUsuario
  privilegios: PrivilegiosUsuario
}

export interface SalvarUsuarioBancoPedido {
  /** Conta antes da edição; `null` cria uma conta nova. */
  original: ContaUsuario | null
  usuario: string
  host: string
  plugin: string
  /** Nova senha; ausente/vazia mantém a atual (ou deixa vazia ao criar). */
  senha?: string
  maxQueriesPorHora: number
  maxUpdatesPorHora: number
  maxConexoesPorHora: number
  maxConexoesUsuario: number
  privilegios: PrivilegiosUsuario
}

export interface ApiOhMySql {
  perfis: {
    listar: () => Promise<Resposta<PerfilPublico[]>>
    salvar: (perfil: Perfil) => Promise<Resposta<PerfilPublico>>
    duplicar: (id: string) => Promise<Resposta<PerfilPublico>>
    remover: (id: string) => Promise<Resposta<void>>
    pastas: () => Promise<Resposta<PastaConexao[]>>
    salvarPasta: (entrada: EntradaPastaConexao) => Promise<Resposta<PastaConexao>>
    removerPasta: (id: string) => Promise<Resposta<void>>
    mover: (id: string, pastaId: string | null) => Promise<Resposta<PerfilPublico | null>>
  }
  conexoes: {
    testar: (perfil: Perfil) => Promise<Resposta<SessaoInfo>>
    /** Abre o seletor de arquivo para CA/certificado/chave (PEM). */
    escolherPem: () => Promise<Resposta<{ caminho: string; nome: string } | null>>
    /** Conecta com o TLS do perfil e devolve versão/cifra/certificado. */
    diagnosticoTls: (perfil: Perfil) => Promise<Resposta<DiagnosticoTls>>
    bancos: (perfil: Perfil) => Promise<Resposta<string[]>>
    abrir: (perfil: Perfil, conexaoId?: string) => Promise<Resposta<SessaoInfo>>
    fechar: (perfilId: string) => Promise<Resposta<void>>
    ativas: () => Promise<Resposta<string[]>>
    /** Avisa quando a sessão cai (rede/túnel); devolve o cancelador. */
    aoPerder: (callback: (dados: ConexaoPerdida) => void) => () => void
  }
  designer: {
    estrutura: (
      perfilId: string,
      banco: string,
      tabela: string
    ) => Promise<Resposta<EstruturaDesign>>
  }
  schema: {
    bancos: (perfilId: string) => Promise<Resposta<string[]>>
    criarBanco: (perfilId: string, nome: string) => Promise<Resposta<string>>
    objetos: (
      perfilId: string,
      banco: string,
      forcar?: boolean
    ) => Promise<Resposta<ObjetoBanco[]>>
    prefetch: (perfilId: string, bancos: string[]) => Promise<Resposta<boolean>>
    /** Descarta o cache de objetos da conexão (reconexão/recarga manual). */
    invalidar: (perfilId: string) => Promise<Resposta<null>>
    /** Rotinas/eventos/triggers, carregados depois das tabelas. */
    complementos: (
      perfilId: string,
      banco: string,
      forcar?: boolean
    ) => Promise<Resposta<ObjetoBanco[]>>
    /** Nomes dos parâmetros por rotina (assinatura para completar chamadas). */
    parametrosRotinas: (
      perfilId: string,
      banco: string
    ) => Promise<Resposta<Record<string, string[]>>>
    /** Estado global do event_scheduler (ON/OFF/DISABLED). */
    eventScheduler: (perfilId: string) => Promise<Resposta<string | null>>
    /** Contadores de linhas por tabela, consultados em segundo plano. */
    contagens: (
      perfilId: string,
      banco: string,
      forcar?: boolean
    ) => Promise<Resposta<Record<string, ContagemTabela>>>
    colunas: (perfilId: string, banco: string, tabela: string) => Promise<Resposta<ColunaTabela[]>>
    completacao: (perfilId: string, banco: string) => Promise<Resposta<EsquemaCompletacao>>
    detalhes: (
      perfilId: string,
      banco: string,
      tabela: string
    ) => Promise<Resposta<DetalhesTabela>>
    definicao: (
      perfilId: string,
      banco: string,
      tipo: TipoObjeto,
      nome: string
    ) => Promise<Resposta<string>>
    /** Localiza uma função/procedure e se o usuário pode editá-la. */
    rotina: (
      perfilId: string,
      banco: string,
      nome: string
    ) => Promise<Resposta<RotinaLocalizada | null>>
  }
  debug: {
    preparar: (perfilId: string) => Promise<Resposta<{ schema: string }>>
    converterTrigger: (
      perfilId: string,
      banco: string,
      rotina: string
    ) => Promise<Resposta<TriggerConvertida>>
    lerLinhaTrigger: (
      perfilId: string,
      banco: string,
      tabela: string,
      where: string,
      sets: Array<{ coluna: string; expressao: string }>
    ) => Promise<Resposta<LinhaTriggerDml>>
    executar: (pedido: PedidoTrace) => Promise<Resposta<ResultadoTrace>>
    iniciar: (
      pedido: PedidoInicioDebug
    ) => Promise<Resposta<ResultadoInicioDebug>>
    estado: (sessaoId: string, depoisDe?: number) => Promise<Resposta<EstadoDebug>>
    comando: (
      sessaoId: string,
      acao: AcaoDebug,
      linha?: number,
      modulo?: string,
      ocorrencia?: number
    ) => Promise<Resposta<null>>
    breakpoints: (
      sessaoId: string,
      breakpoints: BreakpointDebug[]
    ) => Promise<Resposta<null>>
    blackbox: (sessaoId: string, padroes: string[]) => Promise<Resposta<null>>
    avaliar: (
      sessaoId: string,
      expressao: string
    ) => Promise<Resposta<AvaliacaoDebug>>
    /** Avalia uma expressão e aplica o valor na variável local indicada. */
    editar: (
      sessaoId: string,
      nome: string,
      expressao: string
    ) => Promise<Resposta<AvaliacaoDebug>>
    /** Liga/desliga um breakpoint de dados (variável observada). */
    dado: (
      sessaoId: string,
      modulo: string,
      variavel: string,
      ativo: boolean
    ) => Promise<Resposta<null>>
    /** Liga/desliga READ UNCOMMITTED na conexão principal e nas abas. */
    leituraNaoConfirmada: (
      perfilId: string,
      ativo: boolean
    ) => Promise<Resposta<null>>
    restaurar: (
      perfilId: string,
      banco: string,
      rotina: string,
      tipo?: TipoRotina
    ) => Promise<Resposta<ResultadoRestauracaoDebug>>
    encerrar: (sessaoId: string) => Promise<Resposta<null>>
    /** Abre (ou reaproveita) a janela separada do debugger. */
    abrirJanela: (pedido: PedidoJanelaDebug) => Promise<Resposta<null>>
    /** Pedido pendente da janela de debug (chamado no arranque da janela). */
    pedidoJanela: () => Promise<Resposta<PedidoJanelaDebug | null>>
    /** Atualiza a janela quando outra rotina é aberta no mesmo processo. */
    aoPedidoJanela: (ouvinte: (pedido: PedidoJanelaDebug) => void) => () => void
    /** Informa ao main qual sessão está ativa na janela (para fechar com segurança). */
    janelaSessao: (sessaoId: string | null) => void
    /** Fecha a janela de debug depois que o renderer já encerrou a sessão. */
    fecharJanela: () => void
    /** Traz a janela principal para frente (alternar para o editor). */
    focarPrincipal: () => void
    /** Traz a janela de debug para frente (alternar para o debugger). */
    focarJanela: () => void
    /** Atualiza o estado mostrado na janela principal (debug window). */
    janelaStatus: (status: StatusJanelaDebug | null) => void
    /** Consulta o estado atual ao carregar a janela principal. */
    statusJanela: () => Promise<Resposta<StatusJanelaDebug | null>>
    /** Recebe mudanças de estado da janela de debug. */
    aoStatusJanela: (
      ouvinte: (status: StatusJanelaDebug | null) => void
    ) => () => void
    /** Recebe, ao clicar em Monitor, o contexto para reativar no editor. */
    aoVoltarPrincipal: (
      ouvinte: (status: StatusJanelaDebug) => void
    ) => () => void
    /** Avisa quando a janela de debug ficou visível na tela. */
    aoJanelaMostrada: (ouvinte: () => void) => () => void
    /** Envia breakpoints alterados na janela para a janela principal. */
    salvarBreakpointsJanela: (
      chave: string,
      breakpoints: BreakpointDebug[]
    ) => void
    /** Recebe, na janela principal, os breakpoints alterados na janela de debug. */
    aoBreakpointsJanela: (
      ouvinte: (dados: {
        chave: string
        breakpoints: BreakpointDebug[]
      }) => void
    ) => () => void
  }
  consulta: {
    executar: (pedido: PedidoConsulta) => Promise<Resposta<ResultadoConsulta>>
    /** Script de arquivo com DDL: snapshots de rotinas/triggers/views/eventos. */
    executarScriptSeguro: (
      pedido: PedidoConsulta
    ) => Promise<Resposta<ResultadoConsulta>>
    cancelar: (
      perfilId: string,
      abaId?: string
    ) => Promise<Resposta<ResultadoCancelamento>>
    /** Libera a conexão dedicada de uma aba de script fechada. */
    fecharAba: (perfilId: string, abaId: string) => Promise<Resposta<void>>
    /** Progresso ao vivo de execuções em lote (prévia, tempos e contagens). */
    aoProgressoLote: (
      ouvinte: (progresso: ProgressoLoteConsulta) => void
    ) => () => void
  }
  ssh: {
    escolherChave: () => Promise<Resposta<{ caminho: string; nome: string } | null>>
    iniciarEncaminhamento: (
      conexaoId: string,
      pedido: PedidoEncaminhamento
    ) => Promise<Resposta<EncaminhamentoAtivo>>
    pararEncaminhamento: (conexaoId: string) => Promise<Resposta<void>>
    iniciarEncaminhamentoRegistrado: (
      conexaoId: string,
      id: string
    ) => Promise<Resposta<EncaminhamentoAtivo>>
    pararEncaminhamentoRegistrado: (
      conexaoId: string,
      id: string
    ) => Promise<Resposta<void>>
    estadoEncaminhamento: (
      conexaoId: string
    ) => Promise<Resposta<{ host: string; porta: number } | null>>
    /** Abre o terminal do sistema já conectado pelo SSH da sessão (ou do perfil). */
    abrirTerminal: (conexaoId: string, perfilId?: string) => Promise<Resposta<void>>
    /** Comando `ssh` da sessão (jump + credenciais + forwards ativos), para copiar. */
    comandoTerminal: (conexaoId: string, perfilId?: string) => Promise<Resposta<string>>
  }
  atualizacoes: {
    estado: () => Promise<Resposta<EstadoAtualizacao>>
    verificar: () => Promise<Resposta<EstadoAtualizacao>>
    baixar: () => Promise<Resposta<void>>
    instalar: () => Promise<Resposta<void>>
    pular: (versao: string) => Promise<Resposta<void>>
    abrirPagina: () => Promise<Resposta<void>>
    /** Notas da versão em execução, lidas do CHANGELOG empacotado. */
    novidades: () => Promise<Resposta<NotasVersao | null>>
    /** Evento do menu Ajuda → O que há de novo? */
    aoAbrirNovidades: (ouvinte: () => void) => () => void
    aoMudar: (ouvinte: (estado: EstadoAtualizacao) => void) => () => void
  }
  exportar: {
    grade: (pedido: PedidoExportacao) => Promise<Resposta<string | null>>
  }
  importar: {
    escolherArquivo: () => Promise<Resposta<ArquivoImportacao | null>>
    sql: (pedido: PedidoImportacao) => Promise<Resposta<ResultadoImportacao>>
    cancelar: (perfilId: string) => Promise<Resposta<ResultadoCancelamento>>
    aoProgresso: (ouvinte: (progresso: ProgressoImportacao) => void) => () => void
    escolherArquivoCsv: () => Promise<Resposta<ArquivoCsv | null>>
    previaCsv: (pedido: PedidoPreviaCsv) => Promise<Resposta<PreviaCsv>>
    csv: (pedido: PedidoImportarCsv) => Promise<Resposta<ResultadoImportacaoCsv>>
    cancelarCsv: (perfilId: string) => Promise<Resposta<boolean>>
    aoProgressoCsv: (
      ouvinte: (progresso: ProgressoImportacaoCsv) => void
    ) => () => void
  }
  copiar: {
    banco: (pedido: PedidoCopiarBanco) => Promise<Resposta<ResultadoCopiaBanco>>
    cancelar: () => Promise<Resposta<void>>
    aoProgresso: (ouvinte: (progresso: ProgressoDump) => void) => () => void
  }
  dump: {
    banco: (pedido: PedidoDumpBanco) => Promise<Resposta<ResultadoDump>>
    insercoes: (pedido: PedidoInsertsResultado) => Promise<Resposta<string | null>>
    cancelar: () => Promise<Resposta<void>>
    aoProgresso: (ouvinte: (progresso: ProgressoDump) => void) => () => void
  }
  diagnostico: {
    banco: (pedido: PedidoDiagnosticoBanco) => Promise<Resposta<ResultadoDiagnosticoBanco>>
    manutencao: (
      pedido: PedidoManutencaoTabelas
    ) => Promise<Resposta<ResultadoManutencaoTabelas>>
    cancelar: () => Promise<Resposta<void>>
    aoProgresso: (ouvinte: (progresso: ProgressoDiagnostico) => void) => () => void
  }
  flush: {
    estado: (conexaoId: string) => Promise<Resposta<EstadoFlushServidor>>
    executar: (
      pedido: PedidoFlushServidor
    ) => Promise<Resposta<ResultadoFlushServidor>>
    destravar: (conexaoId: string) => Promise<Resposta<ResultadoDestravarFlush>>
    cancelar: () => Promise<Resposta<void>>
  }
  processos: {
    listar: (conexaoId: string) => Promise<Resposta<ProcessoLista[]>>
    matar: (
      pedido: PedidoKillProcesso
    ) => Promise<Resposta<ResultadoKillProcesso>>
  }
  edicao: {
    estrutura: (
      perfilId: string,
      banco: string,
      tabela: string
    ) => Promise<Resposta<EstruturaEdicao>>
    aplicar: (pedido: PedidoEdicao) => Promise<Resposta<ResultadoEdicao>>
    previa: (pedido: PedidoEdicao) => Promise<Resposta<PreviaEdicao>>
    /** Hex completo de uma célula BLOB localizada pela chave primária. */
    valorCelula: (
      perfilId: string,
      banco: string,
      tabela: string,
      coluna: string,
      chave: LinhaChave,
      prefixoHex?: string
    ) => Promise<Resposta<{ hex: string | null } | null>>
  }
  historico: {
    listar: (perfilId: string) => Promise<Resposta<HistoricoOperacao[]>>
    anexar: (
      perfilId: string,
      item: HistoricoOperacao
    ) => Promise<Resposta<HistoricoOperacao[]>>
    limpar: (perfilId: string) => Promise<Resposta<void>>
  }
  favoritos: {
    listar: () => Promise<Resposta<Favorito[]>>
    salvar: (entrada: EntradaFavorito) => Promise<Resposta<Favorito>>
    atualizarSql: (id: string, sql: string) => Promise<Resposta<Favorito | null>>
    remover: (id: string) => Promise<Resposta<void>>
    pastas: () => Promise<Resposta<PastaFavorito[]>>
    salvarPasta: (entrada: EntradaPastaFavorito) => Promise<Resposta<PastaFavorito>>
    removerPasta: (id: string) => Promise<Resposta<void>>
    mover: (favoritoId: string, pastaId: string | null) => Promise<Resposta<Favorito | null>>
  }
  app: {
    /** Versão do app, lida de `package.json` pelo Electron no processo principal. */
    versao: string
    /** Avisa o processo principal que a restauração terminou. */
    pronto: () => void
    /** Escala a interface (o editor compensa para manter o tamanho próprio). */
    zoom: (tamanhoInterface: number) => void
    /** Reinicia o app (após importar um backup). */
    reiniciar: () => void
  }
  backup: {
    exportar: (senha: string) => Promise<Resposta<{ caminho: string } | null>>
    escolherArquivoRestaurar: () => Promise<Resposta<BackupParaRestaurar | null>>
    importarArquivo: (
      caminho: string,
      senha: string
    ) => Promise<Resposta<ResumoBackup>>
    escolherPasta: () => Promise<Resposta<string | null>>
    automaticoObter: () => Promise<Resposta<ConfigBackupAutomatico>>
    automaticoDefinir: (
      parcial: DefinirConfigBackupAutomatico
    ) => Promise<Resposta<ConfigBackupAutomatico>>
    automaticoExecutarAgora: () => Promise<Resposta<{ caminho: string } | null>>
    preRestauracoesObter: () => Promise<Resposta<PreRestauracaoInfo[]>>
    preRestauracaoVoltar: () => Promise<Resposta<ResumoBackup>>
  }
  arquivo: {
    abrir: () => Promise<Resposta<ArquivoSql | null>>
    salvar: (pedido: PedidoSalvarArquivo) => Promise<Resposta<ArquivoSalvo | null>>
  }
  areaTransferencia: {
    /** Lê o texto da área de transferência para colar na grade. */
    lerTexto: () => Promise<string>
    /** Copia texto pelo processo principal (não exige foco na janela). */
    escreverTexto: (texto: string) => Promise<boolean>
  }
  workspace: {
    salvar: (estado: WorkspaceSalvo) => void
    /** Gravação síncrona usada ao fechar a janela. */
    salvarAgora: (estado: WorkspaceSalvo) => void
    carregar: () => Promise<Resposta<WorkspaceCarregado>>
    limpar: () => Promise<Resposta<void>>
  }
  abasConexao: {
    /** Snapshot salvo do perfil, ou null quando nunca salvou. */
    obter: (perfilId: string) => Promise<Resposta<AbasConexaoSalvas | null>>
    salvar: (
      perfilId: string,
      dados: Omit<AbasConexaoSalvas, 'salvoEm'>
    ) => Promise<Resposta<AbasConexaoSalvas>>
    /** Esquece as abas salvas do perfil (as abertas não são afetadas). */
    limpar: (perfilId: string) => Promise<Resposta<void>>
    /** Mapa perfilId → `salvoEm`, para marcar as abas com snapshot guardado. */
    resumo: () => Promise<Resposta<Record<string, string>>>
  }
  idioma: {
    obter: () => Promise<Resposta<string>>
    definir: (idioma: string) => Promise<Resposta<void>>
  }
  config: {
    obter: () => Promise<Resposta<Preferencias>>
    definir: (parcial: Partial<Preferencias>) => Promise<Resposta<void>>
  }
  usuarios: {
    listar: (perfilId: string) => Promise<Resposta<ListaUsuariosBanco>>
    detalhes: (
      perfilId: string,
      usuario: string,
      host: string
    ) => Promise<Resposta<DetalhesUsuarioBanco>>
    salvar: (
      perfilId: string,
      pedido: SalvarUsuarioBancoPedido
    ) => Promise<Resposta<DetalhesUsuarioBanco>>
    remover: (perfilId: string, usuario: string, host: string) => Promise<Resposta<void>>
  }
  seletorArquivo: {
    /** Seletor abrir/salvar no tema do app, dirigido pelo processo principal. */
    aoPedir: (callback: (pedido: PedidoSeletorArquivo) => void) => () => void
    responder: (id: string, caminho: string | null) => Promise<void>
    listar: (diretorio: string) => Promise<Resposta<ListagemSeletorArquivo>>
    existe: (caminho: string) => Promise<Resposta<boolean>>
    resolver: (
      caminho: string,
      diretorio: string
    ) => Promise<Resposta<CaminhoSeletorResolvido | null>>
    criarPasta: (diretorio: string, nome: string) => Promise<Resposta<string>>
  }
  mensagem: {
    /** Diálogos pedidos pelo processo principal, para mostrar no tema do app. */
    aoPedir: (callback: (pedido: PedidoMensagemApp) => void) => () => void
    responder: (id: string, indice: number) => Promise<void>
  }
  temas: {
    listar: () => Promise<Resposta<TemasDisponiveis>>
    /** Importa (e persiste) o tema de um arquivo .json/.vsix ou de uma extensão instalada. */
    carregar: (caminho: string, nome?: string) => Promise<Resposta<Tema>>
    importarArquivo: () => Promise<Resposta<Tema | null>>
    /** Salva um tema criado no editor interno. */
    salvar: (tema: Tema) => Promise<Resposta<Tema>>
    remover: (id: string) => Promise<Resposta<void>>
  }
}
