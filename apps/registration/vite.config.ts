import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Worker imports are discovered only after file selection. Optimize them up
  // front so Vite never reloads an in-progress registration to add them.
  // Public assets normally bypass the bundle. Exclude the local display font
  // even when building on the designer's machine with the file installed.
  build: { copyPublicDir: false },
  plugins: [react(), {
    name: 'release-public-assets',
    apply: 'build',
    generateBundle() {
      const root = path.join(__dirname, 'public');
      for (const item of readdirSync(root, { recursive: true, withFileTypes: true })) {
        if (!item.isFile() || /^(brushty|oserif)\.woff2$/i.test(item.name)) continue;
        const file = path.join(item.parentPath, item.name);
        const fileName = path.relative(root, file).split(path.sep).join('/');
        this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
      }
    },
  }, {
    name: 'fresh-schema',
    config(_, {mode}) {
      if (mode !== 'test' && loadEnv(mode, process.cwd()).VITE_CYRA_SCHEMA_MODE !== 'fresh')
        throw Error('Set VITE_CYRA_SCHEMA_MODE=fresh');
    }
  }],
  optimizeDeps: { include: ['@embedpdf/pdfium', '@libpdf/core'] },

  resolve: {
    alias: {
      zod: path.resolve(__dirname, 'node_modules/zod'),
    },
  },
  server: {
    host: '127.0.0.1',
    strictPort: true,
    port: 5173,
    fs: {
      allow: ['../..'],
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.clasp*.json',
        '**/.local-pdf-private/**',
        '**/.local-backups/**',
        '**/offline-fixtures/**',
        '**/supabase/prelaunch/**',
        '**/.ub-tmp/**',
        '**/test_folder/**',
        '**/logs/**',
      ],
    },
    proxy: {
      '^/register/payment/(?:initiate|status|callback)(?:[?]|$)': 'http://127.0.0.1:4000',
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
    },
  },
});
