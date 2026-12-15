import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import mysql from 'mysql2/promise'

const PORTA = Number(process.env.OHMY_DEBUG_TEST_PORT ?? '')
const HOST = process.env.OHMY_DEBUG_TEST_HOST ?? '127.0.0.1'
const USUARIO = process.env.OHMY_DEBUG_TEST_USER ?? 'root'
const SENHA = process.env.OHMY_DEBUG_TEST_PASSWORD ?? ''

if (!Number.isFinite(PORTA) || PORTA <= 0) {
  console.log('E2E da UI do debugger pulado: defina OHMY_DEBUG_TEST_PORT.')
  process.exit(0)
}

if (!existsSync(resolve('out/main/index.js'))) {
  console.error('E2E da UI: rode `npm run build` antes.')
  process.exit(1)
}

const require = createRequire(import.meta.url)
const executable = require('electron')
const pasta = mkdtempSync(join(tmpdir(), 'oh-my-sql-e2e-'))
const arquivoPerfis = join(pasta, 'perfis.json')
const arquivoWorkspace = join(pasta, 'workspace.json')
const arquivoConfig = join(pasta, 'config.json')

const perfil = {
  id: 'e2e-debug',
  nome: 'E2E Debug',
  host: HOST,
  porta: PORTA,
  usuario: USUARIO,
  base: 'e2e_debug;e2e_outro',
  ssl: false,
  senhaAntiga: false,
  cor: '#61afef',
  salvarSenha: true,
  protecao: 'safeStorage'
}

writeFileSync(
  arquivoPerfis,
  JSON.stringify({ perfis: [perfil] }, null, 2),
  'utf8'
)
writeFileSync(
  arquivoWorkspace,
  JSON.stringify(
    {
      versao: 1,
      conexaoAtiva: 0,
      conexoes: [
        {
          perfilId: perfil.id,
          bancoSelecionado: 'e2e_debug',
          abas: [
            { tipo: 'consulta', titulo: 'Query 1', sql: 'SELECT 1;' }
          ],
          abaAtiva: 0
        }
      ]
    },
    null,
    2
  ),
  'utf8'
)
writeFileSync(
  arquivoConfig,
  JSON.stringify(
    {
      idioma: 'en',
      salvarWorkspace: true,
      restaurarWorkspace: true,
      limiteResultados: 500,
      // Novidades da versão já vistas: sem isso o diálogo automático da
      // 0.82 abre sobre a janela no perfil novo e a árvore ignora o F6
      // (guarda de overlay no handler da árvore) — a janela de debug
      // nunca abria neste E2E.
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
  await conexao.query('DROP DATABASE IF EXISTS e2e_debug')
  await conexao.query('DROP DATABASE IF EXISTS e2e_outro')
  await conexao.query('CREATE DATABASE e2e_debug')
  await conexao.query('CREATE DATABASE e2e_outro')
  await conexao.query(`
    CREATE PROCEDURE e2e_debug.proc_e2e()
    BEGIN
      SELECT 42 AS antes;
      SELECT SLEEP(20) AS espera;
      SELECT 43 AS depois;
    END
  `)
  await conexao.query(`
    CREATE PROCEDURE e2e_debug.proc_callee()
    BEGIN
      SET @e2e_callee = 1;
    END
  `)
  await conexao.query(`
    CREATE PROCEDURE e2e_debug.proc_caller()
    BEGIN
      CALL e2e_debug.proc_callee();
      SET @e2e_caller = 2;
    END
  `)
  await conexao.query(`
    CREATE PROCEDURE e2e_debug.proc_dyn()
    BEGIN
      SET @e2e_dyn_sql = 'SET @e2e_dyn = 7';
      PREPARE s FROM @e2e_dyn_sql;
      EXECUTE s;
      DEALLOCATE PREPARE s;
      SET @e2e_dyn = 8;
    END
  `)
  await conexao.query(`
    CREATE PROCEDURE e2e_debug.proc_edit(INOUT v INT)
    BEGIN
      SET v = v + 1;
      SELECT v AS resultado;
    END
  `)
  await conexao.query(`
    CREATE PROCEDURE e2e_debug.proc_compare()
    BEGIN
      SELECT 1 AS id, 10.00 AS preco;
      SELECT 1 AS id, 11.00 AS preco;
    END
  `)
  await conexao.query(`
    CREATE FUNCTION e2e_debug.fn_e2e(x INT)
    RETURNS INT DETERMINISTIC
    BEGIN
      RETURN x * 2;
    END
  `)
  await conexao.query(`
    CREATE TABLE e2e_debug.trg_t (id INT PRIMARY KEY, v INT)
  `)
  await conexao.query(`
    CREATE TRIGGER e2e_debug.trg_e2e
    BEFORE INSERT ON e2e_debug.trg_t FOR EACH ROW
    BEGIN
      SET NEW.v = NEW.v + 1;
    END
  `)
  await conexao.query(`
    CREATE TABLE e2e_debug.trg_proc_t (id INT PRIMARY KEY, v INT DEFAULT 7)
  `)
  await conexao.query(`
    CREATE TRIGGER e2e_debug.trg_e2e_proc
    BEFORE INSERT ON e2e_debug.trg_proc_t FOR EACH ROW
    BEGIN
      SET NEW.v = NEW.v + 1;
    END
  `)
  await conexao.query(`
    CREATE TABLE e2e_debug.e2e_update_t (id INT PRIMARY KEY, v INT, w INT)
  `)
  await conexao.query(`
    CREATE TRIGGER e2e_debug.trg_e2e_update
    BEFORE UPDATE ON e2e_debug.e2e_update_t FOR EACH ROW
    BEGIN
      SET NEW.w = NEW.v + OLD.v;
    END
  `)
  await conexao.query(
    'INSERT INTO e2e_debug.e2e_update_t (id, v, w) VALUES (1, 5, 0)'
  )
  await conexao.query(`
    CREATE EVENT e2e_debug.ev_e2e
    ON SCHEDULE EVERY 1 DAY
    DO BEGIN
      SET @e2e_evento = 1;
    END
  `)
} finally {
  await conexao.end().catch(() => undefined)
}

const driver = resolve('tests/e2e/debug-ui-driver.cjs')
const timeout = 600_000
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
      OH_MY_SQL_E2E_USERDATA: pasta
    },
    stdio: ['ignore', 'pipe', 'pipe']
  }
)

filho.stdout.on('data', (dados) => {
  const texto = String(dados)
  saida += texto
  process.stdout.write(texto)
})
filho.stderr.on('data', (dados) => {
  const texto = String(dados)
  erroSaida += texto
  process.stderr.write(texto)
})

let encerrado = false
const prazo = setTimeout(() => {
  if (encerrado) return
  console.error(`E2E da UI excedeu ${timeout}ms; encerrando.`)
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

const limpeza = mysql.createConnection({
  host: HOST,
  port: PORTA,
  user: USUARIO,
  password: SENHA
})
try {
  const conexaoLimpeza = await limpeza
  await conexaoLimpeza
    .query('DROP DATABASE IF EXISTS e2e_debug')
    .catch(() => undefined)
  await conexaoLimpeza
    .query('DROP DATABASE IF EXISTS e2e_outro')
    .catch(() => undefined)
  await conexaoLimpeza.end().catch(() => undefined)
} catch {
  // A limpeza é melhor esforço.
}
rmSync(pasta, { recursive: true, force: true })

if (codigo !== 0 || !saida.includes('E2E_DEBUG_OK')) {
  console.error('E2E da UI do debugger falhou.')
  if (erroSaida) console.error(erroSaida)
  process.exit(1)
}

console.log('E2E da UI do debugger passou.')
