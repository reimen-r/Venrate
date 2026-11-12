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
  const fontFiles: string[] = [];
  return {
    name: 'preload-dashboard-chunk',
    apply: 'build',
    generateBundle(_options, bundle) {
      chunkName = Object.keys(bundle).find(name => name.startsWith('assets/DashboardTab-') && name.endsWith('.js'));
      // Only the latin subsets are preloaded — the browser fetches latin-ext /
      // greek on demand when a glyph actually needs them.
      for (const name of Object.keys(bundle)) {
        if (
          /assets\/(inter|jetbrains-mono|space-grotesk)-latin-[^/]*\.woff2$/.test(name) &&
          !name.includes('latin-ext')
        ) {
          fontFiles.push(name);
        }
      }
    },
    writeBundle() {
      if (!chunkName && fontFiles.length === 0) return;
      const htmlPath = path.join(__dirname, 'dist', 'index.html');
      try {
        let html = fs.readFileSync(htmlPath, 'utf8');
        const links: string[] = [];
        if (chunkName && !html.includes(chunkName)) {
          links.push(`<link rel="modulepreload" crossorigin href="/assets/${chunkName.replace('assets/', '')}" />`);
        }
        for (const font of fontFiles) {
          if (html.includes(font)) continue;
          links.push(`<link rel="preload" as="font" type="font/woff2" crossorigin href="/${font}" />`);
        }
        if (links.length === 0) return;
        html = html.replace('</head>', links.join('') + '</head>');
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
          // woff2 is included so the self-hosted fonts work offline. Only the
          // latin subsets are precached — latin-ext / greek are rare glyphs
          // and are served from the HTTP cache when actually needed.
          globPatterns: [
            '**/*.{js,css,html,ico,png,svg,json}',
            '**/*.woff2',
          ],
          // latin-ext / greek hold rare glyphs — precached on demand by the
          // HTTP cache instead of bloating the offline install.
          globIgnores: ['**/*-latin-ext-*', '**/*-greek-*'],
          runtimeCaching: [
            {
              urlPattern: /^https?:\/\/.*\/api\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'verified-rates',
                cacheableResponse: { headers: { 'X-Venrate-Cacheable': 'yes' } },
                expiration: {
                  maxEntries: 50,
                  maxAgeSeconds: 60 * 60,
                },
                networkTimeoutSeconds: 10,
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
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
