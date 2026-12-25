/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// The API Worker runs on :8787 under `wrangler dev` (pnpm --filter @bhaga/api dev:worker).
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:8787';

export default defineConfig({
  plugins: [
    // Must run before the React plugin: generates src/routeTree.gen.ts and splits each
    // route's component into its own chunk.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Bhaga-Banti',
        short_name: 'Bhaga-Banti',
        description: 'Split shared expenses in rupees and settle up over UPI.',
        lang: 'en-IN',
        start_url: '/groups',
        scope: '/',
        display: 'standalone',
        background_color: '#F6F3EE',
        theme_color: '#C2361F',
        icons: [
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: '/icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Offline shell: precache the built app; every navigation falls back to index.html.
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        navigateFallback: '/index.html',
        // Never serve API or auth responses from the service worker.
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: {
      // Same-origin in dev too, so Better Auth cookies behave exactly as in production.
      '/api': { target: API_ORIGIN, changeOrigin: false },
    },
  },
  preview: {
    port: 4173,
    proxy: { '/api': { target: API_ORIGIN, changeOrigin: false } },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    // Lazy routes compile on first render; a busy machine can exceed the 5s default.
    testTimeout: 15_000,
    // Node 25+ ships its own (file-backed) localStorage global that shadows jsdom's.
    execArgv: ['--no-experimental-webstorage'],
  },
});
