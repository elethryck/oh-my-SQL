import net from 'node:net'
import { Client, type ClientChannel, type ConnectConfig } from 'ssh2'
import type { EncaminhamentoAtivo, EncaminhamentoSsh, SshConfig } from '../../shared/tipos'
import { traduzir } from '../../shared/i18n'
import { idiomaAtual } from '../config'
import { verificarChaveSsh } from './ssh-known-hosts'

interface Destino {
  host: string
  porta: number
}

export interface TunelSsh {
  /** Endpoint privado usado pelo mysql2. */
  host: string
  porta: number
  /** Porta local exposta para o ERP/outros clientes, quando ativa. */
  exposto?: { host: string; porta: number }
  /** Última falha ao encaminhar para o banco (para diagnóstico na UI). */
  ultimoErroEncaminhamento: string | null
  iniciarExposicao: (host: string, porta: number) => Promise<{ host: string; porta: number }>
  pararExposicao: () => Promise<void>
  /** Liga um encaminhamento pré-cadastrado (`-L` ou `-R`) pelo id. */
  iniciarEncaminhamento: (enc: EncaminhamentoSsh) => Promise<EncaminhamentoAtivo>
  pararEncaminhamento: (id: string) => Promise<void>
  encaminhamentosAtivos: () => EncaminhamentoAtivo[]
  fechar: () => Promise<void>
}

/** `canal.destroy()` pode lançar do finalize do zlib; nunca propaga. */
function destruirCanal(canal: ClientChannel): void {
  try {
    canal.destroy()
  } catch {
    // Canal já encerrado (disconnect em curso): nada a fazer.
  }
}

/**
 * Caminho do agente SSH do sistema. No Windows usamos o pipe do OpenSSH
 * (o Pageant pode ser configurado no futuro); nos demais, o `ssh-agent`
 * anunciado por `SSH_AUTH_SOCK`.
 */
function caminhoAgente(): string | undefined {
  const anunciado = process.env.SSH_AUTH_SOCK?.trim()
  if (anunciado) return anunciado
  if (process.platform === 'win32') return '\\\\.\\pipe\\openssh-ssh-agent'
  return undefined
}

function opcoes(ssh: SshConfig): ConnectConfig {
  if (!ssh.host.trim()) throw new Error(traduzir(idiomaAtual(), 'error.sshHostEmpty'))
  if (!ssh.usuario.trim()) throw new Error(traduzir(idiomaAtual(), 'error.sshUserEmpty'))

  const base: ConnectConfig = {
    host: ssh.host.trim(),
    port: Number(ssh.porta) || 22,
    username: ssh.usuario.trim(),
    readyTimeout: 20_000,
    keepaliveInterval: 10_000,
    keepaliveCountMax: 3,
    // Compressão zlib do canal SSH: em dumps e resultados grandes (texto)
    // reduz bastante o tráfego — o protocolo MySQL do mysql2 não comprime.
    algorithms: {
      compress: ['zlib@openssh.com', 'zlib', 'none']
    },
    // Verificação de chave do host contra `~/.ssh/known_hosts`; host
    // desconhecido pergunta (fingerprint SHA-256) e chave trocada é recusada.
    hostVerifier: (chave: Buffer, verificar: (ok: boolean) => void): void => {
      void verificarChaveSsh(
        ssh.host.trim(),
        Number(ssh.porta) || 22,
        Buffer.from(chave)
      )
        .then(verificar)
        .catch(() => verificar(false))
    }
  }

  if (ssh.autenticacao === 'agente') {
    const agente = caminhoAgente()
    if (!agente) throw new Error(traduzir(idiomaAtual(), 'error.sshNoAgent'))
    return { ...base, agent: agente }
  }

  if (ssh.autenticacao === 'chave') {
    if (!ssh.chave?.trim()) throw new Error(traduzir(idiomaAtual(), 'error.sshNoKey'))
    return {
      ...base,
      privateKey: ssh.chave,
      passphrase: ssh.passphrase || undefined
    }
  }

  if (!ssh.senha) throw new Error(traduzir(idiomaAtual(), 'error.sshNoPassword'))
  // Alguns bastions só oferecem `keyboard-interactive` (é o que o OpenSSH
  // chama de "password" no prompt); respondemos os prompts com a senha.
  return { ...base, password: ssh.senha, tryKeyboard: true }
}

function conectar(ssh: SshConfig, sock?: net.Socket | ClientChannel): Promise<Client> {
  const cliente = new Client()
  const config = opcoes(ssh)

  return new Promise<Client>((resolve, reject) => {
    const falhar = (erro: Error): void => {
      cliente.removeListener('ready', pronto)
      // Rejeita ANTES de destruir: o destroy do ssh2 pode lançar do finalize
      // do zlib (`Invalid Zlib instance`) e, se lançasse antes do reject, a
      // promise nunca assentaria — a interface ficava em "conectando" para
      // sempre (auth errada no jump).
      // O usuário viu o diálogo de chave trocada; o erro do ssh2 é técnico.
      reject(
        /host denied|verification failed/i.test(erro.message)
          ? new Error(traduzir(idiomaAtual(), 'error.sshHostKeyRejected'))
          : erro
      )
      try {
        cliente.destroy()
      } catch {
        // Teardown já encerrado; a falha de autenticação já foi entregue.
      }
    }
    const pronto = (): void => {
      cliente.removeListener('error', falhar)
      // Erros posteriores são tratados pelos canais/forwardOut.
      cliente.on('error', () => undefined)
      resolve(cliente)
    }

    cliente.once('ready', pronto)
    cliente.once('error', falhar)

    if (config.password) {
      cliente.on(
        'keyboard-interactive',
        (
          _nome: string,
          _instrucoes: string,
          _idioma: string,
          prompts: Array<{ prompt: string; echo?: boolean }>,
          finalizar: (respostas: string[]) => void
        ) => {
          finalizar(prompts.map(() => config.password as string))
        }
      )
    }

    if (sock) {
      delete config.host
      delete config.port
      cliente.connect({ ...config, sock })
    } else {
      cliente.connect(config)
    }
  })
}

/**
 * `forwardOut` sem timeout: se o destino (SSH do banco) não responde ao
 * pedido de canal, o callback nunca volta e a abertura trava para sempre.
 * O timeout espelha o `readyTimeout` da autenticação (20 s).
 */
function abrirCanalComTimeout(
  cliente: Client,
  host: string,
  porta: number
): Promise<ClientChannel> {
  return new Promise<ClientChannel>((resolve, reject) => {
    const temporizador = setTimeout(() => {
      reject(
        new Error(
          traduzir(idiomaAtual(), 'error.sshForwardTimeout', {
            host,
            porta: String(porta)
          })
        )
      )
    }, 20_000)
    temporizador.unref?.()

    cliente.forwardOut('127.0.0.1', 0, host, porta, (erro, stream) => {
      clearTimeout(temporizador)
      if (erro) reject(erro)
      else resolve(stream)
    })
  })
}

async function abrirClientes(ssh: SshConfig): Promise<Client[]> {
  if (!ssh.jump || ssh.jumpAtivo === false) {
    return [await conectar(ssh)]
  }

  const pulo = await conectar(ssh.jump)

  try {
    const canal = await abrirCanalComTimeout(
      pulo,
      ssh.host,
      Number(ssh.porta) || 22
    )

    return [pulo, await conectar(ssh, canal)]
  } catch (erro) {
    pulo.end()
    throw erro
  }
}

type AvisoFalha = (mensagem: string) => void

function encaminhar(
  final: Client,
  destino: Destino,
  socket: net.Socket,
  aoFalhar: AvisoFalha
): void {
  final.forwardOut(
    '127.0.0.1',
    0,
    destino.host,
    destino.porta,
    (erro, canal) => {
      if (erro) {
        const mensagem = `falha ao encaminhar para ${destino.host}:${destino.porta}: ${erro.message}`
        aoFalhar(mensagem)
        socket.destroy()
        return
      }

      socket.pipe(canal).pipe(socket)
      canal.on('error', (falha: Error) => {
        aoFalhar(`canal SSH para ${destino.host}:${destino.porta} falhou: ${falha.message}`)
        socket.destroy()
      })
      socket.on('error', () => destruirCanal(canal))
      canal.on('close', () => socket.destroy())
    }
  )
}

function criarServidor(
  final: Client,
  destino: Destino,
  host: string,
  porta: number,
  aoFalhar: AvisoFalha
): Promise<net.Server> {
  return new Promise((resolve, reject) => {
    const servidor = net.createServer((socket) =>
      encaminhar(final, destino, socket, aoFalhar)
    )

    const falhar = (erro: Error): void => {
      servidor.removeListener('listening', pronto)
      reject(erro)
    }
    const pronto = (): void => {
      servidor.removeListener('error', falhar)
      servidor.on('error', () => undefined)
      resolve(servidor)
    }

    servidor.once('error', falhar)
    servidor.once('listening', pronto)
    servidor.listen(porta, host)
  })
}

function portaLivre(host: string, porta: number): Promise<boolean> {
  return new Promise((resolve) => {
    const sonda = net.createServer()
    sonda.once('error', () => resolve(false))
    sonda.once('listening', () => sonda.close(() => resolve(true)))
    sonda.listen(porta, host)
  })
}

/**
 * Porta em uso na escuta configurada: em vez de falhar o encaminhamento,
 * procura a próxima livre (até +100) e usa essa. A efetiva volta em
 * `portaEscuta` para a interface mostrar a troca.
 */
async function proximaPortaLivre(host: string, porta: number): Promise<number | null> {
  for (let candidata = porta + 1; candidata <= Math.min(65535, porta + 100); candidata++) {
    if (await portaLivre(host, candidata)) return candidata
  }
  return null
}

function fecharServidor(servidor: net.Server): Promise<void> {
  return new Promise((resolve) => {
    ;(servidor as net.Server & { closeAllConnections?: () => void }).closeAllConnections?.()
    servidor.close(() => resolve())
  })
}

export async function abrirTunelSsh(ssh: SshConfig, destino: Destino): Promise<TunelSsh> {
  const clientes = await abrirClientes(ssh)
  const final = clientes[clientes.length - 1]

  let ultimoErro: string | null = null
  const registrarFalha: AvisoFalha = (mensagem) => {
    ultimoErro = mensagem
    console.error('[ssh] ' + mensagem)
  }

  let interno: net.Server
  try {
    interno = await criarServidor(final, destino, '127.0.0.1', 0, registrarFalha)
  } catch (erro) {
    for (const cliente of clientes) cliente.end()
    throw erro
  }

  const endereco = interno.address() as net.AddressInfo

  interface Ativo {
    enc: EncaminhamentoSsh
    portaEscuta: number
    servidor?: net.Server
  }
  const ativos = new Map<string, Ativo>()
  // `-R`: a conexão chega pelo canal reverso; o destino local vem da porta
  // de escuta requisitada (destIP/destPort da conexão reconhecem o alvo).
  const remotos = new Map<string, Ativo>()
  const chaveRemota = (host: string, porta: number): string => `${host}:${porta}`

  final.on('tcp connection', (info, accept) => {
    const alvo = remotos.get(chaveRemota(info.destIP, info.destPort))
    if (!alvo) return
    let canal: ClientChannel
    try {
      canal = accept()
    } catch {
      return
    }
    const local = net.connect(alvo.enc.destinoPorta, alvo.enc.destinoHost)
    local.on('error', (erro) => {
      registrarFalha(
        `falha ao encaminhar reverso para ${alvo.enc.destinoHost}:${alvo.enc.destinoPorta}: ${erro.message}`
      )
      try {
        canal.end()
      } catch {
        // Canal já encerrado.
      }
    })
    canal.pipe(local)
    local.pipe(canal)
    canal.on('error', () => local.destroy())
    local.on('close', () => {
      try {
        canal.end()
      } catch {
        // Canal já encerrado.
      }
    })
    canal.on('close', () => local.destroy())
  })

  function infoDe(ativo: Ativo): EncaminhamentoAtivo {
    return { ...ativo.enc, portaEscuta: ativo.portaEscuta }
  }

  const pararAtivo = async (ativo: Ativo): Promise<void> => {
    if (ativo.enc.tipo === 'R') {
      remotos.delete(chaveRemota(ativo.enc.escutaHost, ativo.portaEscuta))
      await new Promise<void>((resolve) => {
        final.unforwardIn(ativo.enc.escutaHost, ativo.portaEscuta, () => resolve())
      }).catch(() => undefined)
    }
    if (ativo.servidor) await fecharServidor(ativo.servidor).catch(() => undefined)
  }

  const iniciarEncaminhamento = async (
    enc: EncaminhamentoSsh
  ): Promise<EncaminhamentoAtivo> => {
    const portaEscuta = Number(enc.escutaPorta)
    const portaDestino = Number(enc.destinoPorta)
    const minima = enc.tipo === 'R' ? 0 : 1
    if (
      !Number.isInteger(portaEscuta) ||
      portaEscuta < minima ||
      portaEscuta > 65535 ||
      !Number.isInteger(portaDestino) ||
      portaDestino < 1 ||
      portaDestino > 65535 ||
      !enc.destinoHost?.trim()
    ) {
      throw new Error(
        traduzir(idiomaAtual(), 'error.sshTunnelPort', { porta: String(enc.escutaPorta) })
      )
    }
    const normalizado: EncaminhamentoSsh = {
      ...enc,
      escutaHost: (enc.escutaHost ?? '').trim() || '127.0.0.1',
      escutaPorta: portaEscuta,
      destinoHost: enc.destinoHost.trim(),
      destinoPorta: portaDestino
    }
    const anterior = ativos.get(normalizado.id)
    if (
      anterior &&
      anterior.enc.tipo === normalizado.tipo &&
      anterior.enc.escutaHost === normalizado.escutaHost &&
      anterior.enc.escutaPorta === normalizado.escutaPorta &&
      anterior.enc.destinoHost === normalizado.destinoHost &&
      anterior.enc.destinoPorta === normalizado.destinoPorta
    ) {
      return infoDe(anterior)
    }

    let ativo: Ativo
    try {
      if (normalizado.tipo === 'L') {
        const destino = { host: normalizado.destinoHost, porta: normalizado.destinoPorta }
        let servidor: net.Server
        try {
          servidor = await criarServidor(
            final,
            destino,
            normalizado.escutaHost,
            normalizado.escutaPorta,
            registrarFalha
          )
        } catch (erroBusca) {
          const codigo = (erroBusca as NodeJS.ErrnoException)?.code
          if (codigo !== 'EADDRINUSE') throw erroBusca
          const livre = await proximaPortaLivre(
            normalizado.escutaHost,
            normalizado.escutaPorta
          )
          if (livre === null) throw erroBusca
          registrarFalha(
            `porta ${normalizado.escutaHost}:${normalizado.escutaPorta} em uso; usando ${livre} no encaminhamento ${normalizado.id}`
          )
          servidor = await criarServidor(
            final,
            destino,
            normalizado.escutaHost,
            livre,
            registrarFalha
          )
        }
        const local = servidor.address() as net.AddressInfo
        ativo = { enc: normalizado, portaEscuta: local.port, servidor }
      } else {
        const pedirRemota = (portaPedido: number): Promise<number> =>
          new Promise<number>((resolve, reject) => {
            const temporizador = setTimeout(
              () => reject(new Error('timeout ao pedir o encaminhamento reverso')),
              20_000
            )
            temporizador.unref?.()
            final.forwardIn(normalizado.escutaHost, portaPedido, (erro, porta) => {
              clearTimeout(temporizador)
              if (erro) reject(erro)
              else resolve(porta)
            })
          })
        let portaRemota: number
        try {
          portaRemota = await pedirRemota(normalizado.escutaPorta)
        } catch (erroBusca) {
          // Porta ocupada no servidor SSH (ou recusada): sobe de uma em uma
          // até o servidor aceitar — mesmo espírito do fallback do -L.
          if (normalizado.escutaPorta === 0) throw erroBusca
          let pedida = normalizado.escutaPorta
          let ultimoErro: unknown = erroBusca
          portaRemota = -1
          for (let tentativa = 0; tentativa < 20; tentativa++) {
            pedida++
            if (pedida > 65535) break
            try {
              portaRemota = await pedirRemota(pedida)
              registrarFalha(
                `porta remota ${normalizado.escutaHost}:${normalizado.escutaPorta} indisponível; usando ${portaRemota} no encaminhamento ${normalizado.id}`
              )
              break
            } catch (erroTentativa) {
              ultimoErro = erroTentativa
            }
          }
          if (portaRemota < 0) throw ultimoErro
        }
        ativo = { enc: normalizado, portaEscuta: portaRemota }
      }
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : String(erro)
      throw new Error(
        traduzir(idiomaAtual(), 'error.sshTunnelPort', {
          porta: String(normalizado.escutaPorta),
          motivo: mensagem
        })
      )
    }

    ativos.set(normalizado.id, ativo)
    if (normalizado.tipo === 'R') {
      remotos.set(chaveRemota(normalizado.escutaHost, ativo.portaEscuta), ativo)
    }
    if (anterior) await pararAtivo(anterior)
    return infoDe(ativo)
  }

  const pararEncaminhamento = async (id: string): Promise<void> => {
    const ativo = ativos.get(id)
    if (!ativo) return
    ativos.delete(id)
    await pararAtivo(ativo)
  }

  const pararTodosEncaminhamentos = async (): Promise<void> => {
    const lista = [...ativos.values()]
    ativos.clear()
    for (const ativo of lista) await pararAtivo(ativo)
  }

  const iniciarExposicao = async (
    host: string,
    porta: number
  ): Promise<{ host: string; porta: number }> => {
    const info = await iniciarEncaminhamento({
      id: '__exposicao__',
      tipo: 'L',
      escutaHost: (host ?? '').trim() || '127.0.0.1',
      escutaPorta: Number(porta),
      destinoHost: destino.host,
      destinoPorta: destino.porta
    })
    return { host: info.escutaHost, porta: info.portaEscuta }
  }

  const pararExposicao = async (): Promise<void> => {
    await pararEncaminhamento('__exposicao__')
  }

  return {
    host: '127.0.0.1',
    porta: endereco.port,
    get exposto() {
      const legado = ativos.get('__exposicao__')
      return legado
        ? { host: legado.enc.escutaHost, porta: legado.portaEscuta }
        : undefined
    },
    get ultimoErroEncaminhamento() {
      return ultimoErro
    },
    iniciarExposicao,
    pararExposicao,
    iniciarEncaminhamento,
    pararEncaminhamento,
    encaminhamentosAtivos: () => [...ativos.values()].map(infoDe),
    async fechar() {
      // `-R` precisa da sessão viva para desvincular a porta no servidor;
      // os `-L` são só servidores locais e fecham depois dos clientes
      // (ordem do comentário anterior sobre o zlib segue valendo).
      for (const ativo of [...ativos.values()].filter((item) => item.enc.tipo === 'R')) {
        remotos.delete(chaveRemota(ativo.enc.escutaHost, ativo.portaEscuta))
        await new Promise<void>((resolve) => {
          final.unforwardIn(ativo.enc.escutaHost, ativo.portaEscuta, () => resolve())
        }).catch(() => undefined)
        ativos.delete(ativo.enc.id)
      }
      // Clientes primeiro, com o zlib ainda vivo: derrubar os servidores
      // locais antes destrói os sockets no meio e o canal tenta finalizar
      // o pacote de close com o zlib já encerrado (`Invalid Zlib instance`
      // não capturado do ssh2). A ordem inversa (final → jump) fecha os
      // canais dentro da sessão do cliente antes do disconnect.
      for (const cliente of [...clientes].reverse()) {
        try {
          cliente.end()
        } catch {
          cliente.destroy()
        }
      }
      await pararTodosEncaminhamentos()
      await fecharServidor(interno).catch(() => undefined)
    }
  }
}
