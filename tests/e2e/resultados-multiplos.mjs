import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const PORTA = Number(process.env.OHMY_DEBUG_TEST_PORT ?? '')
const HOST = process.env.OHMY_DEBUG_TEST_HOST ?? '127.0.0.1'
const USUARIO = process.env.OHMY_DEBUG_TEST_USER ?? 'root'
const SENHA = process.env.OHMY_DEBUG_TEST_PASSWORD ?? ''

if (!Number.isFinite(PORTA) || PORTA <= 0) {
  console.log(
    'E2E de resultados múltiplos pulado: defina OHMY_DEBUG_TEST_PORT.'
  )
  process.exit(0)
}

if (!existsSync(resolve('out/main/index.js'))) {
  console.error('E2E de resultados múltiplos: rode `npm run build` antes.')
  process.exit(1)
}

const require = createRequire(import.meta.url)
const executavel = require('electron')
const pasta = mkdtempSync(join(tmpdir(), 'oh-my-sql-resultados-'))

const perfil = {
  id: 'e2e-resultados',
  nome: 'E2E Resultados',
  host: HOST,
  porta: PORTA,
  usuario: USUARIO,
  base: '',
  ssl: false,
  senhaAntiga: false,
  cor: '#61afef',
  salvarSenha: true,
  protecao: 'safeStorage'
}

writeFileSync(
  join(pasta, 'perfis.json'),
  JSON.stringify({ perfis: [perfil] }, null, 2),
  'utf8'
)
writeFileSync(
  join(pasta, 'workspace.json'),
  JSON.stringify(
    {
      versao: 1,
      conexaoAtiva: 0,
      conexoes: [
        {
          perfilId: perfil.id,
          bancoSelecionado: '',
          abas: [
            {
              tipo: 'consulta',
              titulo: 'Query 1',
              sql: 'SELECT 1 AS a;\nSELECT 2 AS b;\nSELECT 3 AS c;'
            }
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
  join(pasta, 'config.json'),
  JSON.stringify(
    {
      idioma: 'en',
      salvarWorkspace: true,
      restaurarWorkspace: true,
      limiteResultados: 500,
      coresPersonalizadas: []
    },
    null,
    2
  ),
  'utf8'
)

const driver = resolve('tests/e2e/resultados-multiplos-driver.cjs')
const filho = spawn(
  executavel,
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

let saida = ''
let erroSaida = ''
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
  console.error('E2E de resultados múltiplos excedeu o tempo; encerrando.')
  filho.kill('SIGKILL')
}, 90_000)

const codigo = await new Promise((resolver) => {
  filho.on('exit', (code) => {
    encerrado = true
    clearTimeout(prazo)
    resolver(code ?? 1)
  })
  filho.on('error', (erro) => {
    encerrado = true
    erroSaida += `\n${erro.message}`
    resolver(1)
  })
})

rmSync(pasta, { recursive: true, force: true })

if (codigo !== 0 || !saida.includes('E2E_RESULTADOS_OK')) {
  console.error('E2E de resultados múltiplos falhou.')
  if (erroSaida) console.error(erroSaida)
  process.exit(1)
}

console.log('E2E de resultados múltiplos passou.')
