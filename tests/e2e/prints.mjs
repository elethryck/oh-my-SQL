// Gera os prints do README com o app real. Requer um servidor MySQL/MariaDB
// descartável (OHMY_DEBUG_TEST_PORT) e um sshd local de teste para as capturas
// de SSH. Os arquivos são gravados em docs/prints.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import mysql from 'mysql2/promise'

const PORTA = Number(process.env.OHMY_DEBUG_TEST_PORT ?? '')
const HOST = process.env.OHMY_DEBUG_TEST_HOST ?? '127.0.0.1'
const USUARIO = process.env.OHMY_DEBUG_TEST_USER ?? 'root'
const SENHA = process.env.OHMY_DEBUG_TEST_PASSWORD ?? ''
const SSH_CHAVE = process.env.OHMY_PRINTS_SSH_KEY ?? ''
const SSH_PORTA = Number(process.env.OHMY_PRINTS_SSH_PORT ?? 2223)
const SSH_JUMP_PORTA = Number(process.env.OHMY_PRINTS_SSH_JUMP_PORT ?? 2222)

if (!Number.isFinite(PORTA) || PORTA <= 0) {
  console.error('Defina OHMY_DEBUG_TEST_PORT para gerar os prints.')
  process.exit(1)
}

if (!existsSync(resolve('out/main/index.js'))) {
  console.error('Rode `npm run build` antes de gerar os prints.')
  process.exit(1)
}

const require = createRequire(import.meta.url)
const executable = require('electron')
const pasta = mkdtempSync(join(tmpdir(), 'oh-my-sql-prints-'))
const chave = SSH_CHAVE && existsSync(SSH_CHAVE)
  ? readFileSync(SSH_CHAVE, 'utf8')
  : null

const sshArmazenado = chave
  ? {
      host: HOST,
      porta: SSH_PORTA,
      usuario: process.env.USER || 'elethryck',
      autenticacao: 'chave',
      chaveNome: 'prints_test',
      chaveCifrada: `b64:${Buffer.from(chave, 'utf8').toString('base64')}`,
      exporAoConectar: true,
      exposicaoHost: '127.0.0.1',
      exposicaoPorta: 13310,
      jump: {
        host: HOST,
        porta: SSH_JUMP_PORTA,
        usuario: process.env.USER || 'elethryck',
        autenticacao: 'chave',
        chaveNome: 'prints_test',
        chaveCifrada: `b64:${Buffer.from(chave, 'utf8').toString('base64')}`
      }
    }
  : undefined

const perfilLocal = {
  id: 'prints-local',
  nome: 'Local',
  host: HOST,
  porta: PORTA,
  usuario: USUARIO,
  base: 'ohmy_demo',
  ssl: false,
  senhaAntiga: false,
  cor: '#61afef',
  salvarSenha: true,
  protecao: 'base64'
}

const perfilSsh = {
  id: 'prints-ssh',
  nome: 'SSH Demo (jump)',
  host: HOST,
  porta: PORTA,
  usuario: USUARIO,
  base: 'ohmy_demo',
  ssl: false,
  senhaAntiga: false,
  cor: '#c678dd',
  salvarSenha: true,
  protecao: 'base64',
  ...(sshArmazenado ? { sshArmazenado } : {})
}

const consulta = `SELECT c.id,
       c.nome,
       c.email,
       c.cidade,
       c.status,
       c.valor
  FROM ohmy_demo.demo_clientes c
 WHERE c.status = 'ativo'
 ORDER BY c.nome;`

const workspace = {
  versao: 1,
  conexaoAtiva: 0,
  conexoes: [
    {
      perfilId: perfilLocal.id,
      bancoSelecionado: 'ohmy_demo',
      abas: [
        { tipo: 'consulta', titulo: 'Local Demo', sql: consulta },
        {
          tipo: 'consulta',
          titulo: 'Uppercase',
          sql: `select c.id,
       c.nome,
       c.email,
       c.cidade,
       c.status,
       c.valor
  from ohmy_demo.demo_clientes c
 where c.status = 'ativo'
 order by c.nome;`
        }
      ],
      abaAtiva: 0
    }
  ]
}

writeFileSync(
  join(pasta, 'perfis.json'),
  JSON.stringify({ perfis: [perfilLocal, perfilSsh] }, null, 2),
  'utf8'
)
writeFileSync(join(pasta, 'workspace.json'), JSON.stringify(workspace, null, 2), 'utf8')
writeFileSync(
  join(pasta, 'config.json'),
  JSON.stringify(
    {
      idioma: 'en',
      salvarWorkspace: true,
      restaurarWorkspace: true,
      limiteResultados: 500,
      // Evita o diálogo automático "O que há de novo?" ao abrir a versão atual.
      versaoNovidadesVista: JSON.parse(
        readFileSync(resolve('package.json'), 'utf8')
      ).version
    },
    null,
    2
  ),
  'utf8'
)

const conexao = await mysql.createConnection({
  host: HOST,
  port: PORTA,
  user: USUARIO,
  password: SENHA
})
try {
  await conexao.query('CREATE DATABASE IF NOT EXISTS ohmy_demo')
  await conexao.query('USE ohmy_demo')
  await conexao.query(`
    CREATE TABLE IF NOT EXISTS demo_clientes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nome VARCHAR(80) NOT NULL,
      email VARCHAR(120) NOT NULL,
      cidade VARCHAR(60) NOT NULL,
      status ENUM('ativo','inativo','pendente') NOT NULL DEFAULT 'ativo',
      valor DECIMAL(10,2) NOT NULL DEFAULT 0,
      criado_em DATETIME NOT NULL,
      INDEX idx_status (status)
    ) ENGINE=InnoDB
  `)
  const [linhas] = await conexao.query('SELECT COUNT(*) AS total FROM demo_clientes')
  if (Number(linhas[0]?.total) === 0) {
    await conexao.query(`
      INSERT INTO demo_clientes (nome,email,cidade,status,valor,criado_em) VALUES
      ('Ana Beatriz','ana.beatriz@example.com','São Paulo','ativo',1250.00,'2026-11-02 09:15:00'),
      ('Bruno Costa','bruno.costa@example.com','Campinas','ativo',980.50,'2026-11-03 10:20:00'),
      ('Carla Mendes','carla.mendes@example.com','Rio de Janeiro','ativo',2140.75,'2026-11-04 11:05:00'),
      ('Daniel Rocha','daniel.rocha@example.com','Belo Horizonte','inativo',760.00,'2026-11-05 14:30:00'),
      ('Elisa Nunes','elisa.nunes@example.com','Curitiba','ativo',1520.00,'2026-11-06 08:45:00'),
      ('Fábio Lima','fabio.lima@example.com','Porto Alegre','pendente',430.25,'2026-11-07 16:10:00'),
      ('Gabriela Souza','gabriela.souza@example.com','Salvador','ativo',1180.00,'2026-11-08 09:55:00'),
      ('Heitor Alves','heitor.alves@example.com','Recife','ativo',890.00,'2026-11-09 13:25:00'),
      ('Isabela Prado','isabela.prado@example.com','Fortaleza','inativo',640.90,'2026-11-10 15:40:00'),
      ('João Pedro','joao.pedro@example.com','Brasília','ativo',1730.60,'2026-11-11 10:15:00'),
      ('Karina Duarte','karina.duarte@example.com','Florianópolis','ativo',990.00,'2026-11-12 12:35:00'),
      ('Lucas Vieira','lucas.vieira@example.com','Goiânia','pendente',510.40,'2026-11-13 17:05:00'),
      ('Marina Castro','marina.castro@example.com','Vitória','ativo',1320.00,'2026-11-14 09:10:00'),
      ('Nelson Farias','nelson.farias@example.com','Natal','ativo',705.30,'2026-11-15 11:50:00'),
      ('Olívia Ramos','olivia.ramos@example.com','Campo Grande','inativo',880.00,'2026-11-16 14:20:00'),
      ('Paulo Teixeira','paulo.teixeira@example.com','Belém','ativo',1090.80,'2026-11-17 08:30:00'),
      ('Quésia Barros','quesia.barros@example.com','Maceió','ativo',615.00,'2026-11-18 10:40:00'),
      ('Rafael Pinto','rafael.pinto@example.com','Teresina','ativo',1440.25,'2026-11-19 13:15:00')
    `)
  }
} finally {
  await conexao.end().catch(() => undefined)
}

const driver = resolve('tests/e2e/prints-driver.cjs')
const timeout = 240_000
let saida = ''
let erroSaida = ''

const filho = spawn(
  executable,
  ['.', '--no-sandbox', '--ozone-platform=x11', '--disable-gpu'],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
      OH_MY_SQL_E2E_DRIVER: driver,
      OH_MY_SQL_E2E_USERDATA: pasta,
      OH_MY_SQL_PRINTS_DIR: resolve('docs/prints')
    },
    stdio: ['ignore', 'pipe', 'pipe']
  }
)

filho.stdout.on('data', (dados) => {
  saida += String(dados)
  process.stdout.write(dados)
})
filho.stderr.on('data', (dados) => {
  erroSaida += String(dados)
  process.stderr.write(dados)
})

let encerrado = false
const prazo = setTimeout(() => {
  if (encerrado) return
  console.error(`Prints excederam ${timeout}ms; encerrando.`)
  filho.kill('SIGKILL')
}, timeout)

const codigo = await new Promise((resolver) => {
  filho.on('exit', (code) => {
    encerrado = true
    clearTimeout(prazo)
    resolver(code ?? 1)
  })
  filho.on('error', (erro) => {
    encerrado = true
    clearTimeout(prazo)
    erroSaida += `\n${erro.message}`
    resolver(1)
  })
})

rmSync(pasta, { recursive: true, force: true })

if (codigo !== 0 || !saida.includes('PRINTS_OK')) {
  console.error('Geração de prints falhou.')
  if (erroSaida) console.error(erroSaida)
  process.exit(1)
}

console.log('Prints gerados.')
