import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@core': resolve(__dirname, 'src/core'),
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (!norm.includes('/node_modules/')) return undefined;
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(norm)) return 'react-vendor';
          if (/\/node_modules\/(@xyflow|d3-)/.test(norm)) return 'xyflow';
          if (/\/node_modules\/katex\//.test(norm)) return 'katex';
          if (/\/node_modules\/(dexie|zustand|zod)\//.test(norm)) return 'storage';
          if (/\/node_modules\/pdfjs-dist\//.test(norm)) return 'pdf';
          if (/\/node_modules\/fflate\//.test(norm)) return 'archive';
          if (/\/node_modules\/lucide-react\//.test(norm)) return 'icons';
          return undefined;
        },
      },
    },
  },
  clearScreen: false,
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/google-news': {
        target: 'https://news.google.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/google-news/, '/rss/search'),
      },
    },
    fs: {
      allow: [resolve(__dirname, '..')],
    },
    watch: {
      ignored: ['**/desktop/**'],
    },
  },
});
