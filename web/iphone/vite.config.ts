// The iPhone edition: its own app at /wardrobe-coo/iphone/, with its own storage names and a
// blank profile. Built into the main app's dist folder, after the main build. The tools and
// packages come from web/package.json; the icons and the font are the main app's.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const base = '/wardrobe-coo/iphone/'

export default defineConfig({
  root: at('.'),
  base,
  publicDir: at('../public'),
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'inline',
      includeAssets: ['dm-serif-display.ttf', 'apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'Wardrobe COO',
        short_name: 'Wardrobe',
        description: 'One outfit a day, one tap.',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0D235A',
        theme_color: '#F7F3EA',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,ttf}'],
        navigateFallback: `${base}index.html`,
        // A new version takes over the open app right away, so it can reload into it.
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  build: { target: 'es2022', cssCodeSplit: false, modulePreload: false, outDir: at('../dist/iphone'), emptyOutDir: true },
})
