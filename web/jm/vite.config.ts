// Jean-Marie's edition: its own app at /wardrobe-coo/jm/, made for an iPhone, with its own look,
// storage names and a blank profile. Built into the main app's dist folder, after the main build.
// The tools and packages come from web/package.json.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const base = process.env.TEST_COPY ? '/wardrobe-coo/iphone/' : '/wardrobe-coo/jm/'

export default defineConfig({
  root: at('.'),
  define: { __TEST_PHONE__: JSON.stringify(!!process.env.TEST_COPY) },
  base,
  publicDir: at('./public'),
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'inline',
      includeAssets: ['dm-serif-display.ttf', 'apple-touch-icon.png'],
      manifest: {
        id: base,
        name: "Jean-Marie's Wardrobe",
        short_name: 'JM Wardrobe',
        description: 'What to wear, what to replace, what to buy.',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#1E4033',
        theme_color: '#F5F3EC',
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
    // main.tsx adds the manifest itself, except on an iPhone.
    { name: 'no-static-manifest', enforce: 'post', transformIndexHtml: { order: 'post', handler: (html) => html.replace(/<link rel="manifest"[^>]*>/, '') } },
  ],
  build: { target: 'es2022', cssCodeSplit: false, modulePreload: false, outDir: at(process.env.TEST_COPY ? '../dist/iphone' : '../dist/jm'), emptyOutDir: true },
})
