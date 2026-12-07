import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { buildManifest } from './manifest';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Side panel + service worker. The content script is built separately as an IIFE
// (vite.content.config.ts) because MV3 content scripts cannot be ES modules.
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'emit-manifest',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'manifest.json',
          source: JSON.stringify(buildManifest(mode !== 'production'), null, 2),
        });
      },
    },
  ],
  define: {
    __DEV__: JSON.stringify(mode !== 'production'),
    // Default server address shown in the Account tab. Override with API_URL=https://... at build time.
    __API_URL__: JSON.stringify(process.env.API_URL ?? (mode !== 'production' ? 'http://localhost:4000' : '')),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: { sidepanel: r('./sidepanel.html'), background: r('./src/background/index.ts') },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
}));
