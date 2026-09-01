import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, Plugin} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

// Preloads the initial tab's lazy chunk so the dashboard paints without a Suspense flash.
// The html is not in the Rollup bundle on Vite 6, so we patch dist/index.html after writing.
const preloadDashboardChunk = (): Plugin => {
  let chunkName: string | undefined;
  return {
    name: 'preload-dashboard-chunk',
    apply: 'build',
    generateBundle(_options, bundle) {
      chunkName = Object.keys(bundle).find(name => name.startsWith('assets/DashboardTab-') && name.endsWith('.js'));
    },
    writeBundle() {
      if (!chunkName) return;
      const htmlPath = path.join(__dirname, 'dist', 'index.html');
      try {
        let html = fs.readFileSync(htmlPath, 'utf8');
        if (html.includes(chunkName)) return;
        const link = `<link rel="modulepreload" crossorigin href="/assets/${chunkName.replace('assets/', '')}" />`;
        html = html.replace('</head>', link + '</head>');
        fs.writeFileSync(htmlPath, html);
      } catch (err) {
        console.error('[preload-dashboard] failed to patch index.html:', err);
      }
    },
  };
};

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'og-image.svg', 'icon-192.png', 'icon-512.png'],
        manifest: false,
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,json}'],
          runtimeCaching: [
            {
              urlPattern: /^https?:\/\/.*\/api\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'api-cache',
                expiration: {
                  maxEntries: 50,
                  maxAgeSeconds: 60 * 60,
                },
                networkTimeoutSeconds: 10,
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
      }),
      preloadDashboardChunk(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      target: 'esnext',
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
