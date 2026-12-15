import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // The Copilot SDK includes an extensionless vscode-jsonrpc subpath import.
  // Bundle its JS so Vite resolves that import before Electron's ESM loader runs.
  main: { plugins: [externalizeDepsPlugin({ exclude: ['@github/copilot-sdk'] })] },
  preload: { build: { rollupOptions: { output: { format: 'cjs', entryFileNames: 'index.cjs' } } } },
  renderer: {
    build: { minify: 'esbuild' },
    plugins: [react(), {
      name: 'bestme-content-policy',
      apply: 'build',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return html.replace('<head>', `<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-src 'none'; form-action 'none'">`)
        }
      }
    }]
  }
})
