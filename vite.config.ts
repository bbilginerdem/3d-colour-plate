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
  build: {
    // three.js is a single ~580 kB library chunk that only loads with the lazy 3D workspace.
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      output: {
        // Name the lazy chunk that carries three.js after it instead of whichever small
        // module the bundler picked. Explicit split groups are avoided on purpose: they
        // move React's jsx-runtime into an extra request on the critical path.
        chunkFileNames: (chunk) =>
          chunk.moduleIds.some((id) => /[\\/]node_modules[\\/]three[\\/]build[\\/]/.test(id))
            ? 'assets/three-[hash].js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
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
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2}'],
      },
    }),
  ],
})
