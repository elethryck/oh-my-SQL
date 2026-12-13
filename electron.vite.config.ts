import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * CSP no HTML empacotado (produção). No dev o Vite precisa de `unsafe-eval`
 * e do websocket do HMR, então o meta entra só no build.
 */
const CSP_PRODUCAO =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data:; font-src 'self' data:; connect-src 'self'; " +
  "media-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"

const cspProducao = {
  name: 'csp-producao',
  apply: 'build' as const,
  transformIndexHtml(html: string): string {
    const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP_PRODUCAO}" />`
    return html.includes('</head>')
      ? html.replace('</head>', `    ${meta}\n  </head>`)
      : html
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts') }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.ts') }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src/renderer/src'),
        '@shared': resolve(__dirname, 'src/shared')
      }
    },
    plugins: [react(), tailwindcss(), cspProducao],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          debug: resolve(__dirname, 'src/renderer/debug.html'),
          splash: resolve(__dirname, 'src/renderer/splash.html')
        }
      }
    }
  }
})
