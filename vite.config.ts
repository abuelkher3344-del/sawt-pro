import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/sawt-pro/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      filename: 'service-worker.js',
      manifestFilename: 'manifest.webmanifest',
      includeAssets: [
        'favicon.ico',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/icon-512-maskable.png',
        'privacy.html',
      ],
      manifest: {
        id: '/sawt-pro/',
        name: 'صوت برو — Sawt Pro | استوديو تغيير الأصوات والمقالب',
        short_name: 'صوت برو',
        description:
          'استوديو صوتي متكامل لتغيير الأصوات والمقالب أوفلاين 100% — أكثر من 24 فلتراً حقيقياً، أجواء خلفية، تغيير صوت الفيديو، تحدي الكلام بالمقلوب، ومختبر صوت يدوي.',
        start_url: '/sawt-pro/',
        scope: '/sawt-pro/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0F172A',
        theme_color: '#0F172A',
        lang: 'ar',
        dir: 'rtl',
        categories: ['entertainment', 'music', 'utilities'],
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  build: {
    target: 'es2020',
    outDir: 'dist',
    sourcemap: false,
  },
});
