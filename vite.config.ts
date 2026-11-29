import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

function inlineStyles(): Plugin {
  return {
    name: 'inline-styles',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const html = bundle['index.html']
      if (html?.type !== 'asset') return
      let source = String(html.source)
      Object.entries(bundle).forEach(([fileName, output]) => {
        if (!fileName.endsWith('.css') || output.type !== 'asset') return
        const escaped = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const link = new RegExp(`<link[^>]+href=["']/?${escaped}["'][^>]*>`, 'g')
        source = source.replace(link, `<style>${String(output.source)}</style>`)
        delete bundle[fileName]
      })
      html.source = source
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    inlineStyles(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        name: 'Kromaweft',
        short_name: 'Kromaweft',
        description: 'Geometry-driven colour plates.',
        theme_color: '#0b0b0d',
        background_color: '#0b0b0d',
        display: 'standalone',
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
})
